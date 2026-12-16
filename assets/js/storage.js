/**
 * LocalStorage persistence, V1 -> V2 schema migration, and JSON backup import/export.
 */

import { applySafeLessonDefaults, validateLessonObject } from "./geminiBridge.js";

export const STORAGE_KEY = "fluentloop_state_v2";
export const LEGACY_STORAGE_KEY_V1 = "fluentloop_state_v1";
export const SCHEMA_VERSION = 2;
export const ALLOWED_THEMES = Object.freeze(["dark", "light"]);
export const ALLOWED_PLAYBACK_RATES = Object.freeze([0.85, 1.0, 1.15]);
export const ALLOWED_DISPLAY_MODES = Object.freeze(["full", "focus", "listening"]);

/**
 * Create a clean default application state following Schema 4.2 (V2).
 */
export function createDefaultState() {
  return {
    schema_version: SCHEMA_VERSION,
    preferences: {
      theme: "dark",
      playback_rate: 1.0,
      auto_pause_multiplier: 1.0,
      recording_enabled: true,
      speech_recognition_enabled: true,
      display_mode: "focus",
    },
    custom_lessons: [],
    progress: {},
    streak: {
      current: 0,
      best: 0,
      last_study_date: null,
    },
  };
}

/**
 * Upgrade a V1 custom lesson object to satisfy V2 fields without losing user data.
 * @param {object} lesson
 * @returns {object}
 */
function upgradeLegacyCustomLesson(lesson) {
  if (!lesson || typeof lesson !== "object" || Array.isArray(lesson)) return lesson;
  const upgraded = applySafeLessonDefaults(lesson);
  if (!Array.isArray(upgraded.topics) || upgraded.topics.length < 2) {
    upgraded.topics = ["Reforço Gemini", upgraded.level || "Speaking"];
  }
  if (typeof upgraded.grammar_note !== "string" || !upgraded.grammar_note.trim()) {
    upgraded.grammar_note = "Reforço personalizado importado da versão anterior do FluentLoop.";
  }
  return upgraded;
}

/**
 * Migrate a V1 state object to V2 safely without losing preferences, custom_lessons, progress or streak.
 * @param {object} v1State
 * @returns {object}
 */
export function migrateV1ToV2(v1State) {
  const defaults = createDefaultState();
  const prefs = v1State?.preferences || {};
  return {
    schema_version: SCHEMA_VERSION,
    preferences: {
      theme: ALLOWED_THEMES.includes(prefs.theme) ? prefs.theme : defaults.preferences.theme,
      playback_rate: ALLOWED_PLAYBACK_RATES.includes(prefs.playback_rate)
        ? prefs.playback_rate
        : defaults.preferences.playback_rate,
      auto_pause_multiplier:
        typeof prefs.auto_pause_multiplier === "number" &&
        Number.isFinite(prefs.auto_pause_multiplier) &&
        prefs.auto_pause_multiplier >= 0.5 &&
        prefs.auto_pause_multiplier <= 2.5
          ? prefs.auto_pause_multiplier
          : defaults.preferences.auto_pause_multiplier,
      recording_enabled:
        typeof prefs.recording_enabled === "boolean" ? prefs.recording_enabled : true,
      speech_recognition_enabled:
        typeof prefs.speech_recognition_enabled === "boolean"
          ? prefs.speech_recognition_enabled
          : true,
      display_mode: ALLOWED_DISPLAY_MODES.includes(prefs.display_mode)
        ? prefs.display_mode
        : "focus",
    },
    custom_lessons: Array.isArray(v1State?.custom_lessons)
      ? v1State.custom_lessons.map(upgradeLegacyCustomLesson)
      : [],
    progress:
      v1State?.progress && typeof v1State.progress === "object" && !Array.isArray(v1State.progress)
        ? { ...v1State.progress }
        : {},
    streak:
      v1State?.streak && typeof v1State.streak === "object" && !Array.isArray(v1State.streak)
        ? {
            current: Number.isInteger(v1State.streak.current) ? v1State.streak.current : 0,
            best: Number.isInteger(v1State.streak.best) ? v1State.streak.best : 0,
            last_study_date: v1State.streak.last_study_date ?? null,
          }
        : defaults.streak,
  };
}

