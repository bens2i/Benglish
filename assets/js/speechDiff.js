/**
 * SpeechRecognition wrapper and word-level shadowing diff engine for FluentLoop V2.
 */

export const SPEECH_UNAVAILABLE_NOTICE =
  "Correção automática de voz indisponível neste navegador — gravação manual ativa";

const CONTRACTIONS = Object.freeze({
  "i'm": "i am",
  "you're": "you are",
  "we're": "we are",
  "they're": "they are",
  "he's": "he is",
  "she's": "she is",
  "it's": "it is",
  "that's": "that is",
  "there's": "there is",
  "what's": "what is",
  "how's": "how is",
  "who's": "who is",
  "let's": "let us",
  "don't": "do not",
  "doesn't": "does not",
  "didn't": "did not",
  "can't": "cannot",
  "won't": "will not",
  "wouldn't": "would not",
  "couldn't": "could not",
  "shouldn't": "should not",
  "isn't": "is not",
  "aren't": "are not",
  "wasn't": "was not",
  "weren't": "were not",
  "haven't": "have not",
  "hasn't": "has not",
  "hadn't": "had not",
  "i've": "i have",
  "you've": "you have",
  "we've": "we have",
  "they've": "they have",
  "i'll": "i will",
  "you'll": "you will",
  "we'll": "we will",
  "they'll": "they will",
  "he'll": "he will",
  "she'll": "she will",
  "that'll": "that will",
  "i'd": "i would",
  "you'd": "you would",
  "we'd": "we would",
  "they'd": "they would",
  "gonna": "going to",
  "wanna": "want to",
  "gotta": "got to",
  "kinda": "kind of",
  "sorta": "sort of",
  "cannot": "can not",
});

/**
 * Clean a single token keeping internal apostrophes for contractions.
 * @param {string} raw
 * @returns {string}
 */
export function cleanWord(raw) {
  return String(raw || "")
    .toLowerCase()
    .replaceAll("’", "'")
    .replaceAll("`", "'")
    .replace(/[^a-z0-9']/g, "")
    .replace(/^'+|'+$/g, "");
}

/**
 * Expand a cleaned word into its canonical normalized tokens.
 * @param {string} cleaned
 * @returns {string[]}
 */
export function expandContractionTokens(cleaned) {
  if (!cleaned) return [];
  const expanded = CONTRACTIONS[cleaned] || cleaned;
  // Also normalize "cannot" -> ["can", "not"] consistently
  const finalStr = expanded === "cannot" ? "can not" : expanded;
  return finalStr.split(/\s+/).filter(Boolean);
}

/**
 * Normalize a full phrase into canonical tokens (lowercase, punctuation stripped,
 * common contractions expanded).
 * @param {string} text
 * @returns {string[]}
 */
export function normalizeText(text) {
  const rawTokens = String(text || "")
    .replaceAll("—", " ")
    .replaceAll("-", " ")
    .split(/\s+/)
    .filter(Boolean);

  const normalized = [];
  for (const token of rawTokens) {
    const cleaned = cleanWord(token);
    if (!cleaned) continue;
    normalized.push(...expandContractionTokens(cleaned));
  }
  return normalized;
}

/**
 * Compute LCS matched indices of targetTokens inside spokenTokens.
 * @param {string[]} targetTokens
 * @param {string[]} spokenTokens
 * @returns {Set<number>}
 */
function lcsMatchedTargetIndices(targetTokens, spokenTokens) {
  const m = targetTokens.length;
  const n = spokenTokens.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (targetTokens[i] === spokenTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const matched = new Set();
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (targetTokens[i] === spokenTokens[j]) {
      matched.add(i);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return matched;
}

/**
 * Diff a target English phrase against a spoken transcript word by word.
 * @param {string} targetText
 * @param {string} spokenText
 * @returns {{
 *   words: Array<{ text: string, matched: boolean }>,
 *   hits: number,
 *   total: number,
 *   accuracy: number,
 *   percent: number,
 *   transcript: string
 * }}
 */
export function diffSpeech(targetText, spokenText) {
  const displayParts = String(targetText || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const targetMeta = [];
  const flatTargetTokens = [];

  for (const rawWord of displayParts) {
    const subParts = rawWord.replaceAll("—", " ").split(/[\s-]+/).filter(Boolean);
    const expandedForWord = [];
    for (const part of subParts) {
      const cleaned = cleanWord(part);
      if (cleaned) {
        expandedForWord.push(...expandContractionTokens(cleaned));
      }
    }
    const startIdx = flatTargetTokens.length;
    flatTargetTokens.push(...expandedForWord);
    const endIdx = flatTargetTokens.length;
    targetMeta.push({ text: rawWord, startIdx, endIdx });
  }

  const spokenTokens = normalizeText(spokenText);
  const matchedIndices = lcsMatchedTargetIndices(flatTargetTokens, spokenTokens);

  let hits = 0;
  let total = 0;
  const words = targetMeta.map((item) => {
    if (item.endIdx === item.startIdx) {
      // Pure punctuation token (rare), treat as matched without counting in denominator
      return { text: item.text, matched: true };
    }
    total += 1;
    let allMatched = true;
    for (let k = item.startIdx; k < item.endIdx; k += 1) {
      if (!matchedIndices.has(k)) {
        allMatched = false;
        break;
      }
    }
    if (allMatched) hits += 1;
    return { text: item.text, matched: allMatched };
  });

  const accuracy = total > 0 ? hits / total : 0;
  return {
    words,
    hits,
    total,
    accuracy,
    percent: Math.round(accuracy * 100),
    transcript: String(spokenText || "").trim(),
  };
}

export function getSpeechRecognitionCtor() {
  return globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported() {
  return typeof getSpeechRecognitionCtor() === "function";
}

/**
 * Safe wrapper over browser SpeechRecognition API.
 */
export class SpeechRecognizer {
  constructor() {
    this._recognition = null;
    this._transcript = "";
  }

  start({ lang = "en-US", onUpdate = () => {}, onError = () => {} } = {}) {
    this.stop();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      return false;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      this._transcript = "";

      rec.onresult = (event) => {
        let full = "";
        for (let i = 0; i < event.results.length; i += 1) {
          full += `${event.results[i][0].transcript} `;
        }
        this._transcript = full.trim();
        onUpdate(this._transcript);
      };

      rec.onerror = (event) => {
        onError(event?.error || "speech-error");
      };

      rec.start();
      this._recognition = rec;
      return true;
    } catch (err) {
      onError(err?.message || "speech-start-failed");
      return false;
    }
  }

  stop() {
    if (this._recognition) {
      try {
        this._recognition.onresult = null;
        this._recognition.onerror = null;
        this._recognition.stop();
      } catch {
        // Ignore stop errors
      }
      this._recognition = null;
    }
    return this._transcript;
  }

  getTranscript() {
    return this._transcript;
  }
}
