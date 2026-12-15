/**
 * FluentLoop App Bootstrap, Global State, Routing, and Event Wiring.
 */

import { PimsleurPlayer, PLAYBACK_RATES } from "./audio.js";
import { buildGeminiMissionPrompt, parseAndValidateGeminiLesson } from "./geminiBridge.js";
import { calculateNextReview, getTodayIso, updateStreak } from "./srs.js";
import {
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

const SAMPLE_GEMINI_RESPONSE = `Excelente roleplay! Notei dois pontos rápidos para reforçar. Aqui está o seu bloco personalizado:

\`\`\`json
{
  "id": "gemini-b1-reforco-demo",
  "title": "Reforço: Conversa natural no café",
  "level": "B1",
  "category": "Reforço Gemini",
  "accent": "en-US",
  "estimated_minutes": 4,
  "source": "gemini",
  "created_at": "${getTodayIso()}",
  "scenario": "Reforço personalizado com base nos chunks praticados no roleplay.",
  "phrases": [
    {
      "id": "p1",
      "en": "I'm about to head into a meeting, can we talk later?",
      "pt": "Estou prestes a entrar em uma reunião, podemos falar depois?",
      "chunk": "be about to head into",
      "connected_speech": "about to → /əˈbaʊtə/ (redução suave do 't')",
      "pause_seconds": 4
    },
    {
      "id": "p2",
      "en": "Thanks for checking in, I really appreciate it.",
      "pt": "Obrigado por perguntar como estou, eu realmente valorizo isso.",
      "chunk": "thanks for checking in",
      "connected_speech": "checking in → /ˈtʃɛkɪŋɪn/ (ligação direta sem pausa)",
      "pause_seconds": 4
    },
    {
      "id": "p3",
      "en": "Let's touch base early next week once things calm down.",
      "pt": "Vamos nos falar no começo da próxima semana quando tudo acalmar.",
      "chunk": "touch base / calm down",
      "connected_speech": "once things → /wʌnsθɪŋz/ (fluxo contínuo)",
      "pause_seconds": 4
    }
  ],
  "quiz": [
    {
      "prompt_pt": "Qual chunk significa 'entrar rapidamente em contato para alinhar'?",
      "options": ["touch base", "fall apart", "run out"],
      "correct_index": 0,
      "explanation": "'Touch base' é muito usado em contexto profissional e social nos EUA."
    },
    {
      "prompt_pt": "Como agradecer alguém que perguntou como você está?",
      "options": ["Thanks for checking in.", "Thanks for looking up.", "Thanks for going out."],
      "correct_index": 0,
      "explanation": "'Check in' significa checar como a pessoa está."
    }
  ]
}
\`\`\`

Bons estudos!`;

const runtime = {
  baseLessons: [],
  state: loadState(),
  activeTab: "today", // today | track | import | progress
  previousTab: "today",
  activeLessonId: null,
  filters: { level: "ALL", category: "ALL" },
  quizAnswers: {},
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
  runtime.player.stop();
  runtime.previousTab = runtime.activeTab;
  runtime.activeLessonId = lessonId;
  runtime.quizAnswers = {};
  runtime.showPromptPreview = false;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function switchTab(tab) {
  runtime.player.stop();
  runtime.activeLessonId = null;
  runtime.activeTab = tab;
  runtime.backupFeedback = null;
  render();
  window.scrollTo({ top: 0, behavior: "instant" });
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

    case "filter-category": {
      runtime.filters.category = target.getAttribute("data-value") || "ALL";
      render();
      break;
    }

    case "set-rate": {
      const rate = Number(target.getAttribute("data-value"));
      if (PLAYBACK_RATES.includes(rate)) {
        runtime.state.preferences.playback_rate = rate;
        saveState(runtime.state);
        render();
        showToast(`Velocidade ajustada para ${rate}x`);
      }
      break;
    }

    case "play-phrase": {
      if (!lesson) break;
      const idx = Number(target.getAttribute("data-phrase-index"));
      runtime.player.playSinglePhrase(lesson, idx, {
        playbackRate: runtime.state.preferences.playback_rate,
      });
      break;
    }

    case "player-toggle": {
      if (!lesson) break;
      if (runtime.player.getState().status === "playing") {
        runtime.player.stop();
      } else {
        const startIdx =
          runtime.player.getState().phase === "completed"
            ? 0
            : runtime.player.getState().phraseIndex;
        runtime.player.startShadowing(lesson, startIdx, {
          playbackRate: runtime.state.preferences.playback_rate,
          autoPauseMultiplier: runtime.state.preferences.auto_pause_multiplier,
        });
      }
      break;
    }

    case "player-prev": {
      if (!lesson) break;
      const prevIdx = Math.max(0, runtime.player.getState().phraseIndex - 1);
      runtime.player.startShadowing(lesson, prevIdx, {
        playbackRate: runtime.state.preferences.playback_rate,
        autoPauseMultiplier: runtime.state.preferences.auto_pause_multiplier,
      });
      break;
    }

    case "player-next": {
      if (!lesson) break;
      const nextIdx = Math.min(lesson.phrases.length - 1, runtime.player.getState().phraseIndex + 1);
      runtime.player.startShadowing(lesson, nextIdx, {
        playbackRate: runtime.state.preferences.playback_rate,
        autoPauseMultiplier: runtime.state.preferences.auto_pause_multiplier,
      });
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
            ? "Prompt 'Missão no Gemini' copiado!"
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
        showToast("Reforço do Gemini importado!");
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
      showToast("Backup exportado com sucesso!");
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
        showToast(`Multiplicador de pausa: ${mult}x`);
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
    }
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Service Worker unavailable (e.g. file:// origin); app continues normally.
    });
  }
}

async function init() {
  applyTheme(runtime.state.preferences.theme);

  runtime.player = new PimsleurPlayer((playerState) => {
    const activeLesson = getActiveLesson();
    if (activeLesson) {
      updatePlayerDom(playerState, activeLesson.phrases.length);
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
