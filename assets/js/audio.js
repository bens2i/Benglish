/**
 * Pimsleur-style Shadowing Audio Player with local MP3 playback,
 * Web Speech API fallback, and graceful reading-mode fallback.
 */

export const PLAYBACK_RATES = Object.freeze([0.85, 1.0, 1.15]);
export const READING_MODE_NOTICE = "Áudio indisponível neste navegador — modo leitura ativo";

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
    this._readingTimeout = null;
    this._state = {
      status: "idle", // idle | playing | completed
      phase: "idle", // idle | listen_1 | shadow_pause | listen_2 | single | completed
      phraseIndex: 0,
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
      sourceMode: "mp3", // mp3 | speech | reading
      notice: "",
    };
  }

  getState() {
    return { ...this._state };
  }

  _emit(patch) {
    this._state = { ...this._state, ...patch };
    this.onStateChange(this.getState());
  }

  stop() {
    this._runId += 1;
    this._cleanupMedia();
    this._emit({
      status: "idle",
      phase: "idle",
      pauseRemainingMs: 0,
      pauseTotalMs: 0,
    });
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
    if (this._readingTimeout) {
      clearTimeout(this._readingTimeout);
      this._readingTimeout = null;
    }
    if (typeof globalThis.speechSynthesis !== "undefined") {
      try {
        globalThis.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel errors
      }
    }
  }

  /**
   * Play a single phrase once (outside the full shadowing loop).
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
   * Run the Pimsleur shadowing loop from startIndex to the end of lesson.phrases:
   * Listen (selected rate) -> Countdown Pause -> Listen again (1.0x) -> Next phrase.
   */
  async startShadowing(
    lesson,
    startIndex = 0,
    { playbackRate = 1.0, autoPauseMultiplier = 1.0 } = {}
  ) {
    this.stop();
    const runId = this._runId;
    const safeRate = PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1.0;

    for (let idx = startIndex; idx < lesson.phrases.length; idx += 1) {
      if (runId !== this._runId) return;
      const phrase = lesson.phrases[idx];

      // Step 1: Listen at selected playback rate
      this._emit({
        status: "playing",
        phase: "listen_1",
        phraseIndex: idx,
        pauseRemainingMs: 0,
        pauseTotalMs: 0,
      });
      await this._speakPhrase(lesson, phrase, safeRate, runId);
      if (runId !== this._runId) return;

      // Step 2: Shadowing pause with visual countdown
      const totalPauseMs = computePauseMs(phrase.pause_seconds, autoPauseMultiplier);
      await this._runCountdown(totalPauseMs, idx, runId);
      if (runId !== this._runId) return;

      // Step 3: Listen again at 1.0x
      this._emit({
        status: "playing",
        phase: "listen_2",
        phraseIndex: idx,
        pauseRemainingMs: 0,
        pauseTotalMs: 0,
      });
      await this._speakPhrase(lesson, phrase, 1.0, runId);
      if (runId !== this._runId) return;
    }

    if (runId === this._runId) {
      this._emit({
        status: "completed",
        phase: "completed",
        pauseRemainingMs: 0,
        pauseTotalMs: 0,
      });
    }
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

    // Graceful reading-mode fallback when neither MP3 nor Web Speech API is available
    this._emit({ sourceMode: "reading", notice: READING_MODE_NOTICE });
    await this._delay(1800, runId);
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

  _runCountdown(totalMs, phraseIndex, runId) {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      this._emit({
        status: "playing",
        phase: "shadow_pause",
        phraseIndex,
        pauseRemainingMs: totalMs,
        pauseTotalMs: totalMs,
      });

      this._pauseTimer = setInterval(() => {
        if (runId !== this._runId) {
          clearInterval(this._pauseTimer);
          this._pauseTimer = null;
          resolve();
          return;
        }
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, totalMs - elapsed);
        this._emit({
          pauseRemainingMs: remaining,
          pauseTotalMs: totalMs,
        });
        if (remaining <= 0) {
          clearInterval(this._pauseTimer);
          this._pauseTimer = null;
          resolve();
        }
      }, 50);
    });
  }

  _delay(ms, runId) {
    return new Promise((resolve) => {
      this._readingTimeout = setTimeout(() => {
        this._readingTimeout = null;
        if (runId === this._runId) {
          resolve();
        } else {
          resolve();
        }
      }, ms);
    });
  }
}
