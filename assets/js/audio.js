/**
 * FluentLoop V2 Audio Engine:
 * - Full Dialogue Mode (p1..pN with 600ms gap)
 * - Interactive Shadowing (Native Audio -> MediaRecorder + SpeechRecognition -> Diff & Playback)
 * - Local MP3 with Web Speech API fallback and safe reading-mode fallback
 * - Session-only Blob URL management (always revoked on switch/exit; tracks always stopped)
 */

import {
  SPEECH_UNAVAILABLE_NOTICE,
  SpeechRecognizer,
  diffSpeech,
  isSpeechRecognitionSupported,
} from "./speechDiff.js";

export const PLAYBACK_RATES = Object.freeze([0.85, 1.0, 1.15]);
export const DIALOGUE_GAP_MS = 600;
export const READING_MODE_NOTICE = "Áudio indisponível neste navegador — modo leitura ativo";
export const MIC_DENIED_NOTICE =
  "Permissão de microfone indisponível — modo shadowing clássico (timer visual) ativo";

/**
 * Resolve the relative MP3 path for a base lesson phrase.
 * @param {object} lesson
 * @param {object} phrase
 * @returns {string}
 */
export function buildAudioPath(lesson, phrase) {
  return `./data/audio/${lesson.id}/${phrase.id}.mp3`;
}

/**
 * Compute shadowing pause duration in milliseconds.
 * @param {number} pauseSeconds
 * @param {number} [multiplier]
 * @returns {number}
 */
export function computePauseMs(pauseSeconds, multiplier = 1.0) {
  const base = Number.isFinite(pauseSeconds) && pauseSeconds > 0 ? pauseSeconds : 4;
  const mult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1.0;
  return Math.max(1000, Math.round(base * mult * 1000));
}

export class PimsleurPlayer {
  /**
   * @param {(event: object) => void} [onStateChange]
   */
  constructor(onStateChange = () => {}) {
    this.onStateChange = onStateChange;
    this._runId = 0;
    this._activeAudio = null;
    this._pauseTimer = null;
    this._timeoutId = null;
    this._earlyFinishResolver = null;

    // Recording & SpeechRecognition session state (never stored in localStorage)
    this._mediaStream = null;
    this._mediaRecorder = null;
    this._recordedChunks = [];
    this._recordingUrl = null;
    this._recognizer = new SpeechRecognizer();

    this._state = {
      status: "idle", // idle | playing | completed
      phase: "idle", // idle | dialogue | listen_1 | recording | shadow_pause | listen_2 | single | playback_user | completed
      phraseIndex: 0,
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
      sourceMode: "mp3",
      notice: "",
      liveTranscript: "",
      shadowResult: null, // { phraseIndex, diff, hasRecording, hasDiff }
    };
  }

  getState() {
    return { ...this._state };
  }

  _emit(patch) {
    this._state = { ...this._state, ...patch };
    this.onStateChange(this.getState());
  }

  _revokeRecordingUrl() {
    if (this._recordingUrl) {
      try {
        URL.revokeObjectURL(this._recordingUrl);
      } catch {
        // Ignore revoke errors
      }
      this._recordingUrl = null;
    }
  }

  _releaseMediaStream() {
    if (this._mediaStream) {
      try {
        this._mediaStream.getTracks().forEach((track) => track.stop());
      } catch {
        // Ignore stop errors
      }
      this._mediaStream = null;
    }
  }

  _stopActiveRecorderSync() {
    if (this._mediaRecorder && this._mediaRecorder.state !== "inactive") {
      try {
        this._mediaRecorder.ondataavailable = null;
        this._mediaRecorder.onstop = null;
        this._mediaRecorder.stop();
      } catch {
        // Ignore recorder stop errors
      }
    }
    this._mediaRecorder = null;
    this._recordedChunks = [];
    this._releaseMediaStream();
  }

  _cleanupMedia() {
    if (this._activeAudio) {
      try {
        this._activeAudio.pause();
        this._activeAudio.removeAttribute("src");
        this._activeAudio.load();
      } catch {
        // Ignore media teardown errors
      }
      this._activeAudio = null;
    }
    if (this._pauseTimer) {
      clearInterval(this._pauseTimer);
      this._pauseTimer = null;
    }
    if (this._timeoutId) {
      clearTimeout(this._timeoutId);
      this._timeoutId = null;
    }
    this._earlyFinishResolver = null;
    this._recognizer.stop();
    this._stopActiveRecorderSync();

    if (typeof globalThis.speechSynthesis !== "undefined") {
      try {
        globalThis.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel errors
      }
    }
  }

  /**
   * Stop playback/recording cleanly. Pass clearSession=true when leaving a lesson or changing phrase.
   */
  stop({ clearSession = false } = {}) {
    this._runId += 1;
    this._cleanupMedia();
    if (clearSession) {
      this._revokeRecordingUrl();
    }
    this._emit({
      status: "idle",
      phase: "idle",
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
      liveTranscript: "",
      ...(clearSession ? { shadowResult: null, notice: "" } : {}),
    });
  }

