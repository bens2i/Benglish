/**
 * UI rendering functions for FluentLoop (Hoje, Trilha, Aula, Importar, Progresso).
 */

import {
  ALLOWED_CATEGORIES,
  ALLOWED_LEVELS,
  buildGeminiMissionPrompt,
} from "./geminiBridge.js";
import { PLAYBACK_RATES } from "./audio.js";
import { calculateNextReview, getDueLessons, getTodayIso, isDueForReview } from "./srs.js";

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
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

  return `
    <article class="card lesson-card">
      <div class="stack" style="gap: 8px;">
        <div class="badge-row">
          <span class="badge badge-level">${escapeHtml(lesson.level)}</span>
          ${isGemini ? '<span class="badge badge-gemini">Reforço Gemini</span>' : `<span class="badge">${escapeHtml(lesson.category)}</span>`}
          <span class="badge">${escapeHtml(lesson.accent)}</span>
          ${formatReviewBadge(prog, todayIso)}
        </div>
        <h3 class="lesson-card-title">${escapeHtml(lesson.title)}</h3>
        <p class="muted small">${escapeHtml(lesson.scenario)}</p>
      </div>
      <div class="btn-row" style="justify-content: space-between;">
        <span class="muted small">${lesson.phrases.length} frases · ~${lesson.estimated_minutes} min</span>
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
          <span class="badge badge-due">🔥 ${state.streak.current} dia(s) seguido(s)</span>
          <span class="badge">Recorde: ${state.streak.best}d</span>
          <span class="badge">${completedTotal} sessões concluídas</span>
        </div>
        <h1 class="page-title">${dueLessons.length > 0 ? "Sua fila de prática hoje" : "Tudo revisado por hoje!"}</h1>
        <p class="muted">
          ${
            dueLessons.length > 0
              ? `Você tem <strong>${dueLessons.length}</strong> aula(s) prontas para shadowing e revisão espaçada.`
              : "Excelente consistência. Você pode explorar outra aula na trilha ou importar um reforço do Gemini."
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
            Colar reforço do Gemini
          </button>
        </div>
      </div>

      <div class="stack">
        <h2 class="section-title">Fila de Revisão (${dueLessons.length})</h2>
        ${
          dueLessons.length > 0
            ? `<div class="cards-grid">
                ${dueLessons.map((lesson) => renderLessonCard(lesson, state.progress, todayIso)).join("")}
              </div>`
            : `<div class="card stack">
                <p class="muted">Nenhuma aula pendente no SRS para hoje. Que tal fazer uma nova missão de roleplay no Gemini?</p>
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
  const filtered = lessons.filter((lesson) => {
    const levelMatch = filters.level === "ALL" || lesson.level === filters.level;
    const categoryMatch = filters.category === "ALL" || lesson.category === filters.category;
    return levelMatch && categoryMatch;
  });

  return `
    <section class="stack-lg" aria-label="Trilha de aulas">
      <div class="stack" style="gap: 6px;">
        <h1 class="page-title">Trilha de Aulas</h1>
        <p class="muted">Do A1 ao C2 com foco em chunks naturais e connected speech.</p>
      </div>

      <div class="card stack" style="gap: 14px;">
        <div class="stack" style="gap: 8px;">
          <span class="small muted">Filtrar por nível CEFR</span>
          <div class="filter-scroll" role="group" aria-label="Filtro de nível">
            <button type="button" class="chip" data-action="filter-level" data-value="ALL" aria-pressed="${filters.level === "ALL"}">Todos</button>
            ${ALLOWED_LEVELS.map(
              (lvl) =>
                `<button type="button" class="chip" data-action="filter-level" data-value="${lvl}" aria-pressed="${filters.level === lvl}">${lvl}</button>`
            ).join("")}
          </div>
        </div>

        <div class="stack" style="gap: 8px;">
          <span class="small muted">Filtrar por categoria</span>
          <div class="filter-scroll" role="group" aria-label="Filtro de categoria">
            <button type="button" class="chip" data-action="filter-category" data-value="ALL" aria-pressed="${filters.category === "ALL"}">Todas</button>
            ${ALLOWED_CATEGORIES.map(
              (cat) =>
                `<button type="button" class="chip" data-action="filter-category" data-value="${escapeHtml(cat)}" aria-pressed="${filters.category === cat}">${escapeHtml(cat)}</button>`
            ).join("")}
          </div>
        </div>
      </div>

      ${
        filtered.length > 0
          ? `<div class="cards-grid">
              ${filtered.map((lesson) => renderLessonCard(lesson, state.progress, todayIso)).join("")}
            </div>`
          : `<div class="card">
              <p class="muted">Nenhuma aula encontrada com os filtros atuais.</p>
            </div>`
      }
    </section>
  `;
}