/**
 * Validate a candidate V2 backup/state object before persisting.
 * @param {unknown} candidate
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateBackupState(candidate) {
  const errors = [];

  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { valid: false, errors: ["O backup deve ser um objeto JSON válido."] };
  }

  if (candidate.schema_version !== SCHEMA_VERSION) {
    errors.push(`schema_version inválido (esperado ${SCHEMA_VERSION}).`);
  }

  const requiredKeys = ["preferences", "custom_lessons", "progress", "streak"];
  for (const key of requiredKeys) {
    if (!(key in candidate)) {
      errors.push(`Chave obrigatória ausente: '${key}'.`);
    }
  }

  if (
    !candidate.preferences ||
    typeof candidate.preferences !== "object" ||
    Array.isArray(candidate.preferences)
  ) {
    errors.push("'preferences' deve ser um objeto.");
  } else {
    if (!ALLOWED_THEMES.includes(candidate.preferences.theme)) {
      errors.push(`preferences.theme inválido. Permitidos: ${ALLOWED_THEMES.join(", ")}.`);
    }
    if (!ALLOWED_PLAYBACK_RATES.includes(candidate.preferences.playback_rate)) {
      errors.push(
        `preferences.playback_rate inválido. Permitidos: ${ALLOWED_PLAYBACK_RATES.join(", ")}.`
      );
    }
    if (
      typeof candidate.preferences.auto_pause_multiplier !== "number" ||
      !Number.isFinite(candidate.preferences.auto_pause_multiplier) ||
      candidate.preferences.auto_pause_multiplier < 0.5 ||
      candidate.preferences.auto_pause_multiplier > 2.5
    ) {
      errors.push("preferences.auto_pause_multiplier deve ser um número entre 0.5 e 2.5.");
    }
    if (typeof candidate.preferences.recording_enabled !== "boolean") {
      errors.push("preferences.recording_enabled deve ser booleano.");
    }
    if (typeof candidate.preferences.speech_recognition_enabled !== "boolean") {
      errors.push("preferences.speech_recognition_enabled deve ser booleano.");
    }
    if (
      "display_mode" in candidate.preferences &&
      !ALLOWED_DISPLAY_MODES.includes(candidate.preferences.display_mode)
    ) {
      errors.push(
        `preferences.display_mode inválido. Permitidos: ${ALLOWED_DISPLAY_MODES.join(", ")}.`
      );
    }
  }

  if (!Array.isArray(candidate.custom_lessons)) {
    errors.push("'custom_lessons' deve ser uma lista.");
  } else {
    candidate.custom_lessons.forEach((lesson, idx) => {
      const check = validateLessonObject(lesson);
      if (!check.valid) {
        errors.push(`custom_lessons[${idx}]: ${check.errors.join("; ")}`);
      }
    });
  }

  if (
    !candidate.progress ||
    typeof candidate.progress !== "object" ||
    Array.isArray(candidate.progress)
  ) {
    errors.push("'progress' deve ser um objeto.");
  }

  if (
    !candidate.streak ||
    typeof candidate.streak !== "object" ||
    Array.isArray(candidate.streak)
  ) {
    errors.push("'streak' deve ser um objeto.");
  } else {
    if (!Number.isInteger(candidate.streak.current) || candidate.streak.current < 0) {
      errors.push("streak.current deve ser inteiro >= 0.");
    }
    if (!Number.isInteger(candidate.streak.best) || candidate.streak.best < 0) {
      errors.push("streak.best deve ser inteiro >= 0.");
    }
  }

  return { valid: errors.length === 0, errors };
}

function normalizeV2Preferences(state) {
  if (!ALLOWED_DISPLAY_MODES.includes(state.preferences.display_mode)) {
    state.preferences.display_mode = "focus";
  }
  return state;
}

/**
 * Load application state safely from storage, automatically migrating fluentloop_state_v1 -> v2.
 * @param {Storage} [storage]
 */
export function loadState(storage = globalThis.localStorage) {
  const fallback = createDefaultState();
  if (!storage) return fallback;

  try {
    const rawV2 = storage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const check = validateBackupState(parsed);
      if (check.valid) return normalizeV2Preferences(parsed);
    }

    const rawV1 = storage.getItem(LEGACY_STORAGE_KEY_V1);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1);
      if (parsedV1 && typeof parsedV1 === "object" && parsedV1.schema_version === 1) {
        const migrated = migrateV1ToV2(parsedV1);
        const check = validateBackupState(migrated);
        if (check.valid) {
          saveState(migrated, storage);
          return migrated;
        }
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Persist application state to storage (never storing audio Blobs).
 * @param {object} state
 * @param {Storage} [storage]
 */
export function saveState(state, storage = globalThis.localStorage) {
  if (!storage) return;
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/**
 * Export state as formatted UTF-8 JSON string.
 * @param {object} state
 * @returns {string}
 */
export function exportStateJson(state) {
  return JSON.stringify(state, null, 2);
}

/**
 * Validate and import a JSON backup string (supports V2 and automatic migration from V1).
 * Aborts without modifying current storage on failure.
 * @param {string} rawJson
 * @param {Storage} [storage]
 * @returns {{ ok: true, state: object } | { ok: false, errors: string[] }}
 */
export function importStateJson(rawJson, storage = globalThis.localStorage) {
  if (typeof rawJson !== "string" || !rawJson.trim()) {
    return { ok: false, errors: ["Arquivo de backup vazio."] };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return { ok: false, errors: [`JSON de backup inválido: ${err.message}`] };
  }

  const candidate =
    parsed && typeof parsed === "object" && parsed.schema_version === 1
      ? migrateV1ToV2(parsed)
      : parsed;

  const check = validateBackupState(candidate);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  normalizeV2Preferences(candidate);
  saveState(candidate, storage);
  return { ok: true, state: candidate };
}
