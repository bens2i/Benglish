/**
 * Deterministic Spaced Repetition System (SRS) engine for FluentLoop.
 */

export const SRS_RATINGS = Object.freeze(["again", "hard", "good", "easy"]);

const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;

function roundEase(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Format a Date object into local ISO date string YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
export function getTodayIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Add days to an ISO date string (YYYY-MM-DD) safely using UTC arithmetic.
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addDaysIso(isoDate, days) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + days));
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Calculate the next SRS progress state for a lesson.
 * @param {object | null | undefined} currentProgress
 * @param {"again" | "hard" | "good" | "easy"} rating
 * @param {string} [todayIso]
 */
export function calculateNextReview(currentProgress, rating, todayIso = getTodayIso()) {
  if (!SRS_RATINGS.includes(rating)) {
    throw new Error(`Invalid SRS rating '${rating}'. Allowed: ${SRS_RATINGS.join(", ")}`);
  }

  let repetitions = Number.isInteger(currentProgress?.repetitions) ? currentProgress.repetitions : 0;
  let intervalDays = Number.isFinite(currentProgress?.interval_days) ? currentProgress.interval_days : 0;
  let easeFactor = Number.isFinite(currentProgress?.ease_factor)
    ? currentProgress.ease_factor
    : DEFAULT_EASE_FACTOR;
  const completedCount = Number.isInteger(currentProgress?.completed_count)
    ? currentProgress.completed_count
    : 0;

  switch (rating) {
    case "again":
      repetitions = 0;
      intervalDays = 0;
      easeFactor = Math.max(MIN_EASE_FACTOR, roundEase(easeFactor - 0.2));
      break;
    case "hard":
      intervalDays = Math.max(1, Math.round(intervalDays * 1.2));
      easeFactor = Math.max(MIN_EASE_FACTOR, roundEase(easeFactor - 0.15));
      break;
    case "good":
      if (repetitions === 0) {
        intervalDays = 1;
      } else if (repetitions === 1) {
        intervalDays = 3;
      } else {
        intervalDays = Math.round(intervalDays * easeFactor);
      }
      repetitions += 1;
      break;
    case "easy":
      intervalDays = Math.max(4, Math.round(intervalDays * easeFactor * 1.3));
      easeFactor = roundEase(easeFactor + 0.15);
      repetitions += 1;
      break;
  }

  return {
    repetitions,
    interval_days: intervalDays,
    ease_factor: easeFactor,
    next_review: addDaysIso(todayIso, intervalDays),
    last_rating: rating,
    completed_count: completedCount + 1,
  };
}

/**
 * Check if a lesson is due for review on todayIso.
 * @param {object | null | undefined} progressEntry
 * @param {string} [todayIso]
 * @returns {boolean}
 */
export function isDueForReview(progressEntry, todayIso = getTodayIso()) {
  if (!progressEntry || !progressEntry.next_review) {
    return true;
  }
  return progressEntry.next_review <= todayIso;
}

/**
 * Filter and sort lessons due for study today.
 * Priority: Gemini reinforcements due -> overdue/due studied lessons -> new lessons.
 * @param {Array<object>} lessons
 * @param {Record<string, object>} progressMap
 * @param {string} [todayIso]
 * @returns {Array<object>}
 */
export function getDueLessons(lessons, progressMap = {}, todayIso = getTodayIso()) {
  return lessons
    .filter((lesson) => isDueForReview(progressMap[lesson.id], todayIso))
    .sort((a, b) => {
      const aGemini = a.source === "gemini" ? 0 : 1;
      const bGemini = b.source === "gemini" ? 0 : 1;
      if (aGemini !== bGemini) return aGemini - bGemini;

      const pA = progressMap[a.id];
      const pB = progressMap[b.id];
      if (pA && !pB) return -1;
      if (!pA && pB) return 1;
      if (pA && pB && pA.next_review !== pB.next_review) {
        return pA.next_review.localeCompare(pB.next_review);
      }
      return 0;
    });
}

/**
 * Update daily study streak given the previous streak state and today's ISO date.
 * @param {{ current: number, best: number, last_study_date: string | null }} streak
 * @param {string} [todayIso]
 */
export function updateStreak(streak, todayIso = getTodayIso()) {
  const current = Number.isInteger(streak?.current) ? streak.current : 0;
  const best = Number.isInteger(streak?.best) ? streak.best : 0;
  const lastDate = streak?.last_study_date || null;

  if (lastDate === todayIso) {
    return {
      current: Math.max(1, current),
      best: Math.max(best, Math.max(1, current)),
      last_study_date: todayIso,
    };
  }

  const yesterdayIso = addDaysIso(todayIso, -1);
  const nextCurrent = lastDate === yesterdayIso ? current + 1 : 1;
  return {
    current: nextCurrent,
    best: Math.max(best, nextCurrent),
    last_study_date: todayIso,
  };
}