export function renderLessonView({ lesson, state, playerState, quizAnswers, showPromptPreview }) {
  const todayIso = getTodayIso();
  const currentProgress = state.progress[lesson.id];
  const playbackRate = state.preferences.playback_rate;
  const pauseMult = state.preferences.auto_pause_multiplier;
  const isPlaying = playerState.status === "playing";
  const activeIdx = playerState.phraseIndex;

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
            ← Voltar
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
      </div>

      <!-- Pimsleur Shadowing Player -->
      <div class="card player-card stack" id="pimsleur-player">
        <div class="player-header">
          <div>
            <h2 class="section-title">Player Pimsleur (Shadowing)</h2>
            <p class="muted small">Ouve → Pausa para repetir em voz alta → Ouve em 1.0x</p>
          </div>
          <div class="phase-indicator" id="player-phase-indicator">
            <span class="phase-dot ${playerState.phase === "shadow_pause" ? "pause" : isPlaying ? "active" : ""}" id="player-phase-dot"></span>
            <span id="player-phase-text">${formatPhaseLabel(playerState, lesson.phrases.length)}</span>
          </div>
        </div>

        <div class="countdown-track" aria-hidden="true">
          <div class="countdown-fill" id="player-countdown-fill" style="width: ${computeCountdownPercent(playerState)}%;"></div>
        </div>

        <div id="player-notice" class="notice-banner" ${playerState.notice ? "" : "hidden"}>
          ${escapeHtml(playerState.notice)}
        </div>

        <div class="player-controls">
          <button type="button" class="btn btn-secondary" data-action="player-prev" aria-label="Frase anterior">
            ⏮ Anterior
          </button>
          <button type="button" class="btn ${isPlaying ? "btn-danger" : "btn-emerald"}" data-action="player-toggle" id="player-toggle-btn">
            ${isPlaying ? "⏹ Parar" : "▶ Shadowing"}
          </button>
          <button type="button" class="btn btn-secondary" data-action="player-next" aria-label="Próxima frase">
            Próxima ⏭
          </button>
        </div>

        <div class="player-settings">
          <div class="rate-group" role="group" aria-label="Velocidade do áudio">
            <span class="small muted">Velocidade:</span>
            ${PLAYBACK_RATES.map(
              (rate) =>
                `<button type="button" class="rate-btn" data-action="set-rate" data-value="${rate}" aria-pressed="${playbackRate === rate}">${rate}x</button>`
            ).join("")}
          </div>
          <label class="rate-group">
            <span class="small muted">Pausa:</span>
            <select class="select-field" data-action="set-pause-mult" aria-label="Multiplicador de pausa">
              ${[0.8, 1.0, 1.25, 1.5]
                .map(
                  (m) =>
                    `<option value="${m}" ${pauseMult === m ? "selected" : ""}>${m}x</option>`
                )
                .join("")}
            </select>
          </label>
        </div>
      </div>

      <!-- Phrases & Connected Speech -->
      <div class="stack">
        <h2 class="section-title">Chunks &amp; Connected Speech (${lesson.phrases.length})</h2>
        ${lesson.phrases
          .map((phrase, idx) => {
            const isActive = isPlaying && activeIdx === idx;
            return `
              <article class="card phrase-card ${isActive ? "is-active" : ""}" data-phrase-card="${idx}">
                <div class="phrase-top">
                  <div class="stack" style="gap: 4px; flex: 1;">
                    <p class="phrase-en">${idx + 1}. ${escapeHtml(phrase.en)}</p>
                    <p class="phrase-pt">${escapeHtml(phrase.pt)}</p>
                  </div>
                  <button type="button" class="btn btn-secondary" data-action="play-phrase" data-phrase-index="${idx}" aria-label="Ouvir frase ${idx + 1}">
                    🔊 Ouvir
                  </button>
                </div>
                <div class="phrase-meta">
                  <span class="chunk-pill">Chunk: ${escapeHtml(phrase.chunk)}</span>
                  <span class="muted"><strong>Connected speech:</strong> ${escapeHtml(phrase.connected_speech)}</span>
                  <span class="muted small">Pausa base de shadowing: ${phrase.pause_seconds}s</span>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>

      <!-- Interactive Quiz -->
      <div class="stack">
        <h2 class="section-title">Quiz Rápido (${lesson.quiz.length})</h2>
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
                        <strong>${selected === item.correct_index ? "✓ Correto!" : "✕ Quase lá."}</strong>
                        ${escapeHtml(item.explanation)}
                      </div>`
                    : ""
                }
              </article>
            `;
          })
          .join("")}
      </div>

      <!-- Gemini Mission Bridge -->
      <div class="card card-elevated stack">
        <div class="badge-row">
          <span class="badge badge-gemini">✦ Ciclo Híbrido</span>
          <span class="badge">Até 6 trocas</span>
        </div>
        <h2 class="section-title">Missão no Gemini</h2>
        <p class="muted">
          Copie o prompt de roleplay fechado abaixo, cole no app do Gemini no celular e converse usando os chunks desta aula. No final, traga o JSON de reforço de volta para o FluentLoop.
        </p>
        <div class="btn-row">
          <button type="button" class="btn btn-emerald" data-action="copy-gemini-prompt">
            📋 Copiar Missão no Gemini
          </button>
          <button type="button" class="btn btn-secondary" data-action="toggle-prompt-preview">
            ${showPromptPreview ? "Ocultar prompt" : "Ver prompt"}
          </button>
          <button type="button" class="btn btn-secondary" data-tab="import">
            Importar JSON de retorno →
          </button>
        </div>
        ${showPromptPreview ? `<pre class="prompt-preview">${escapeHtml(promptText)}</pre>` : ""}
      </div>

      <!-- SRS Rating -->
      <div class="card stack">
        <h2 class="section-title">Concluir &amp; Agendar Revisão (SRS)</h2>
        <p class="muted small">Como você se sentiu produzindo essas expressões em voz alta?</p>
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
        <h1 class="page-title">Importar Reforço do Gemini</h1>
        <p class="muted">
          Cole abaixo a resposta completa do Gemini (mesmo com saudações ou cercas <code>\`\`\`json</code>). O FluentLoop extrai, valida o schema e adiciona imediatamente à sua fila SRS.
        </p>
      </div>

      <div class="card stack">
        <label for="gemini-json-input" class="small muted">Resposta do Gemini</label>
        <textarea
          id="gemini-json-input"
          class="textarea-field"
          placeholder='Cole aqui a resposta do Gemini contendo o bloco { "id": "...", "phrases": [...], "quiz": [...] }...'
        >${escapeHtml(importDraft)}</textarea>

        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-action="import-gemini-json">
            Validar e Importar Aula
          </button>
          <button type="button" class="btn btn-secondary" data-action="fill-sample-gemini">
            Preencher Exemplo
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
        <h2 class="section-title">Seus Reforços Importados (${customLessons.length})</h2>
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
                        <span class="badge badge-gemini">Reforço Gemini</span>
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
                <p class="muted">Nenhum reforço importado ainda. Conclua uma Missão no Gemini em qualquer aula e cole o retorno aqui.</p>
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
        <p class="muted">Acompanhe sua consistência, ajuste o player e proteja seus dados com backup local.</p>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <span class="stat-value">🔥 ${state.streak.current}d</span>
          <span class="stat-label">Sequência atual</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">🏆 ${state.streak.best}d</span>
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
          <div class="rate-group">
            <span class="small muted">Tema:</span>
            <button type="button" class="rate-btn" data-action="set-theme" data-value="dark" aria-pressed="${state.preferences.theme === "dark"}">Escuro</button>
            <button type="button" class="rate-btn" data-action="set-theme" data-value="light" aria-pressed="${state.preferences.theme === "light"}">Claro</button>
          </div>
          <div class="rate-group">
            <span class="small muted">Velocidade padrão:</span>
            ${PLAYBACK_RATES.map(
              (rate) =>
                `<button type="button" class="rate-btn" data-action="set-rate" data-value="${rate}" aria-pressed="${state.preferences.playback_rate === rate}">${rate}x</button>`
            ).join("")}
          </div>
        </div>
      </div>

      <div class="card stack">
        <h2 class="section-title">Backup Local (.json)</h2>
        <p class="muted small">
          Todos os seus dados ficam salvos apenas no navegador (<code>localStorage</code>). Exporte periodicamente para transferir ou restaurar seu progresso.
        </p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-action="export-backup">
            ⬇ Exportar Backup (.json)
          </button>
          <label class="btn btn-secondary" for="backup-file-input">
            ⬆ Importar Backup (.json)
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

export function formatPhaseLabel(playerState, totalPhrases) {
  const num = Math.min(playerState.phraseIndex + 1, totalPhrases);
  switch (playerState.phase) {
    case "listen_1":
      return `Frase ${num}/${totalPhrases} · Ouve 1ª vez`;
    case "shadow_pause": {
      const secs = (playerState.pauseRemainingMs / 1000).toFixed(1);
      return `Frase ${num}/${totalPhrases} · Repita agora (${secs}s)`;
    }
    case "listen_2":
      return `Frase ${num}/${totalPhrases} · Ouve em 1.0x`;
    case "single":
      return `Ouvindo frase ${num}/${totalPhrases}`;
    case "completed":
      return "Shadowing concluído!";
    default:
      return "Pronto para iniciar";
  }
}

export function computeCountdownPercent(playerState) {
  if (playerState.phase !== "shadow_pause" || !playerState.pauseTotalMs) {
    return playerState.phase === "completed" ? 100 : 0;
  }
  const ratio = playerState.pauseRemainingMs / playerState.pauseTotalMs;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

/**
 * Targeted DOM update for the Pimsleur player to avoid re-rendering the full page every 50ms.
 */
export function updatePlayerDom(playerState, totalPhrases) {
  const phaseText = document.getElementById("player-phase-text");
  const phaseDot = document.getElementById("player-phase-dot");
  const fill = document.getElementById("player-countdown-fill");
  const toggleBtn = document.getElementById("player-toggle-btn");
  const noticeEl = document.getElementById("player-notice");

  if (!phaseText) return;

  phaseText.textContent = formatPhaseLabel(playerState, totalPhrases);
  if (phaseDot) {
    phaseDot.className = `phase-dot ${
      playerState.phase === "shadow_pause"
        ? "pause"
        : playerState.status === "playing"
        ? "active"
        : ""
    }`;
  }
  if (fill) {
    fill.style.width = `${computeCountdownPercent(playerState)}%`;
  }
  if (toggleBtn) {
    const isPlaying = playerState.status === "playing";
    toggleBtn.className = `btn ${isPlaying ? "btn-danger" : "btn-emerald"}`;
    toggleBtn.textContent = isPlaying ? "⏹ Parar" : "▶ Shadowing";
  }
  if (noticeEl) {
    if (playerState.notice) {
      noticeEl.hidden = false;
      noticeEl.textContent = playerState.notice;
    } else {
      noticeEl.hidden = true;
    }
  }

  document.querySelectorAll("[data-phrase-card]").forEach((card) => {
    const idx = Number(card.getAttribute("data-phrase-card"));
    card.classList.toggle("is-active", playerState.status === "playing" && idx === playerState.phraseIndex);
  });
}
