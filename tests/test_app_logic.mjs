import test from "node:test";
import assert from "node:assert/strict";

import {
  addDaysIso,
  calculateNextReview,
  getDueLessons,
  isDueForReview,
  updateStreak,
} from "../assets/js/srs.js";
import {
  buildGeminiMissionPrompt,
  extractLessonJson,
  parseAndValidateGeminiLesson,
  validateLessonObject,
} from "../assets/js/geminiBridge.js";
import {
  LEGACY_STORAGE_KEY_V1,
  STORAGE_KEY,
  createDefaultState,
  exportStateJson,
  importStateJson,
  loadState,
  saveState,
  validateBackupState,
} from "../assets/js/storage.js";
import {
  READING_MODE_NOTICE,
  buildAudioPath,
  computePauseMs,
} from "../assets/js/audio.js";
import {
  SPEECH_UNAVAILABLE_NOTICE,
  diffSpeech,
  normalizeText,
} from "../assets/js/speechDiff.js";

function sampleGeminiLesson(overrides = {}) {
  return {
    id: "gemini-b1-coffee-reinforce",
    title: "Reforço: Quebrando o gelo no café",
    level: "B1",
    category: "Reforço Gemini",
    topics: ["Present Perfect", "Phrasal Verbs"],
    grammar_note: "Reforça o uso de Present Perfect e phrasal verbs corrigidos no Live.",
    accent: "en-US",
    estimated_minutes: 5,
    source: "gemini",
    created_at: "2026-12-15",
    scenario: "Revisão das frases corrigidas durante o roleplay no Gemini Live.",
    phrases: [
      {
        id: "p1",
        speaker: "Tutor",
        en: "I'm about to head out, want anything?",
        pt: "Estou prestes a sair, quer alguma coisa?",
        chunk: "be about to + verb",
        connected_speech: "about to -> /əˈbaʊtə/",
        pause_seconds: 4,
      },
      {
        id: "p2",
        speaker: "You",
        en: "My week has been pretty hectic so far.",
        pt: "Minha semana tem sido bem corrida até agora.",
        chunk: "pretty hectic so far",
        connected_speech: "has been -> /həzbɪn/",
        pause_seconds: 4,
      },
      {
        id: "p3",
        speaker: "Tutor",
        en: "Let's catch up once things settle down.",
        pt: "Vamos colocar o papo em dia quando as coisas acalmarem.",
        chunk: "catch up / settle down",
        connected_speech: "catch up -> /kætʃʌp/",
        pause_seconds: 4,
      },
    ],
    quiz: [
      {
        prompt_pt: "Qual frase está mais natural para dizer que vai sair já?",
        options: [
          "I'm about to head out.",
          "I'm near to head out.",
          "I'm almost head out.",
        ],
        correct_index: 0,
        explanation: "'Be about to' indica ação iminente.",
      },
    ],
    ...overrides,
  };
}

// --- SRS Engine Tests ---

test("SRS: 'good' progression follows 1 -> 3 -> round(interval * ease)", () => {
  const r1 = calculateNextReview(null, "good", "2026-12-15");
  assert.equal(r1.repetitions, 1);
  assert.equal(r1.interval_days, 1);
  assert.equal(r1.next_review, "2026-12-16");

  const r2 = calculateNextReview(r1, "good", "2026-12-16");
  assert.equal(r2.repetitions, 2);
  assert.equal(r2.interval_days, 3);
  assert.equal(r2.next_review, "2026-12-19");

  const r3 = calculateNextReview(r2, "good", "2026-12-19");
  assert.equal(r3.repetitions, 3);
  assert.equal(r3.interval_days, 8);
});

