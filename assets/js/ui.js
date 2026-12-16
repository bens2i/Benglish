/**
 * UI rendering functions for FluentLoop V2 (Hoje, Trilha dinâmica, Aula com Diálogo/Shadowing, Importar, Progresso).
 */

import {
  ALLOWED_LEVELS,
  buildGeminiMissionPrompt,
} from "./geminiBridge.js";
import { PLAYBACK_RATES } from "./audio.js";
import { calculateNextReview, getDueLessons, getTodayIso, isDueForReview } from "./srs.js";

const ICONS = {
  flame:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c.5 3.5-2 5.5-2 8.5a4 4 0 0 0 8 0c0-3.5-2.5-6.5-6-8.5z"/><path d="M12 13.5a2 2 0 0 0-2 2 2 2 0 0 0 4 0c0-1-.5-1.5-2-2z"/></svg>',
  trophy:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>',
  arrowLeft:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
  arrowRight:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>',
  play:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/></svg>',
  stop:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>',
  prev:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>',
  next:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>',
  volume:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  mic:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 19v3M8 22h8"/></svg>',
  headphones:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
  copy:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  sparkle:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z"/></svg>',
  download:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  upload:
    '<svg class="ui-icon ui-icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
};

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatRateLabel(rate) {
  return rate === 1 ? "1.0x" : `${rate}x`;
}

/**
 * Dynamically build topic filter list from the union of all lessons' topics,
 * sorted by frequency descending then alphabetically.
 * @param {Array<object>} lessons
 * @returns {Array<{ topic: string, count: number }>}
 */