  /**
   * Allow the user to finish the recording/shadowing window early to see immediate feedback.
   */
  finishRecordingEarly() {
    if (typeof this._earlyFinishResolver === "function") {
      const resolve = this._earlyFinishResolver;
      this._earlyFinishResolver = null;
      resolve();
    }
  }

  /**
   * Mode 1: Play the full dialogue sequentially (p1 -> pN) with 600ms between lines.
   */
  async playFullDialogue(lesson, { playbackRate = 1.0 } = {}) {
    this.stop();
    const runId = this._runId;
    const safeRate = PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1.0;

    for (let idx = 0; idx < lesson.phrases.length; idx += 1) {
      if (runId !== this._runId) return;
      const phrase = lesson.phrases[idx];
      this._emit({
        status: "playing",
        phase: "dialogue",
        phraseIndex: idx,
        pauseRemainingMs: 0,
        pauseTotalMs: 0,
      });

      await this._speakPhrase(lesson, phrase, safeRate, runId);
      if (runId !== this._runId) return;

      if (idx < lesson.phrases.length - 1) {
        await this._delay(DIALOGUE_GAP_MS, runId);
        if (runId !== this._runId) return;
      }
    }

    if (runId === this._runId) {
      this._emit({
        status: "completed",
        phase: "completed",
      });
    }
  }

  /**
   * Play a single phrase once (e.g., "Ouvir" or "Ouvir Nativo").
   */
  async playSinglePhrase(lesson, phraseIndex, { playbackRate = 1.0 } = {}) {
    this.stop();
    const runId = this._runId;
    const phrase = lesson.phrases[phraseIndex];
    if (!phrase) return;

    const safeRate = PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1.0;
    this._emit({
      status: "playing",
      phase: "single",
      phraseIndex,
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
    });

    await this._speakPhrase(lesson, phrase, safeRate, runId);
    if (runId !== this._runId) return;

    this._emit({
      status: "idle",
      phase: "idle",
    });
  }

  /**
   * Replay the user's temporary in-memory recording ("Ouvir Minha Voz").
   */
  async playUserRecording() {
    if (!this._recordingUrl || typeof Audio === "undefined") return;
    this.stop();
    const runId = this._runId;
    const url = this._recordingUrl;

    this._emit({
      status: "playing",
      phase: "playback_user",
    });

    await this._tryPlayMp3(url, 1.0, runId);
    if (runId !== this._runId) return;

    this._emit({
      status: "idle",
      phase: "idle",
    });
  }