test("SRS: 'again', 'hard', 'easy' and streak updates remain deterministic", () => {
  const prev = {
    repetitions: 2,
    interval_days: 5,
    ease_factor: 1.4,
    next_review: "2026-12-15",
    last_rating: "good",
    completed_count: 2,
  };
  const again = calculateNextReview(prev, "again", "2026-12-15");
  assert.equal(again.repetitions, 0);
  assert.equal(again.interval_days, 0);
  assert.equal(again.ease_factor, 1.3);

  const hard = calculateNextReview({ ...prev, ease_factor: 2.5 }, "hard", "2026-12-15");
  assert.equal(hard.interval_days, 6);
  assert.equal(hard.ease_factor, 2.35);

  const easy = calculateNextReview({ ...prev, ease_factor: 2.5 }, "easy", "2026-12-15");
  assert.equal(easy.interval_days, 16);
  assert.equal(easy.ease_factor, 2.65);

  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(isDueForReview(null, "2026-12-15"), true);
  assert.equal(getDueLessons([{ id: "b", source: "base" }, { id: "g", source: "gemini" }], {}, "2026-12-15")[0].id, "g");

  const s1 = updateStreak({ current: 0, best: 0, last_study_date: null }, "2026-12-15");
  const s2 = updateStreak(s1, "2026-12-16");
  assert.equal(s2.current, 2);
  assert.equal(s2.best, 2);
});

// --- SpeechDiff Tests ---

test("SpeechDiff: normalizes punctuation and expands common contractions", () => {
  assert.deepEqual(normalizeText("I'm gonna go, don't worry!"), [
    "i",
    "am",
    "going",
    "to",
    "go",
    "do",
    "not",
    "worry",
  ]);
});

test("SpeechDiff: matches contractions equivalently and highlights missed words", () => {
  const exactViaExpansion = diffSpeech(
    "I'm about to grab a quick coffee, don't wait!",
    "I am about to grab a quick coffee do not wait"
  );
  assert.equal(exactViaExpansion.accuracy, 1);
  assert.equal(exactViaExpansion.percent, 100);
  assert.ok(exactViaExpansion.words.every((w) => w.matched));

  const partial = diffSpeech(
    "Hey Sam, have you had a chance to look at the timeline yet?",
    "Hey Sam have you a chance to look at the timeline"
  );
  assert.equal(partial.total, 13);
  assert.equal(partial.hits, 11);
  assert.equal(partial.percent, 85);
  assert.equal(partial.words.find((w) => w.text === "had").matched, false);
  assert.equal(partial.words.find((w) => w.text === "yet?").matched, false);
  assert.equal(
    SPEECH_UNAVAILABLE_NOTICE,
    "Correção automática de voz indisponível neste navegador — gravação manual ativa"
  );
});

// --- Gemini Bridge V2 Tests ---

test("GeminiBridge V2: builds Gemini Live prompt with waiting confirmation and shortcut J", () => {
  const lesson = sampleGeminiLesson({ id: "b1-project-delay-sync", source: "base", category: "Trabalho" });
  const prompt = buildGeminiMissionPrompt(lesson);

  assert.match(prompt, /Pronto! Pode ativar o Gemini Live para começarmos\./);
  assert.match(prompt, /Present Perfect, Phrasal Verbs/);
  assert.match(prompt, /letra "J"/);
  assert.match(prompt, /"source": "gemini"/);
  assert.match(prompt, /"category": "Reforço Gemini"/);
});

