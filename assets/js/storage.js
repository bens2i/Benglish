/**
 * LocalStorage persistence, schema validation, and JSON backup import/export.
 */

import { validateLessonObject } from "./geminiBridge.js";

export const STORAGE_KEY = "fluentloop_state_v1";
export const SCHEMA_VERSION = 1;
export const ALLOWED_THEMES = Object.freeze(["dark", "light"]);
export const ALLOWED_PLAYBACK_RATES = Object.freeze([0.85, 1.0, 1.15]);

/**
 * Create a clean default application state following Schema 4.2.
 */
export function createDefaultState() {
  return {
    schema_version: SCHEMA_VERSION,
    preferences: {
      theme: "dark",
      playback_rate: 1.0,
      auto_pause_multiplier: 1.0,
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
 * Validate a candidate backup/state object before persisting.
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

/**
 * Load application state safely from storage.
 * @param {Storage} [storage]
 */
export function loadState(storage = globalThis.localStorage) {
  const fallback = createDefaultState();
  if (!storage) return fallback;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const check = validateBackupState(parsed);
    if (!check.valid) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Persist application state to storage.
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
 * Validate and import a JSON backup string. Aborts without modifying current storage on failure.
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

  const check = validateBackupState(parsed);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }

  saveState(parsed, storage);
  return { ok: true, state: parsed };
}
