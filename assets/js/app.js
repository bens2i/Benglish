/**
 * FluentLoop V2 App Bootstrap, Global State, Routing, and Event Wiring.
 */

import { PimsleurPlayer, PLAYBACK_RATES } from "./audio.js";
import { buildGeminiMissionPrompt, parseAndValidateGeminiLesson } from "./geminiBridge.js";
import { calculateNextReview, getTodayIso, updateStreak } from "./srs.js";
import {
  ALLOWED_DISPLAY_MODES,
  exportStateJson,
  importStateJson,
  loadState,
  saveState,
} from "./storage.js";
import {
  renderImportView,
  renderLessonView,
  renderProgressView,
  renderTodayView,
  renderTrackView,
  updatePlayerDom,
} from "./ui.js";

const SAMPLE_GEMINI_RESPONSE = `\`\`\`json
{
  "id": "gemini-b1-live-reforco-demo",
  "title": "Reforço Live: Alinhamento de prazo",
  "level": "B1",
  "category": "Reforço Gemini",
  "topics": ["Present Perfect", "Phrasal Verbs"],
  "grammar_note": "Corrige o uso de Present Perfect ('have run into') e phrasal verbs de trabalho observados no Gemini Live.",
  "accent": "en-US",
  "estimated_minutes": 5,
  "source": "gemini",
  "created_at": "${getTodayIso()}",
  "scenario": "Reforço personalizado gerado após sessão por voz no Gemini Live.",
  "phrases": [
    {
      "id": "p1",
      "speaker": "Tutor",
      "en": "Have you had a chance to review the updated timeline yet?",
      "pt": "Você já teve a chance de revisar o cronograma atualizado?",
      "chunk": "have a chance to + verb",
      "connected_speech": "had a → /hæɾə/ (flap 'd' ligando ao 'a')",
      "pause_seconds": 4
    },
    {
      "id": "p2",
      "speaker": "You",
      "en": "We've run into a minor bug, so we'll push the release by one day.",
      "pt": "Esbarramos em um pequeno bug, então vamos adiar o lançamento em um dia.",
      "chunk": "run into / push by one day",
      "connected_speech": "run into a → /rʌnɪntəwə/",
      "pause_seconds": 5
    },
    {
      "id": "p3",
      "speaker": "Tutor",
      "en": "Let's reach out to the client right after this call.",
      "pt": "Vamos entrar em contato com o cliente logo depois desta chamada.",
      "chunk": "reach out to / right after",
      "connected_speech": "right after → /raɪɾˈæftər/",
      "pause_seconds": 4
    }
  ],
  "quiz": [
    {
      "prompt_pt": "Qual frase usa corretamente o Present Perfect para perguntar até o momento atual?",
      "options": [
        "Have you had a chance to review it yet?",
        "Did you had a chance to review it yet?",
        "Have you chance to review it?"
      ],
      "correct_index": 0,
      "explanation": "O Present Perfect usa 'have + particípio (had)'."
    },
    {
      "prompt_pt": "O que significa 'reach out to the client'?",
      "options": [
        "Ignorar o cliente.",
        "Entrar em contato com o cliente.",
        "Cancelar o contrato."
      ],
      "correct_index": 1,
      "explanation": "'Reach out to' é o phrasal verb padrão para iniciar contato."
    }
  ]
}
\`\`\``;

const runtime = {
  baseLessons: [],
  state: loadState(),
  activeTab: "today", // today | track | import | progress
  previousTab: "today",
  activeLessonId: null,
  filters: { level: "ALL", topic: "ALL", search: "" },
  quizAnswers: {},
  revealedPhrases: new Set(),
  showPromptPreview: false,
  importDraft: "",
  importFeedback: null,
  backupFeedback: null,
  player: null,
};

function getAllLessons() {
  return [...runtime.state.custom_lessons, ...runtime.baseLessons];
}

function getActiveLesson() {
  if (!runtime.activeLessonId) return null;
  return getAllLessons().find((l) => l.id === runtime.activeLessonId) || null;
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", theme === "light" ? "#F4F6FB" : "#0B0F19");
  }
}

let toastTimer = null;

function showToast(message) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  region.innerHTML = "";
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  region.appendChild(el);
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.remove();
    toastTimer = null;
  }, 2600);
}