test("GeminiBridge V2: extractLessonJson fills safe defaults for created_at and speaker", () => {
  const rawObj = sampleGeminiLesson();
  delete rawObj.created_at;
  delete rawObj.phrases[0].speaker;
  delete rawObj.phrases[1].speaker;

  const messy = `Aqui está seu JSON:\n\`\`\`json\n${JSON.stringify(rawObj)}\n\`\`\`\nBom estudo!`;
  const extracted = extractLessonJson(messy);
  assert.match(extracted.created_at, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(extracted.phrases[0].speaker, "Tutor");
  assert.equal(extracted.phrases[1].speaker, "You");

  const res = parseAndValidateGeminiLesson(messy, []);
  assert.equal(res.ok, true);
});

test("GeminiBridge V2: validates topics, grammar_note and source-specific phrase bounds", () => {
  const brokenBase = sampleGeminiLesson({
    source: "base",
    topics: ["OnlyOne"],
    grammar_note: "",
  });
  const check = validateLessonObject(brokenBase);
  assert.equal(check.valid, false);
  const msg = check.errors.join("\n");
  assert.match(msg, /'topics'/);
  assert.match(msg, /'grammar_note'/);
  assert.match(msg, /entre 8 e 12/);
  assert.match(msg, /ao menos 2 pergunta/);
});

// --- Storage V2 & Migration Tests ---

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test("Storage V2: automatically migrates fluentloop_state_v1 to fluentloop_state_v2 without data loss", () => {
  const mem = createMemoryStorage();
  const legacyV1 = {
    schema_version: 1,
    preferences: { theme: "light", playback_rate: 1.15, auto_pause_multiplier: 1.25 },
    custom_lessons: [
      {
        id: "gemini-legacy-1",
        title: "Legacy Lesson",
        level: "B1",
        category: "Reforço Gemini",
        accent: "en-US",
        estimated_minutes: 5,
        source: "gemini",
        created_at: "2026-12-15",
        scenario: "Legacy scenario",
        phrases: [
          { id: "p1", en: "One", pt: "Um", chunk: "one", connected_speech: "n/a", pause_seconds: 3 },
          { id: "p2", en: "Two", pt: "Dois", chunk: "two", connected_speech: "n/a", pause_seconds: 3 },
          { id: "p3", en: "Three", pt: "Três", chunk: "three", connected_speech: "n/a", pause_seconds: 3 },
        ],
        quiz: [{ prompt_pt: "Q?", options: ["A", "B"], correct_index: 0, explanation: "Exp" }],
      },
    ],
    progress: {
      "b1-coffee-smalltalk": {
        repetitions: 2,
        interval_days: 3,
        ease_factor: 2.5,
        next_review: "2026-12-18",
        last_rating: "good",
        completed_count: 2,
      },
    },
    streak: { current: 4, best: 7, last_study_date: "2026-12-15" },
  };

  mem.setItem(LEGACY_STORAGE_KEY_V1, JSON.stringify(legacyV1));

  const loaded = loadState(mem);
  assert.equal(loaded.schema_version, 2);
  assert.equal(loaded.preferences.theme, "light");
  assert.equal(loaded.preferences.playback_rate, 1.15);
  assert.equal(loaded.preferences.recording_enabled, true);
  assert.equal(loaded.preferences.speech_recognition_enabled, true);
  assert.equal(loaded.streak.current, 4);
  assert.equal(loaded.progress["b1-coffee-smalltalk"].completed_count, 2);
  assert.equal(loaded.custom_lessons.length, 1);
  assert.ok(loaded.custom_lessons[0].topics.length >= 2);
  assert.ok(loaded.custom_lessons[0].phrases[0].speaker);
  assert.ok(mem.getItem(STORAGE_KEY));
});

test("Storage V2: rejects invalid backup without overwriting current state", () => {
  const mem = createMemoryStorage();
  const state = createDefaultState();
  assert.equal(state.preferences.display_mode, "focus");
  state.streak.current = 5;
  saveState(state, mem);

  const bad = importStateJson(JSON.stringify({ schema_version: 99 }), mem);
  assert.equal(bad.ok, false);
  assert.equal(loadState(mem).streak.current, 5);

  const badDisplay = validateBackupState({
    ...createDefaultState(),
    preferences: { ...createDefaultState().preferences, display_mode: "invalid" },
  });
  assert.equal(badDisplay.valid, false);

  // Backward compatibility: V2 state saved without display_mode defaults safely to "focus"
  const oldV2 = createDefaultState();
  delete oldV2.preferences.display_mode;
  mem.setItem(STORAGE_KEY, JSON.stringify(oldV2));
  assert.equal(loadState(mem).preferences.display_mode, "focus");

  const ok = importStateJson(exportStateJson(createDefaultState()), mem);
  assert.equal(ok.ok, true);
  assert.equal(loadState(mem).streak.current, 0);
  assert.equal(validateBackupState(ok.state).valid, true);
});

// --- Audio Helpers Tests ---

test("Audio: buildAudioPath and computePauseMs follow spec", () => {
  assert.equal(
    buildAudioPath({ id: "b1-project-delay-sync" }, { id: "p1" }),
    "./data/audio/b1-project-delay-sync/p1.mp3"
  );
  assert.equal(computePauseMs(5, 1.0), 5000);
  assert.equal(READING_MODE_NOTICE, "Áudio indisponível neste navegador — modo leitura ativo");
});
