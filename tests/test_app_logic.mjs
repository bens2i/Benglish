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

function sampleLesson(overrides = {}) {
  return {
    id: "gemini-b1-coffee-reinforce",
    title: "Reforço: Quebrando o gelo no café",
    level: "B1",
    category: "Reforço Gemini",
    accent: "en-US",
    estimated_minutes: 5,
    source: "gemini",
    created_at: "2026-12-15",
    scenario: "Revisão das frases corrigidas durante o roleplay na cafeteria.",
    phrases: [
      {
        id: "p1",
        en: "I'm about to head out, want anything?",
        pt: "Estou prestes a sair, quer alguma coisa?",
        chunk: "be about to + verb",
        connected_speech: "about to -> /əˈbaʊtə/",
        pause_seconds: 4,
      },
      {
        id: "p2",
        en: "My week has been pretty hectic so far.",
        pt: "Minha semana tem sido bem corrida até agora.",
        chunk: "pretty hectic so far",
        connected_speech: "has been -> /həzbɪn/",
        pause_seconds: 4,
      },
      {
        id: "p3",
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
  assert.equal(r1.ease_factor, 2.5);
  assert.equal(r1.next_review, "2026-12-16");
  assert.equal(r1.completed_count, 1);

  const r2 = calculateNextReview(r1, "good", "2026-12-16");
  assert.equal(r2.repetitions, 2);
  assert.equal(r2.interval_days, 3);
  assert.equal(r2.next_review, "2026-12-19");
  assert.equal(r2.completed_count, 2);

  const r3 = calculateNextReview(r2, "good", "2026-12-19");
  assert.equal(r3.repetitions, 3);
  assert.equal(r3.interval_days, 8); // round(3 * 2.5) = 8
  assert.equal(r3.next_review, "2026-12-27");
});

test("SRS: 'again' resets repetitions and interval to 0 and clamps ease >= 1.3", () => {
  const prev = {
    repetitions: 4,
    interval_days: 10,
    ease_factor: 1.4,
    next_review: "2026-12-15",
    last_rating: "good",
    completed_count: 4,
  };
  const next = calculateNextReview(prev, "again", "2026-12-15");
  assert.equal(next.repetitions, 0);
  assert.equal(next.interval_days, 0);
  assert.equal(next.ease_factor, 1.3);
  assert.equal(next.next_review, "2026-12-15");
  assert.equal(next.completed_count, 5);
});

test("SRS: 'hard' and 'easy' follow deterministic formulas", () => {
  const prev = {
    repetitions: 2,
    interval_days: 5,
    ease_factor: 2.5,
    next_review: "2026-12-15",
    last_rating: "good",
    completed_count: 2,
  };

  const hard = calculateNextReview(prev, "hard", "2026-12-15");
  assert.equal(hard.interval_days, 6); // max(1, round(5 * 1.2))
  assert.equal(hard.ease_factor, 2.35);
  assert.equal(hard.next_review, "2026-12-21");

  const easy = calculateNextReview(prev, "easy", "2026-12-15");
  assert.equal(easy.interval_days, 16); // max(4, round(5 * 2.5 * 1.3)) = round(16.25) = 16
  assert.equal(easy.ease_factor, 2.65);
  assert.equal(easy.repetitions, 3);
  assert.equal(easy.next_review, "2026-12-31");

  const easyFirst = calculateNextReview(null, "easy", "2026-12-15");
  assert.equal(easyFirst.interval_days, 4); // max(4, 0)
});

test("SRS: rejects invalid rating", () => {
  assert.throws(() => calculateNextReview(null, "perfect", "2026-12-15"), /Invalid SRS rating/);
});

test("SRS: due filtering and streak updates work deterministically", () => {
  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(isDueForReview(null, "2026-12-15"), true);
  assert.equal(isDueForReview({ next_review: "2026-12-15" }, "2026-12-15"), true);
  assert.equal(isDueForReview({ next_review: "2026-12-16" }, "2026-12-15"), false);

  const lessons = [
    { id: "base-1", source: "base" },
    { id: "gem-1", source: "gemini" },
    { id: "future-1", source: "base" },
  ];
  const progress = {
    "future-1": { next_review: "2026-12-20" },
  };
  const due = getDueLessons(lessons, progress, "2026-12-15");
  assert.deepEqual(
    due.map((l) => l.id),
    ["gem-1", "base-1"]
  );

  const s1 = updateStreak({ current: 0, best: 0, last_study_date: null }, "2026-12-15");
  assert.deepEqual(s1, { current: 1, best: 1, last_study_date: "2026-12-15" });

  const sSameDay = updateStreak(s1, "2026-12-15");
  assert.deepEqual(sSameDay, { current: 1, best: 1, last_study_date: "2026-12-15" });

  const sNextDay = updateStreak(s1, "2026-12-16");
  assert.deepEqual(sNextDay, { current: 2, best: 2, last_study_date: "2026-12-16" });

  const sGap = updateStreak(sNextDay, "2026-12-19");
  assert.deepEqual(sGap, { current: 1, best: 2, last_study_date: "2026-12-19" });
});

// --- Gemini Bridge Tests ---

test("GeminiBridge: builds mission prompt with CEFR, scenario, numbered phrases and JSON rules", () => {
  const lesson = sampleLesson({ id: "b1-coffee-smalltalk", source: "base", category: "Social" });
  const prompt = buildGeminiMissionPrompt(lesson);

  assert.match(prompt, /B1/);
  assert.match(prompt, /en-US/);
  assert.match(prompt, /1\. "I'm about to head out, want anything\?"/);
  assert.match(prompt, /6 trocas/);
  assert.match(prompt, /"source": "gemini"/);
  assert.match(prompt, /"category": "Reforço Gemini"/);
});

test("GeminiBridge: extractLessonJson strips markdown fences and surrounding conversational text", () => {
  const validObj = sampleLesson();
  const messyResponse = [
    "Ótimo trabalho no roleplay! Você mandou super bem.",
    "Aqui está o seu bloco de reforço:",
    "```json",
    JSON.stringify(validObj, null, 2),
    "```",
    "Bons estudos no FluentLoop!",
  ].join("\n");

  const extracted = extractLessonJson(messyResponse);
  assert.equal(extracted.id, validObj.id);
  assert.equal(extracted.phrases.length, 3);
});

test("GeminiBridge: validateLessonObject catches invalid fields with clear messages", () => {
  const broken = sampleLesson({
    id: "Bad_Slug!",
    level: "Z9",
    category: "Outro",
    accent: "fr-FR",
    source: "unknown",
    phrases: [sampleLesson().phrases[0]], // fewer than 3
    quiz: [
      {
        prompt_pt: "Teste?",
        options: ["A", "B"],
        correct_index: 5,
        explanation: "Explicação",
      },
    ],
  });

  const result = validateLessonObject(broken);
  assert.equal(result.valid, false);
  const allErrors = result.errors.join("\n");
  assert.match(allErrors, /'id'/);
  assert.match(allErrors, /'level'/);
  assert.match(allErrors, /'category'/);
  assert.match(allErrors, /'accent'/);
  assert.match(allErrors, /'source'/);
  assert.match(allErrors, /entre 3 e 8/);
  assert.match(allErrors, /correct_index/);
});

test("GeminiBridge: parseAndValidateGeminiLesson rejects duplicate IDs and accepts valid input", () => {
  const raw = `Segue o JSON:\n${JSON.stringify(sampleLesson())}`;
  const okRes = parseAndValidateGeminiLesson(raw, ["a1-ordering-coffee"]);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.lesson.id, "gemini-b1-coffee-reinforce");

  const dupRes = parseAndValidateGeminiLesson(raw, ["gemini-b1-coffee-reinforce"]);
  assert.equal(dupRes.ok, false);
  assert.match(dupRes.errors[0], /Já existe uma aula/);
});

// --- Storage & Backup Tests ---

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

test("Storage: load/save roundtrip and export/import backup validation", () => {
  const mem = createMemoryStorage();
  const initial = loadState(mem);
  assert.equal(initial.schema_version, 1);
  assert.equal(initial.preferences.theme, "dark");

  initial.streak = { current: 3, best: 5, last_study_date: "2026-12-15" };
  initial.custom_lessons.push(sampleLesson());
  saveState(initial, mem);

  const reloaded = loadState(mem);
  assert.equal(reloaded.streak.current, 3);
  assert.equal(reloaded.custom_lessons.length, 1);

  // Invalid backup must NOT overwrite existing storage
  const badRes = importStateJson(JSON.stringify({ schema_version: 2 }), mem);
  assert.equal(badRes.ok, false);
  assert.equal(loadState(mem).streak.current, 3);

  // Valid backup overwrites cleanly
  const exported = exportStateJson(createDefaultState());
  const okRes = importStateJson(exported, mem);
  assert.equal(okRes.ok, true);
  assert.equal(loadState(mem).streak.current, 0);
  assert.ok(mem.getItem(STORAGE_KEY));
});

test("Storage: validateBackupState rejects missing required keys", () => {
  const res = validateBackupState({ schema_version: 1, preferences: {} });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes("custom_lessons")));
});

// --- Audio Helpers Tests ---

test("Audio: buildAudioPath and computePauseMs follow spec", () => {
  assert.equal(
    buildAudioPath({ id: "b1-coffee-smalltalk" }, { id: "p1" }),
    "./data/audio/b1-coffee-smalltalk/p1.mp3"
  );
  assert.equal(computePauseMs(4, 1.0), 4000);
  assert.equal(computePauseMs(4, 1.25), 5000);
  assert.equal(READING_MODE_NOTICE, "Áudio indisponível neste navegador — modo leitura ativo");
});