function syncNavigation() {
  const streakVal = document.getElementById("header-streak-value");
  if (streakVal) {
    streakVal.textContent = `${runtime.state.streak.current}d`;
  }

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    const isCurrent = !runtime.activeLessonId && btn.getAttribute("data-tab") === runtime.activeTab;
    if (isCurrent) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
}

function render() {
  const main = document.getElementById("main-content");
  if (!main) return;

  syncNavigation();

  const lessons = getAllLessons();
  const activeLesson = getActiveLesson();

  if (activeLesson) {
    main.innerHTML = renderLessonView({
      lesson: activeLesson,
      state: runtime.state,
      playerState: runtime.player.getState(),
      quizAnswers: runtime.quizAnswers,
      showPromptPreview: runtime.showPromptPreview,
      revealedPhrases: runtime.revealedPhrases,
    });
    return;
  }

  switch (runtime.activeTab) {
    case "track":
      main.innerHTML = renderTrackView({
        lessons,
        state: runtime.state,
        filters: runtime.filters,
      });
      break;
    case "import":
      main.innerHTML = renderImportView({
        state: runtime.state,
        importDraft: runtime.importDraft,
        importFeedback: runtime.importFeedback,
      });
      break;
    case "progress":
      main.innerHTML = renderProgressView({
        lessons,
        state: runtime.state,
        backupFeedback: runtime.backupFeedback,
      });
      break;
    case "today":
    default:
      main.innerHTML = renderTodayView({
        lessons,
        state: runtime.state,
      });
      break;
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function openLesson(lessonId) {
  runtime.player.stop({ clearSession: true });
  runtime.previousTab = runtime.activeTab;
  runtime.activeLessonId = lessonId;
  runtime.quizAnswers = {};
  runtime.revealedPhrases = new Set();
  runtime.showPromptPreview = false;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function switchTab(tab) {
  runtime.player.stop({ clearSession: true });
  runtime.activeLessonId = null;
  runtime.activeTab = tab;
  runtime.backupFeedback = null;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function startShadowForIndex(lesson, index) {
  runtime.player.startInteractiveShadowing(lesson, index, {
    playbackRate: runtime.state.preferences.playback_rate,
    autoPauseMultiplier: runtime.state.preferences.auto_pause_multiplier,
    recordingEnabled: runtime.state.preferences.recording_enabled,
    speechRecognitionEnabled: runtime.state.preferences.speech_recognition_enabled,
  });
}

function handleActionClick(target) {
  const action = target.getAttribute("data-action");
  const lesson = getActiveLesson();

  switch (action) {
    case "toggle-theme": {
      const next = runtime.state.preferences.theme === "dark" ? "light" : "dark";
      runtime.state.preferences.theme = next;
      saveState(runtime.state);
      applyTheme(next);
      if (runtime.activeTab === "progress" && !runtime.activeLessonId) render();
      showToast(next === "dark" ? "Tema escuro ativado" : "Tema claro ativado");
      break;
    }

    case "set-theme": {
      const next = target.getAttribute("data-value");
      if (next === "dark" || next === "light") {
        runtime.state.preferences.theme = next;
        saveState(runtime.state);
        applyTheme(next);
        render();
      }
      break;
    }

    case "set-recording": {
      runtime.state.preferences.recording_enabled = target.getAttribute("data-value") === "true";
      saveState(runtime.state);
      render();
      break;
    }

    case "set-speech-rec": {
      runtime.state.preferences.speech_recognition_enabled =
        target.getAttribute("data-value") === "true";
      saveState(runtime.state);
      render();
      break;
    }

    case "set-display-mode": {
      const mode = target.getAttribute("data-value");
      if (ALLOWED_DISPLAY_MODES.includes(mode)) {
        runtime.state.preferences.display_mode = mode;
        runtime.revealedPhrases = new Set();
        saveState(runtime.state);
        render();
      }
      break;
    }

    case "toggle-reveal-phrase": {
      const idx = Number(target.getAttribute("data-phrase-index"));
      if (Number.isInteger(idx)) {
        if (runtime.revealedPhrases.has(idx)) {
          runtime.revealedPhrases.delete(idx);
        } else {
          runtime.revealedPhrases.add(idx);
        }
        render();
      }
      break;
    }

    case "open-lesson": {
      const id = target.getAttribute("data-lesson-id");
      if (id) openLesson(id);
      break;
    }

    case "back-from-lesson": {
      switchTab(runtime.previousTab || "today");
      break;
    }

    case "filter-level": {
      runtime.filters.level = target.getAttribute("data-value") || "ALL";
      render();
      break;
    }

    case "filter-topic": {
      runtime.filters.topic = target.getAttribute("data-value") || "ALL";
      render();
      break;
    }

    case "reset-track-filters": {
      runtime.filters = { level: "ALL", topic: "ALL", search: "" };
      render();
      break;
    }

    case "set-rate": {
      const rate = Number(target.getAttribute("data-value"));
      if (PLAYBACK_RATES.includes(rate)) {
        runtime.state.preferences.playback_rate = rate;
        saveState(runtime.state);
        render();
        showToast(`Velocidade ajustada para ${rate === 1 ? "1.0" : rate}x`);
      }
      break;
    }

    case "play-dialogue": {
      if (!lesson) break;
      const pState = runtime.player.getState();
      if (pState.status === "playing" && pState.phase === "dialogue") {
        runtime.player.stop();
      } else {
        runtime.player.playFullDialogue(lesson, {
          playbackRate: runtime.state.preferences.playback_rate,
        });
      }
      break;
    }

    case "play-phrase":
    case "play-native-current": {
      if (!lesson) break;
      const idx = Number(target.getAttribute("data-phrase-index"));
      runtime.player.playSinglePhrase(lesson, idx, {
        playbackRate: runtime.state.preferences.playback_rate,
      });
      break;
    }

    case "play-user-recording": {
      runtime.player.playUserRecording();
      break;
    }

    case "shadow-phrase": {
      if (!lesson) break;
      const idx = Number(target.getAttribute("data-phrase-index"));
      startShadowForIndex(lesson, idx);
      break;
    }

    case "finish-recording": {
      runtime.player.finishRecordingEarly();
      break;
    }

    case "player-toggle": {
      if (!lesson) break;
      const pState = runtime.player.getState();
      if (pState.phase === "recording") {
        runtime.player.finishRecordingEarly();
      } else if (pState.status === "playing" && pState.phase !== "dialogue") {
        runtime.player.stop();
      } else {
        startShadowForIndex(lesson, pState.phraseIndex || 0);
      }
      break;
    }

    case "player-prev": {
      if (!lesson) break;
      const prevIdx = Math.max(0, runtime.player.getState().phraseIndex - 1);
      startShadowForIndex(lesson, prevIdx);
      break;
    }

    case "player-next": {
      if (!lesson) break;
      const nextIdx = Math.min(lesson.phrases.length - 1, runtime.player.getState().phraseIndex + 1);
      startShadowForIndex(lesson, nextIdx);
      break;
    }

    case "answer-quiz": {
      const qIdx = Number(target.getAttribute("data-quiz-index"));
      const optIdx = Number(target.getAttribute("data-option-index"));
      runtime.quizAnswers[qIdx] = optIdx;
      render();
      break;
    }

    case "copy-gemini-prompt": {
      if (!lesson) break;
      const prompt = buildGeminiMissionPrompt(lesson);
      copyTextToClipboard(prompt).then((copied) => {
        showToast(
          copied
            ? "Missão Gemini Live copiada! Cole no Gemini e ative o Live."
            : "Não foi possível copiar automaticamente — abra 'Ver prompt'."
        );
      });
      break;
    }

    case "toggle-prompt-preview": {
      runtime.showPromptPreview = !runtime.showPromptPreview;
      render();
      break;
    }

    case "rate-srs": {
      if (!lesson) break;
      const rating = target.getAttribute("data-rating");
      const todayIso = getTodayIso();
      const updated = calculateNextReview(runtime.state.progress[lesson.id], rating, todayIso);
      runtime.state.progress[lesson.id] = updated;
      runtime.state.streak = updateStreak(runtime.state.streak, todayIso);
      saveState(runtime.state);
      showToast(
        updated.interval_days === 0
          ? "Agendada para revisar ainda hoje!"
          : `Revisão agendada para daqui a ${updated.interval_days} dia(s)!`
      );
      switchTab("today");
      break;
    }

    case "import-gemini-json": {
      const textarea = document.getElementById("gemini-json-input");
      runtime.importDraft = textarea ? textarea.value : runtime.importDraft;
      const existingIds = getAllLessons().map((l) => l.id);
      const res = parseAndValidateGeminiLesson(runtime.importDraft, existingIds);

      if (!res.ok) {
        runtime.importFeedback = { type: "error", messages: res.errors };
      } else {
        runtime.state.custom_lessons.unshift(res.lesson);
        saveState(runtime.state);
        runtime.importDraft = "";
        runtime.importFeedback = {
          type: "success",
          messages: [`Aula '${res.lesson.title}' importada e adicionada à fila de hoje!`],
          lessonId: res.lesson.id,
        };
        showToast("Reforço do Gemini Live importado!");
      }
      render();
      break;
    }

    case "fill-sample-gemini": {
      runtime.importDraft = SAMPLE_GEMINI_RESPONSE;
      runtime.importFeedback = null;
      render();
      break;
    }

    case "clear-import-draft": {
      runtime.importDraft = "";
      runtime.importFeedback = null;
      render();
      break;
    }

    case "delete-custom-lesson": {
      const id = target.getAttribute("data-lesson-id");
      runtime.state.custom_lessons = runtime.state.custom_lessons.filter((l) => l.id !== id);
      delete runtime.state.progress[id];
      saveState(runtime.state);
      showToast("Reforço removido.");
      render();
      break;
    }

    case "export-backup": {
      const json = exportStateJson(runtime.state);
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fluentloop-backup-${getTodayIso()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast("Backup V2 exportado com sucesso!");
      break;
    }
  }
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-tab]");
    if (tabBtn) {
      switchTab(tabBtn.getAttribute("data-tab"));
      return;
    }

    const actionEl = event.target.closest("[data-action]");
    if (actionEl && actionEl.tagName !== "SELECT") {
      handleActionClick(actionEl);
    }
  });

  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches('[data-action="set-pause-mult"]')) {
      const mult = Number(target.value);
      if (Number.isFinite(mult) && mult >= 0.5 && mult <= 2.5) {
        runtime.state.preferences.auto_pause_multiplier = mult;
        saveState(runtime.state);
        showToast(`Janela de fala: ${mult === 1 ? "1.0" : mult}x`);
      }
    } else if (target.id === "backup-file-input") {
      const file = target.files?.[0];
      if (!file) return;
      file.text().then((raw) => {
        const res = importStateJson(raw);
        if (!res.ok) {
          runtime.backupFeedback = { type: "error", messages: res.errors };
        } else {
          runtime.state = res.state;
          applyTheme(runtime.state.preferences.theme);
          runtime.backupFeedback = {
            type: "success",
            messages: ["Backup restaurado com sucesso!"],
          };
          showToast("Backup restaurado!");
        }
        render();
      });
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "gemini-json-input") {
      runtime.importDraft = event.target.value;
    } else if (event.target.id === "track-search-input") {
      runtime.filters.search = event.target.value;
      const cursorPos = event.target.selectionStart;
      render();
      const restored = document.getElementById("track-search-input");
      if (restored) {
        restored.focus();
        if (typeof cursorPos === "number") {
          restored.setSelectionRange(cursorPos, cursorPos);
        }
      }
    }
  });

  window.addEventListener("beforeunload", () => {
    runtime.player?.stop({ clearSession: true });
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Service Worker unavailable; app continues normally.
    });
  }
}

async function init() {
  applyTheme(runtime.state.preferences.theme);

  runtime.player = new PimsleurPlayer((playerState) => {
    const activeLesson = getActiveLesson();
    if (activeLesson) {
      updatePlayerDom(playerState, activeLesson);
    }
  });

  bindEvents();

  try {
    const response = await fetch("./data/lessons.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    runtime.baseLessons = await response.json();
  } catch (err) {
    const main = document.getElementById("main-content");
    if (main) {
      main.innerHTML = `<div class="alert alert-error">Erro ao carregar data/lessons.json: ${err.message}</div>`;
    }
    return;
  }

  render();
  registerServiceWorker();
}

init();