export function getDynamicTopics(lessons) {
  const counts = new Map();
  for (const lesson of lessons) {
    if (!Array.isArray(lesson.topics)) continue;
    for (const raw of lesson.topics) {
      const topic = String(raw || "").trim();
      if (!topic) continue;
      counts.set(topic, (counts.get(topic) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
}

function formatReviewBadge(progressEntry, todayIso) {
  if (!progressEntry) {
    return '<span class="badge">Nova</span>';
  }
  if (isDueForReview(progressEntry, todayIso)) {
    return '<span class="badge badge-due">Revisar hoje</span>';
  }
  const [, month, day] = progressEntry.next_review.split("-");
  return `<span class="badge">Próx: ${day}/${month}</span>`;
}

function renderLessonCard(lesson, progressMap, todayIso) {
  const prog = progressMap[lesson.id];
  const isGemini = lesson.source === "gemini";
  const topics = Array.isArray(lesson.topics) ? lesson.topics : [];

  return `
    <article class="card lesson-card">
      <div class="stack" style="gap: 8px;">
        <div class="badge-row">
          <span class="badge badge-level">${escapeHtml(lesson.level)}</span>
          ${isGemini ? `<span class="badge badge-gemini">${ICONS.sparkle} Reforço Gemini</span>` : `<span class="badge">${escapeHtml(lesson.category)}</span>`}
          <span class="badge">${escapeHtml(lesson.accent)}</span>
          ${formatReviewBadge(prog, todayIso)}
        </div>
        <h3 class="lesson-card-title">${escapeHtml(lesson.title)}</h3>
        <p class="muted small">${escapeHtml(lesson.scenario)}</p>
        ${
          topics.length > 0
            ? `<div class="badge-row">${topics
                .map((t) => `<span class="badge">${escapeHtml(t)}</span>`)
                .join("")}</div>`
            : ""
        }
      </div>
      <div class="btn-row" style="justify-content: space-between;">
        <span class="muted small tabular">${lesson.phrases.length} falas · ~${lesson.estimated_minutes} min</span>
        <button type="button" class="btn btn-primary" data-action="open-lesson" data-lesson-id="${escapeHtml(lesson.id)}">
          ${prog ? "Revisar" : "Estudar"}
        </button>
      </div>
    </article>
  `;
}

export function renderTodayView({ lessons, state }) {
  const todayIso = getTodayIso();
  const dueLessons = getDueLessons(lessons, state.progress, todayIso);
  const nextLesson = dueLessons[0] || lessons[0];
  const completedTotal = Object.values(state.progress).reduce(
    (sum, p) => sum + (p.completed_count || 0),
    0
  );

  return `
    <section class="stack-lg" aria-label="Resumo de hoje">
      <div class="card card-elevated stack">
        <div class="badge-row">
          <span class="badge badge-due">${ICONS.flame} ${state.streak.current} dia(s) seguido(s)</span>
          <span class="badge">Recorde: ${state.streak.best}d</span>
          <span class="badge">${completedTotal} sessões concluídas</span>
        </div>
        <h1 class="page-title">${dueLessons.length > 0 ? "Sua fila de prática hoje" : "Tudo revisado por hoje!"}</h1>
        <p class="muted">
          ${
            dueLessons.length > 0
              ? `Você tem <strong>${dueLessons.length}</strong> aula(s) prontas para diálogo completo, shadowing com voz e revisão espaçada.`
              : "Excelente consistência. Você pode explorar outra aula na trilha ou importar um reforço do Gemini Live."
          }
        </p>
        <div class="btn-row">
          ${
            nextLesson
              ? `<button type="button" class="btn btn-primary" data-action="open-lesson" data-lesson-id="${escapeHtml(nextLesson.id)}">
                  ${dueLessons.length > 0 ? "Iniciar próxima aula" : "Praticar novamente"}
                </button>`
              : ""
          }
          <button type="button" class="btn btn-secondary" data-tab="import">
            ${ICONS.sparkle}
            <span>Colar reforço do Gemini</span>
          </button>
        </div>
      </div>

      <div class="stack">
        <h2 class="section-title tabular">Fila de Revisão (${dueLessons.length})</h2>
        ${
          dueLessons.length > 0
            ? `<div class="cards-grid">
                ${dueLessons.slice(0, 6).map((lesson) => renderLessonCard(lesson, state.progress, todayIso)).join("")}
              </div>
              ${
                dueLessons.length > 6
                  ? `<div><button type="button" class="btn btn-secondary" data-tab="track">Ver todas as ${dueLessons.length} aulas na Trilha</button></div>`
                  : ""
              }`
            : `<div class="card stack">
                <p class="muted">Nenhuma aula pendente no SRS para hoje. Que tal fazer uma nova missão no Gemini Live?</p>
                <div>
                  <button type="button" class="btn btn-secondary" data-tab="track">Ver toda a trilha</button>
                </div>
              </div>`
        }
      </div>
    </section>
  `;
}

export function renderTrackView({ lessons, state, filters }) {
  const todayIso = getTodayIso();
  const dynamicTopics = getDynamicTopics(lessons);
  const query = (filters.search || "").trim().toLowerCase();

  const filtered = lessons.filter((lesson) => {
    const levelMatch = filters.level === "ALL" || lesson.level === filters.level;
    const topicMatch =
      filters.topic === "ALL" ||
      (Array.isArray(lesson.topics) && lesson.topics.includes(filters.topic));
    const searchMatch =
      !query ||
      lesson.title.toLowerCase().includes(query) ||
      lesson.scenario.toLowerCase().includes(query) ||
      (lesson.grammar_note || "").toLowerCase().includes(query) ||
      (Array.isArray(lesson.topics) &&
        lesson.topics.some((t) => t.toLowerCase().includes(query)));
    return levelMatch && topicMatch && searchMatch;
  });

  return `
    <section class="stack-lg" aria-label="Trilha de aulas">
      <div class="stack" style="gap: 6px;">
        <h1 class="page-title">Trilha de Aulas (${lessons.length})</h1>
        <p class="muted">24 diálogos completos do A1 ao C2 com matriz gramatical, chunks e connected speech.</p>
      </div>

      <div class="card stack" style="gap: 14px;">
        <div class="stack" style="gap: 6px;">
          <label for="track-search-input" class="small muted">Buscar por tema, título ou cenário</label>
          <input
            id="track-search-input"
            type="search"
            class="search-field"
            placeholder="Ex.: Present Perfect, Phrasal Verbs, aeroporto, reunião..."
            value="${escapeHtml(filters.search || "")}"
          >
        </div>

        <div class="stack" style="gap: 6px;">
          <span class="small muted">Nível CEFR</span>
          <div class="filter-scroll" role="group" aria-label="Filtro de nível">
            <button type="button" class="chip" data-action="filter-level" data-value="ALL" aria-pressed="${filters.level === "ALL"}">Todos</button>
            ${ALLOWED_LEVELS.map(
              (lvl) =>
                `<button type="button" class="chip" data-action="filter-level" data-value="${lvl}" aria-pressed="${filters.level === lvl}">${lvl}</button>`
            ).join("")}
          </div>
        </div>

        <div class="stack" style="gap: 6px;">
          <span class="small muted">Tema gramatical / funcional (${dynamicTopics.length})</span>
          <div class="filter-scroll" role="group" aria-label="Filtro dinâmico de tema">
            <button type="button" class="chip" data-action="filter-topic" data-value="ALL" aria-pressed="${filters.topic === "ALL"}">Todos os temas</button>
            ${dynamicTopics
              .map(
                ({ topic, count }) =>
                  `<button type="button" class="chip" data-action="filter-topic" data-value="${escapeHtml(topic)}" aria-pressed="${filters.topic === topic}">${escapeHtml(topic)} (${count})</button>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <p class="muted small tabular">Exibindo ${filtered.length} de ${lessons.length} aula(s)</p>

      ${
        filtered.length > 0
          ? `<div class="cards-grid">
              ${filtered.map((lesson) => renderLessonCard(lesson, state.progress, todayIso)).join("")}
            </div>`
          : `<div class="card stack">
              <p class="muted">Nenhuma aula encontrada com os filtros combinados atuais.</p>
              <div>
                <button type="button" class="btn btn-secondary" data-action="reset-track-filters">Limpar filtros</button>
              </div>
            </div>`
      }
    </section>
  `;
}

export function renderShadowingFeedbackHtml(playerState, lesson) {
  const result = playerState.shadowResult;
  const isRecording = playerState.phase === "recording";

  if (isRecording) {
    const phrase = lesson.phrases[playerState.phraseIndex];
    return `
      <div class="shadowing-feedback">
        <div class="badge-row" style="justify-content: space-between;">
          <span class="badge badge-due">${ICONS.mic} Gravando sua voz…</span>
          <button type="button" class="btn btn-secondary" data-action="finish-recording">
            Concluir fala
          </button>
        </div>
        <p class="small muted">Repita em voz alta:</p>
        <p class="phrase-en">${escapeHtml(phrase?.en || "")}</p>
        ${
          playerState.liveTranscript
            ? `<p class="small muted">Capturado: “${escapeHtml(playerState.liveTranscript)}”</p>`
            : ""
        }
      </div>
    `;
  }

  if (!result) return "";

  const phrase = lesson.phrases[result.phraseIndex];
  const diff = result.diff;

  return `
    <div class="shadowing-feedback">
      <div class="badge-row" style="justify-content: space-between;">
        <span class="badge badge-level">Resultado · Fala ${result.phraseIndex + 1}</span>
        ${
          diff
            ? `<span class="badge ${diff.percent >= 80 ? "badge-gemini" : "badge-due"}">Acerto: ${diff.percent}% (${diff.hits}/${diff.total})</span>`
            : `<span class="badge">Autoavaliação auditiva</span>`
        }
      </div>

      ${
        diff
          ? `<div class="diff-sentence" aria-label="Comparação palavra por palavra">
              ${diff.words
                .map(
                  (w) =>
                    `<span class="${w.matched ? "word-hit" : "word-miss"}">${escapeHtml(w.text)}</span>`
                )
                .join("")}
            </div>
            <p class="small muted">
              ${
                diff.transcript
                  ? `Você disse: “${escapeHtml(diff.transcript)}”`
                  : "Nenhuma fala reconhecida — tente novamente falando mais próximo ao microfone."
              }
            </p>`
          : `<p class="phrase-en">${escapeHtml(phrase?.en || "")}</p>`
      }

      <div class="compare-actions">
        <button type="button" class="btn btn-secondary" data-action="play-native-current" data-phrase-index="${result.phraseIndex}">
          ${ICONS.volume}
          <span>Ouvir Nativo</span>
        </button>
        <button type="button" class="btn btn-emerald" data-action="play-user-recording" ${result.hasRecording ? "" : "disabled"}>
          ${ICONS.mic}
          <span>Ouvir Minha Voz</span>
        </button>
      </div>
    </div>
  `;
}

export function renderLessonView({
  lesson,
  state,
  playerState,
  quizAnswers,
  showPromptPreview,
  revealedPhrases = new Set(),
}) {
  const todayIso = getTodayIso();
  const currentProgress = state.progress[lesson.id];
  const playbackRate = state.preferences.playback_rate;
  const pauseMult = state.preferences.auto_pause_multiplier;
  const displayMode = state.preferences.display_mode || "focus";
  const isPlaying = playerState.status === "playing";
  const isDialogue = isPlaying && playerState.phase === "dialogue";
  const activeIdx = playerState.phraseIndex;
  const topics = Array.isArray(lesson.topics) ? lesson.topics : [];

  const displayModes = [
    { id: "full", label: "Apoio total" },
    { id: "focus", label: "Foco em Inglês" },
    { id: "listening", label: "Escuta Pura" },
  ];

  const previewIntervals = {
    again: calculateNextReview(currentProgress, "again", todayIso).interval_days,
    hard: calculateNextReview(currentProgress, "hard", todayIso).interval_days,
    good: calculateNextReview(currentProgress, "good", todayIso).interval_days,
    easy: calculateNextReview(currentProgress, "easy", todayIso).interval_days,
  };

  const promptText = buildGeminiMissionPrompt(lesson);

  return `
    <section class="stack-lg" aria-label="Aula ativa">
      <div class="stack" style="gap: 10px;">
        <div>
          <button type="button" class="btn btn-secondary" data-action="back-from-lesson">
            ${ICONS.arrowLeft}
            <span>Voltar</span>
          </button>
        </div>
        <div class="badge-row">
          <span class="badge badge-level">${escapeHtml(lesson.level)}</span>
          <span class="badge ${lesson.source === "gemini" ? "badge-gemini" : ""}">${escapeHtml(lesson.category)}</span>
          <span class="badge">${escapeHtml(lesson.accent)}</span>
          <span class="badge">~${lesson.estimated_minutes} min</span>
        </div>
        <h1 class="page-title">${escapeHtml(lesson.title)}</h1>
        <p class="muted">${escapeHtml(lesson.scenario)}</p>

        <div class="grammar-callout">
          <div class="badge-row">
            ${topics.map((t) => `<span class="badge badge-level">${escapeHtml(t)}</span>`).join("")}
          </div>
          <p class="small muted"><strong>Nota gramatical:</strong> ${escapeHtml(lesson.grammar_note || "")}</p>
        </div>

        <div class="display-mode-bar">
          <span class="small muted">Modo de visualização</span>
          <div class="segmented-control" role="group" aria-label="Modo de visualização da aula">
            ${displayModes
              .map(
                (mode) =>
                  `<button type="button" class="segmented-btn" data-action="set-display-mode" data-value="${mode.id}" aria-pressed="${displayMode === mode.id}">${mode.label}</button>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <!-- Player V2: Full Dialogue + Interactive Shadowing -->
      <div class="card player-card stack" id="pimsleur-player">
        <div class="player-header">
          <div class="stack" style="gap: 4px;">
            <h2 class="section-title">Diálogo &amp; Shadowing Interativo</h2>
            <p class="muted small">Ouça o diálogo completo primeiro e depois pratique fala por fala com gravação.</p>
          </div>
          <div class="phase-indicator" id="player-phase-indicator">
            <span class="phase-dot ${phaseDotClass(playerState)}" id="player-phase-dot"></span>
            <span id="player-phase-text">${formatPhaseLabel(playerState, lesson.phrases.length)}</span>
          </div>
        </div>

        <div class="btn-row">
          <button type="button" class="btn ${isDialogue ? "btn-danger" : "btn-primary"}" data-action="play-dialogue" id="dialogue-toggle-btn">
            ${isDialogue ? `${ICONS.stop}<span>Parar diálogo</span>` : `${ICONS.headphones}<span>Ouvir diálogo completo (${lesson.phrases.length} falas)</span>`}
          </button>
        </div>

        <div class="countdown-track" aria-hidden="true">
          <div class="countdown-fill" id="player-countdown-fill" style="width: ${computeCountdownPercent(playerState)}%;"></div>
        </div>

        <div id="player-notice" class="notice-banner" ${playerState.notice ? "" : "hidden"}>
          ${escapeHtml(playerState.notice)}
        </div>

        <div class="player-controls">
          <button type="button" class="btn btn-secondary" data-action="player-prev" aria-label="Fala anterior">
            ${ICONS.prev}
            <span>Anterior</span>
          </button>
          <button type="button" class="btn ${isPlaying && !isDialogue ? "btn-danger" : "btn-emerald"}" data-action="player-toggle" id="player-toggle-btn">
            ${
              playerState.phase === "recording"
                ? `${ICONS.stop}<span>Concluir</span>`
                : isPlaying && !isDialogue
                ? `${ICONS.stop}<span>Parar</span>`
                : `${ICONS.mic}<span>Shadowing</span>`
            }
          </button>
          <button type="button" class="btn btn-secondary" data-action="player-next" aria-label="Próxima fala">
            <span>Próxima</span>
            ${ICONS.next}
          </button>
        </div>

        <div id="shadowing-feedback-container">
          ${renderShadowingFeedbackHtml(playerState, lesson)}
        </div>

        <div class="player-settings">
          <div class="pref-field">
            <span class="small muted">Velocidade</span>
            <div class="rate-group" role="group" aria-label="Velocidade do áudio">
              ${PLAYBACK_RATES.map(
                (rate) =>
                  `<button type="button" class="rate-btn" data-action="set-rate" data-value="${rate}" aria-pressed="${playbackRate === rate}">${formatRateLabel(rate)}</button>`
              ).join("")}
            </div>
          </div>
          <label class="pref-field">
            <span class="small muted">Janela de fala</span>
            <select class="select-field" data-action="set-pause-mult" aria-label="Multiplicador de pausa">
              ${[0.8, 1.0, 1.25, 1.5]
                .map(
                  (m) =>
                    `<option value="${m}" ${pauseMult === m ? "selected" : ""}>${m === 1 ? "1.0x" : `${m}x`}</option>`
                )
                .join("")}
            </select>
          </label>
        </div>
      </div>

      <!-- Connected Dialogue Lines -->
      <div class="stack">
        <h2 class="section-title tabular">Diálogo Completo (${lesson.phrases.length} falas)</h2>
        ${lesson.phrases
          .map((phrase, idx) => {
            const isActive = isPlaying && activeIdx === idx;
            const isRevealed = revealedPhrases.has(idx);
            const blurEn = displayMode === "listening" && !isRevealed;
            const blurPt = (displayMode === "focus" || displayMode === "listening") && !isRevealed;

            let textBlockHtml;
            if (displayMode === "listening") {
              textBlockHtml = `
                <button
                  type="button"
                  class="reveal-target"
                  data-action="toggle-reveal-phrase"
                  data-phrase-index="${idx}"
                  aria-expanded="${isRevealed}"
                  aria-label="${isRevealed ? "Ocultar texto da fala" : "Revelar texto da fala"} ${idx + 1}"
                >
                  <span class="phrase-en blur-text ${blurEn ? "is-blurred" : ""}">${escapeHtml(phrase.en)}</span>
                  <span class="phrase-pt blur-text ${blurPt ? "is-blurred" : ""}">${escapeHtml(phrase.pt)}</span>
                  <span class="reveal-hint">${isRevealed ? "Toque para ocultar" : "Toque para revelar a fala"}</span>
                </button>
              `;
            } else if (displayMode === "focus") {
              textBlockHtml = `
                <p class="phrase-en">${escapeHtml(phrase.en)}</p>
                <button
                  type="button"
                  class="reveal-target"
                  data-action="toggle-reveal-phrase"
                  data-phrase-index="${idx}"
                  aria-expanded="${isRevealed}"
                  aria-label="${isRevealed ? "Ocultar tradução da fala" : "Revelar tradução da fala"} ${idx + 1}"
                >
                  <span class="phrase-pt blur-text ${blurPt ? "is-blurred" : ""}">${escapeHtml(phrase.pt)}</span>
                  <span class="reveal-hint">${isRevealed ? "Toque para ocultar tradução" : "Toque para revelar tradução"}</span>
                </button>
              `;
            } else {
              textBlockHtml = `
                <p class="phrase-en">${escapeHtml(phrase.en)}</p>
                <p class="phrase-pt">${escapeHtml(phrase.pt)}</p>
              `;
            }

            return `
              <article class="card phrase-card ${isActive ? "is-active" : ""}" data-phrase-card="${idx}">
                <div class="phrase-top">
                  <div class="stack" style="gap: 5px; flex: 1;">
                    <span class="speaker-tag">${escapeHtml(phrase.speaker || `Fala ${idx + 1}`)} · #${idx + 1}</span>
                    ${textBlockHtml}
                  </div>
                </div>
                <div class="btn-row">
                  <button type="button" class="btn btn-secondary" data-action="play-phrase" data-phrase-index="${idx}" aria-label="Ouvir fala ${idx + 1}">
                    ${ICONS.volume}
                    <span>Ouvir</span>
                  </button>
                  <button type="button" class="btn btn-secondary" data-action="shadow-phrase" data-phrase-index="${idx}" aria-label="Praticar shadowing na fala ${idx + 1}">
                    ${ICONS.mic}
                    <span>Shadowing</span>
                  </button>
                </div>
                <div class="phrase-meta blur-text ${blurEn ? "is-blurred" : ""}">
                  <span class="chunk-pill">Chunk: ${escapeHtml(phrase.chunk)}</span>
                  <span class="muted"><strong>Connected speech:</strong> ${escapeHtml(phrase.connected_speech)}</span>
                  <span class="muted small tabular">Janela base de fala: ${phrase.pause_seconds}s</span>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>

      <!-- Interactive Quiz -->
      <div class="stack">
        <h2 class="section-title tabular">Quiz Rápido (${lesson.quiz.length})</h2>
        ${lesson.quiz
          .map((item, qIdx) => {
            const selected = quizAnswers[qIdx];
            const answered = Number.isInteger(selected);
            return `
              <article class="card stack" style="gap: 12px;">
                <p><strong>${qIdx + 1}. ${escapeHtml(item.prompt_pt)}</strong></p>
                <div class="quiz-options">
                  ${item.options
                    .map((opt, optIdx) => {
                      let stateClass = "";
                      if (answered) {
                        if (optIdx === item.correct_index) stateClass = "correct";
                        else if (optIdx === selected) stateClass = "wrong";
                      }
                      return `
                        <button type="button" class="quiz-option ${stateClass}" data-action="answer-quiz" data-quiz-index="${qIdx}" data-option-index="${optIdx}">
                          ${escapeHtml(opt)}
                        </button>
                      `;
                    })
                    .join("")}
                </div>
                ${
                  answered
                    ? `<div class="quiz-feedback">
                        <strong>${selected === item.correct_index ? "Correto." : "Quase lá."}</strong>
                        ${escapeHtml(item.explanation)}
                      </div>`
                    : ""
                }
              </article>
            `;
          })
          .join("")}
      </div>

      <!-- Gemini Live Mission Bridge (Atalho J) -->
      <div class="card card-elevated stack">
        <div class="badge-row">
          <span class="badge badge-gemini">${ICONS.sparkle} Gemini Live</span>
          <span class="badge">Atalho J no final</span>
        </div>
        <h2 class="section-title">Missão no Gemini Live</h2>
        <p class="muted">
          1) Copie e cole o prompt no Gemini — ele responderá apenas <em>"Pronto! Pode ativar o Gemini Live para começarmos."</em><br>
          2) Ative o <strong>Gemini Live</strong> e converse por voz praticando os chunks desta aula.<br>
          3) Ao encerrar o Live, envie apenas a letra <strong>J</strong> no chat para receber o JSON de reforço.
        </p>
        <div class="btn-row">
          <button type="button" class="btn btn-emerald" data-action="copy-gemini-prompt">
            ${ICONS.copy}
            <span>Copiar Missão no Gemini Live</span>
          </button>
          <button type="button" class="btn btn-secondary" data-action="toggle-prompt-preview">
            ${showPromptPreview ? "Ocultar prompt" : "Ver prompt"}
          </button>
          <button type="button" class="btn btn-secondary" data-tab="import">
            <span>Importar JSON (J)</span>
            ${ICONS.arrowRight}
          </button>
        </div>
        ${showPromptPreview ? `<pre class="prompt-preview">${escapeHtml(promptText)}</pre>` : ""}
      </div>

      <!-- SRS Rating -->
      <div class="card stack">
        <h2 class="section-title">Concluir &amp; Agendar Revisão (SRS)</h2>
        <p class="muted small">Como você se sentiu produzindo esse diálogo em voz alta?</p>
        <div class="srs-grid">
          <button type="button" class="srs-btn" data-action="rate-srs" data-rating="again">
            <span>De novo</span>
            <span>Hoje (${previewIntervals.again}d)</span>
          </button>
          <button type="button" class="srs-btn" data-action="rate-srs" data-rating="hard">
            <span>Difícil</span>
            <span>Em ${previewIntervals.hard}d</span>
          </button>
          <button type="button" class="srs-btn" data-action="rate-srs" data-rating="good">
            <span>Bom</span>
            <span>Em ${previewIntervals.good}d</span>
          </button>
          <button type="button" class="srs-btn" data-action="rate-srs" data-rating="easy">
            <span>Fácil</span>
            <span>Em ${previewIntervals.easy}d</span>
          </button>
        </div>
      </div>
    </section>
  `;
}

export function renderImportView({ state, importDraft, importFeedback }) {
  const customLessons = state.custom_lessons || [];

  return `
    <section class="stack-lg" aria-label="Importar reforço do Gemini">
      <div class="stack" style="gap: 6px;">
        <h1 class="page-title">Importar Reforço do Gemini Live</h1>
        <p class="muted">
          Depois de encerrar o Gemini Live e enviar a letra <strong>J</strong> no chat, cole o retorno abaixo. O FluentLoop limpa cercas Markdown, aplica defaults seguros e adiciona a aula à fila SRS.
        </p>
      </div>

      <div class="card stack">
        <label for="gemini-json-input" class="small muted">Resposta do Gemini após o atalho J</label>
        <textarea
          id="gemini-json-input"
          class="textarea-field"
          placeholder='Cole aqui o bloco JSON retornado pelo Gemini...'
        >${escapeHtml(importDraft)}</textarea>

        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-action="import-gemini-json">
            Validar e Importar Aula
          </button>
          <button type="button" class="btn btn-secondary" data-action="fill-sample-gemini">
            Preencher Exemplo V2
          </button>
          <button type="button" class="btn btn-secondary" data-action="clear-import-draft">
            Limpar
          </button>
        </div>

        ${
          importFeedback
            ? importFeedback.type === "error"
              ? `<div class="alert alert-error" role="alert">
                  <strong>Não foi possível importar o JSON:</strong>
                  <ul>${importFeedback.messages.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}</ul>
                </div>`
              : `<div class="alert alert-success" role="status">
                  <strong>${escapeHtml(importFeedback.messages[0])}</strong>
                  ${
                    importFeedback.lessonId
                      ? `<div style="margin-top: 10px;">
                          <button type="button" class="btn btn-emerald" data-action="open-lesson" data-lesson-id="${escapeHtml(importFeedback.lessonId)}">
                            Abrir aula importada agora
                          </button>
                        </div>`
                      : ""
                  }
                </div>`
            : ""
        }
      </div>

      <div class="stack">
        <h2 class="section-title tabular">Seus Reforços Importados (${customLessons.length})</h2>
        ${
          customLessons.length > 0
            ? `<div class="cards-grid">
                ${customLessons
                  .map(
                    (lesson) => `
                  <article class="card lesson-card">
                    <div class="stack" style="gap: 8px;">
                      <div class="badge-row">
                        <span class="badge badge-level">${escapeHtml(lesson.level)}</span>
                        <span class="badge badge-gemini">${ICONS.sparkle} Reforço Gemini</span>
                        <span class="badge">${escapeHtml(lesson.created_at)}</span>
                      </div>
                      <h3 class="lesson-card-title">${escapeHtml(lesson.title)}</h3>
                      <p class="muted small">${escapeHtml(lesson.scenario)}</p>
                    </div>
                    <div class="btn-row" style="justify-content: space-between;">
                      <button type="button" class="btn btn-primary" data-action="open-lesson" data-lesson-id="${escapeHtml(lesson.id)}">
                        Estudar
                      </button>
                      <button type="button" class="btn btn-danger" data-action="delete-custom-lesson" data-lesson-id="${escapeHtml(lesson.id)}">
                        Remover
                      </button>
                    </div>
                  </article>
                `
                  )
                  .join("")}
              </div>`
            : `<div class="card">
                <p class="muted">Nenhum reforço importado ainda. Conclua uma Missão no Gemini Live, envie J e cole o JSON aqui.</p>
              </div>`
        }
      </div>
    </section>
  `;
}

export function renderProgressView({ lessons, state, backupFeedback }) {
  const studiedIds = Object.keys(state.progress);
  const completedSessions = Object.values(state.progress).reduce(
    (sum, p) => sum + (p.completed_count || 0),
    0
  );

  const levelBreakdown = ALLOWED_LEVELS.map((lvl) => {
    const levelLessons = lessons.filter((l) => l.level === lvl);
    const done = levelLessons.filter((l) => state.progress[l.id]?.completed_count > 0).length;
    const pct = levelLessons.length > 0 ? Math.round((done / levelLessons.length) * 100) : 0;
    return { lvl, done, total: levelLessons.length, pct };
  });

  return `
    <section class="stack-lg" aria-label="Progresso e configurações">
      <div class="stack" style="gap: 6px;">
        <h1 class="page-title">Seu Progresso</h1>
        <p class="muted">Acompanhe sua cobertura de A1 a C2, configure o shadowing por voz e gerencie seu backup local.</p>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <span class="stat-value">${ICONS.flame}<span>${state.streak.current}d</span></span>
          <span class="stat-label">Sequência atual</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">${ICONS.trophy}<span>${state.streak.best}d</span></span>
          <span class="stat-label">Melhor sequência</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">${studiedIds.length}/${lessons.length}</span>
          <span class="stat-label">Aulas praticadas</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">${completedSessions}</span>
          <span class="stat-label">Sessões concluídas</span>
        </div>
      </div>

      <div class="card stack">
        <h2 class="section-title">Cobertura por Nível CEFR</h2>
        <div class="stack" style="gap: 12px;">
          ${levelBreakdown
            .map(
              (row) => `
            <div class="level-bar-row">
              <div class="level-bar-header">
                <span>${row.lvl}</span>
                <span class="muted small">${row.done}/${row.total} (${row.pct}%)</span>
              </div>
              <div class="level-bar-track">
                <div class="level-bar-fill" style="width: ${row.pct}%;"></div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </div>

      <div class="card stack">
        <h2 class="section-title">Preferências</h2>
        <div class="player-settings">
          <div class="pref-field">
            <span class="small muted">Tema</span>
            <div class="rate-group" role="group" aria-label="Tema da interface">
              <button type="button" class="rate-btn" data-action="set-theme" data-value="dark" aria-pressed="${state.preferences.theme === "dark"}">Escuro</button>
              <button type="button" class="rate-btn" data-action="set-theme" data-value="light" aria-pressed="${state.preferences.theme === "light"}">Claro</button>
            </div>
          </div>
          <div class="pref-field">
            <span class="small muted">Velocidade padrão</span>
            <div class="rate-group" role="group" aria-label="Velocidade padrão">
              ${PLAYBACK_RATES.map(
                (rate) =>
                  `<button type="button" class="rate-btn" data-action="set-rate" data-value="${rate}" aria-pressed="${state.preferences.playback_rate === rate}">${formatRateLabel(rate)}</button>`
              ).join("")}
            </div>
          </div>
        </div>

        <div class="player-settings">
          <div class="pref-field">
            <span class="small muted">Gravação da minha voz (MediaRecorder)</span>
            <div class="rate-group" role="group" aria-label="Gravação de voz">
              <button type="button" class="rate-btn" data-action="set-recording" data-value="true" aria-pressed="${state.preferences.recording_enabled === true}">Ativada</button>
              <button type="button" class="rate-btn" data-action="set-recording" data-value="false" aria-pressed="${state.preferences.recording_enabled === false}">Desativada</button>
            </div>
          </div>
          <div class="pref-field">
            <span class="small muted">Correção palavra a palavra (SpeechRecognition)</span>
            <div class="rate-group" role="group" aria-label="Reconhecimento de voz">
              <button type="button" class="rate-btn" data-action="set-speech-rec" data-value="true" aria-pressed="${state.preferences.speech_recognition_enabled === true}">Ativada</button>
              <button type="button" class="rate-btn" data-action="set-speech-rec" data-value="false" aria-pressed="${state.preferences.speech_recognition_enabled === false}">Desativada</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card stack">
        <h2 class="section-title">Backup Local (.json)</h2>
        <p class="muted small">
          Seu progresso é salvo em <code>fluentloop_state_v2</code> (nunca gravações de áudio). Exporte periodicamente para transferir ou restaurar seus dados.
        </p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-action="export-backup">
            ${ICONS.download}
            <span>Exportar Backup (.json)</span>
          </button>
          <label class="btn btn-secondary" for="backup-file-input">
            ${ICONS.upload}
            <span>Importar Backup (.json)</span>
          </label>
          <input id="backup-file-input" type="file" accept=".json,application/json" class="sr-only">
        </div>
        ${
          backupFeedback
            ? `<div class="alert ${backupFeedback.type === "error" ? "alert-error" : "alert-success"}" role="status">
                ${backupFeedback.messages.map((m) => `<p>${escapeHtml(m)}</p>`).join("")}
              </div>`
            : ""
        }
      </div>
    </section>
  `;
}

function phaseDotClass(playerState) {
  if (playerState.phase === "recording") return "recording";
  if (playerState.phase === "shadow_pause") return "pause";
  if (playerState.status === "playing") return "active";
  return "";
}

export function formatPhaseLabel(playerState, totalPhrases) {
  const num = Math.min(playerState.phraseIndex + 1, totalPhrases);
  switch (playerState.phase) {
    case "dialogue":
      return `Diálogo · Fala ${num}/${totalPhrases}`;
    case "listen_1":
      return `Fala ${num}/${totalPhrases} · Ouve nativo`;
    case "recording": {
      const secs = (playerState.pauseRemainingMs / 1000).toFixed(1);
      return `Fala ${num}/${totalPhrases} · Gravando (${secs}s)`;
    }
    case "shadow_pause": {
      const secs = (playerState.pauseRemainingMs / 1000).toFixed(1);
      return `Fala ${num}/${totalPhrases} · Repita (${secs}s)`;
    }
    case "single":
      return `Ouvindo fala ${num}/${totalPhrases}`;
    case "playback_user":
      return "Ouvindo sua gravação";
    case "completed":
      return "Concluído!";
    default:
      return "Pronto para iniciar";
  }
}

export function computeCountdownPercent(playerState) {
  if (
    (playerState.phase !== "shadow_pause" && playerState.phase !== "recording") ||
    !playerState.pauseTotalMs
  ) {
    return playerState.phase === "completed" ? 100 : 0;
  }
  const ratio = playerState.pauseRemainingMs / playerState.pauseTotalMs;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

/**
 * Targeted DOM update for the player and shadowing feedback area.
 */
export function updatePlayerDom(playerState, lesson) {
  const totalPhrases = lesson.phrases.length;
  const phaseText = document.getElementById("player-phase-text");
  const phaseDot = document.getElementById("player-phase-dot");
  const fill = document.getElementById("player-countdown-fill");
  const toggleBtn = document.getElementById("player-toggle-btn");
  const dialogueBtn = document.getElementById("dialogue-toggle-btn");
  const noticeEl = document.getElementById("player-notice");
  const feedbackContainer = document.getElementById("shadowing-feedback-container");

  if (!phaseText) return;

  phaseText.textContent = formatPhaseLabel(playerState, totalPhrases);
  if (phaseDot) {
    phaseDot.className = `phase-dot ${phaseDotClass(playerState)}`;
  }
  if (fill) {
    fill.style.width = `${computeCountdownPercent(playerState)}%`;
  }

  const isPlaying = playerState.status === "playing";
  const isDialogue = isPlaying && playerState.phase === "dialogue";

  if (dialogueBtn) {
    dialogueBtn.className = `btn ${isDialogue ? "btn-danger" : "btn-primary"}`;
    dialogueBtn.innerHTML = isDialogue
      ? `${ICONS.stop}<span>Parar diálogo</span>`
      : `${ICONS.headphones}<span>Ouvir diálogo completo (${totalPhrases} falas)</span>`;
  }

  if (toggleBtn) {
    const isShadowActive = isPlaying && !isDialogue;
    toggleBtn.className = `btn ${isShadowActive ? "btn-danger" : "btn-emerald"}`;
    toggleBtn.innerHTML =
      playerState.phase === "recording"
        ? `${ICONS.stop}<span>Concluir</span>`
        : isShadowActive
        ? `${ICONS.stop}<span>Parar</span>`
        : `${ICONS.mic}<span>Shadowing</span>`;
  }

  if (noticeEl) {
    if (playerState.notice) {
      noticeEl.hidden = false;
      noticeEl.textContent = playerState.notice;
    } else {
      noticeEl.hidden = true;
    }
  }

  if (feedbackContainer) {
    const nextHtml = renderShadowingFeedbackHtml(playerState, lesson);
    if (feedbackContainer.innerHTML !== nextHtml) {
      feedbackContainer.innerHTML = nextHtml;
    }
  }

  document.querySelectorAll("[data-phrase-card]").forEach((card) => {
    const idx = Number(card.getAttribute("data-phrase-card"));
    card.classList.toggle("is-active", isPlaying && idx === playerState.phraseIndex);
  });
}