  /**
   * Mode 2: Interactive Shadowing for a phrase:
   * Native audio -> Simultaneous MediaRecorder + SpeechRecognition window -> Diff + "Ouvir Minha Voz".
   */
  async startInteractiveShadowing(
    lesson,
    phraseIndex = 0,
    {
      playbackRate = 1.0,
      autoPauseMultiplier = 1.0,
      recordingEnabled = true,
      speechRecognitionEnabled = true,
    } = {}
  ) {
    this.stop({ clearSession: true });
    const runId = this._runId;
    const phrase = lesson.phrases[phraseIndex];
    if (!phrase) return;

    const safeRate = PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1.0;

    // Step 1: Play native phrase
    this._emit({
      status: "playing",
      phase: "listen_1",
      phraseIndex,
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
      liveTranscript: "",
      shadowResult: null,
      notice: "",
    });
    await this._speakPhrase(lesson, phrase, safeRate, runId);
    if (runId !== this._runId) return;

    // Step 2: Prepare MediaRecorder and SpeechRecognition with graceful fallbacks
    let notice = "";
    let recorderStarted = false;
    let speechStarted = false;

    if (recordingEnabled) {
      recorderStarted = await this._tryStartRecorder(runId);
      if (runId !== this._runId) {
        this._stopActiveRecorderSync();
        return;
      }
      if (!recorderStarted) {
        notice = MIC_DENIED_NOTICE;
      }
    }

    if (speechRecognitionEnabled) {
      if (!isSpeechRecognitionSupported()) {
        notice = notice || SPEECH_UNAVAILABLE_NOTICE;
      } else if (recorderStarted || !recordingEnabled) {
        speechStarted = this._recognizer.start({
          lang: lesson.accent || "en-US",
          onUpdate: (transcript) => {
            if (runId === this._runId) {
              this._emit({ liveTranscript: transcript });
            }
          },
          onError: () => {
            // Keep recording/timer running smoothly without unhandled error
          },
        });
      }
    }

    // Step 3: Countdown window (or until user taps "Concluir fala")
    const totalPauseMs = computePauseMs(phrase.pause_seconds, autoPauseMultiplier);
    await this._runCountdown(totalPauseMs, phraseIndex, runId, {
      phase: recorderStarted || speechStarted ? "recording" : "shadow_pause",
      notice,
    });
    if (runId !== this._runId) return;

    // Step 4: Finalize recorder & speech recognition and build feedback
    const finalTranscript = speechStarted ? this._recognizer.stop() : "";
    const blobUrl = recorderStarted ? await this._finalizeRecorder() : null;
    if (runId !== this._runId) {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore
        }
      }
      return;
    }

    if (blobUrl) {
      this._revokeRecordingUrl();
      this._recordingUrl = blobUrl;
    }

    const diff = speechStarted ? diffSpeech(phrase.en, finalTranscript) : null;

    this._emit({
      status: "completed",
      phase: "completed",
      phraseIndex,
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
      liveTranscript: finalTranscript,
      notice,
      shadowResult: {
        phraseIndex,
        diff,
        hasRecording: Boolean(this._recordingUrl),
        hasDiff: Boolean(diff),
      },
    });
  }

  async _tryStartRecorder(runId) {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof globalThis.MediaRecorder === "undefined"
    ) {
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (runId !== this._runId) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }

      this._mediaStream = stream;
      this._recordedChunks = [];
      const recorder = new globalThis.MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this._recordedChunks.push(event.data);
        }
      };
      recorder.start();
      this._mediaRecorder = recorder;
      return true;
    } catch {
      this._releaseMediaStream();
      return false;
    }
  }

  _finalizeRecorder() {
    return new Promise((resolve) => {
      const recorder = this._mediaRecorder;
      if (!recorder || recorder.state === "inactive") {
        this._releaseMediaStream();
        resolve(null);
        return;
      }

      recorder.onstop = () => {
        try {
          const mimeType = recorder.mimeType || "audio/webm";
          const blob = new Blob(this._recordedChunks, { type: mimeType });
          const url = blob.size > 0 ? URL.createObjectURL(blob) : null;
          this._mediaRecorder = null;
          this._recordedChunks = [];
          this._releaseMediaStream();
          resolve(url);
        } catch {
          this._mediaRecorder = null;
          this._recordedChunks = [];
          this._releaseMediaStream();
          resolve(null);
        }
      };

      try {
        recorder.stop();
      } catch {
        this._mediaRecorder = null;
        this._recordedChunks = [];
        this._releaseMediaStream();
        resolve(null);
      }
    });
  }

  async _speakPhrase(lesson, phrase, rate, runId) {
    if (lesson.source === "base" && typeof Audio !== "undefined") {
      const playedMp3 = await this._tryPlayMp3(buildAudioPath(lesson, phrase), rate, runId);
      if (runId !== this._runId) return;
      if (playedMp3) {
        this._emit({ sourceMode: "mp3", notice: "" });
        return;
      }
    }

    const playedSpeech = await this._tryWebSpeech(phrase.en, lesson.accent, rate, runId);
    if (runId !== this._runId) return;
    if (playedSpeech) {
      this._emit({ sourceMode: "speech", notice: "" });
      return;
    }

    this._emit({ sourceMode: "reading", notice: READING_MODE_NOTICE });
    await this._delay(1600, runId);
  }

  _tryPlayMp3(src, rate, runId) {
    return new Promise((resolve) => {
      if (runId !== this._runId) {
        resolve(false);
        return;
      }

      const audio = new Audio(src);
      audio.playbackRate = rate;
      this._activeAudio = audio;

      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        if (this._activeAudio === audio) {
          this._activeAudio = null;
        }
        resolve(ok);
      };

      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);

      try {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise.catch(() => finish(false));
        }
      } catch {
        finish(false);
      }
    });
  }

  _tryWebSpeech(text, accent, rate, runId) {
    return new Promise((resolve) => {
      if (
        runId !== this._runId ||
        typeof globalThis.speechSynthesis === "undefined" ||
        typeof globalThis.SpeechSynthesisUtterance === "undefined"
      ) {
        resolve(false);
        return;
      }

      try {
        globalThis.speechSynthesis.cancel();
        const utterance = new globalThis.SpeechSynthesisUtterance(text);
        utterance.lang = accent || "en-US";
        utterance.rate = rate;

        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };

        utterance.onend = () => finish(true);
        utterance.onerror = () => finish(false);

        globalThis.speechSynthesis.speak(utterance);
      } catch {
        resolve(false);
      }
    });
  }

  _runCountdown(totalMs, phraseIndex, runId, { phase = "shadow_pause", notice = "" } = {}) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        if (this._pauseTimer) {
          clearInterval(this._pauseTimer);
          this._pauseTimer = null;
        }
        this._earlyFinishResolver = null;
        resolve();
      };

      this._earlyFinishResolver = finish;

      this._emit({
        status: "playing",
        phase,
        phraseIndex,
        pauseRemainingMs: totalMs,
        pauseTotalMs: totalMs,
        notice,
      });

      this._pauseTimer = setInterval(() => {
        if (runId !== this._runId) {
          finish();
          return;
        }
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, totalMs - elapsed);
        this._emit({
          pauseRemainingMs: remaining,
          pauseTotalMs: totalMs,
        });
        if (remaining <= 0) {
          finish();
        }
      }, 50);
    });
  }

  _delay(ms, runId) {
    return new Promise((resolve) => {
      this._timeoutId = setTimeout(() => {
        this._timeoutId = null;
        if (runId === this._runId) {
          resolve();
        } else {
          resolve();
        }
      }, ms);
    });
  }
}
