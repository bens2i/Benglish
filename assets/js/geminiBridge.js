/**
 * Gemini Bridge V2: builds "Missão no Gemini Live" prompts (with shortcut J)
 * and parses/validates returned JSON lessons with safe defaults.
 */

export const ALLOWED_LEVELS = Object.freeze(["A1", "A2", "B1", "B2", "C1", "C2"]);
export const ALLOWED_CATEGORIES = Object.freeze([
  "Dia a Dia",
  "Trabalho",
  "Viagem",
  "Social",
  "Reforço Gemini",
]);
export const ALLOWED_ACCENTS = Object.freeze(["en-US", "en-GB"]);
export const ALLOWED_SOURCES = Object.freeze(["base", "gemini"]);

export const SLUG_REGEX = /^[a-z0-9-]+$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function todayIsoUtc() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Build the "Missão no Gemini Live" prompt with single-letter shortcut J.
 * @param {object} lesson
 * @returns {string}
 */
export function buildGeminiMissionPrompt(lesson) {
  if (!lesson || !Array.isArray(lesson.phrases) || lesson.phrases.length === 0) {
    throw new Error("Aula inválida para gerar Missão no Gemini Live.");
  }

  const targetExpressions = lesson.phrases
    .map((phrase, index) => `${index + 1}. "${phrase.en}" (chunk: ${phrase.chunk})`)
    .join("\n");

  const topicsList = Array.isArray(lesson.topics) && lesson.topics.length > 0
    ? lesson.topics.join(", ")
    : "Conversação Prática";

  const todayIso = todayIsoUtc();

  return [
    "INSTRUÇÃO INICIAL OBRIGATÓRIA (LEIA ANTES DE RESPONDER):",
    'Responda AGORA apenas com a frase exata: "Pronto! Pode ativar o Gemini Live para começarmos."',
    "NÃO inicie o diálogo em texto e NÃO escreva nada além dessa frase. Aguarde eu ativar o modo voz (Gemini Live).",
    "",
    "--- CONTEXTO DO ROLEPLAY POR VOZ (GEMINI LIVE) ---",
    `Nível CEFR: ${lesson.level} | Sotaque alvo: ${lesson.accent}`,
    `Temas gramaticais e funcionais (topics): ${topicsList}`,
    lesson.grammar_note ? `Foco gramatical: ${lesson.grammar_note}` : "",
    `Cenário: ${lesson.scenario}`,
    "",
    "Expressões-alvo da aula que quero praticar falando:",
    targetExpressions,
    "",
    "Regras durante o Gemini Live:",
    "- Conduza um roleplay natural em inglês por voz adequado ao nível CEFR acima, focando nos topics e incentivando o uso das expressões-alvo.",
    "- Sempre que eu cometer um erro de gramática, escolha de palavra ou naturalidade, faça uma correção curta e natural (1 frase rápida) e continue o diálogo sem palestras longas.",
    "",
    "--- ATALHO DE ENCERRAMENTO: LETRA J ---",
    'Quando eu encerrar o Gemini Live e enviar no chat APENAS a letra "J" (ou "j"), responda EXCLUSIVAMENTE com um único bloco JSON válido (sem texto extra antes ou depois) de reforço personalizado baseado nos meus erros reais da conversa, seguindo exatamente este Schema 4.1:',
    "```json",
    "{",
    `  "id": "gemini-${lesson.level.toLowerCase()}-reforco-${todayIso.replaceAll("-", "")}",`,
    `  "title": "Reforço: ${lesson.title}",`,
    `  "level": "${lesson.level}",`,
    '  "category": "Reforço Gemini",',
    `  "topics": ${JSON.stringify(Array.isArray(lesson.topics) && lesson.topics.length >= 2 ? lesson.topics.slice(0, 3) : ["Speaking Practice", "Error Correction"])},`,
    '  "grammar_note": "Resumo curto em português dos padrões gramaticais corrigidos nesta sessão Live.",',
    `  "accent": "${lesson.accent}",`,
    '  "estimated_minutes": 5,',
    '  "source": "gemini",',
    `  "created_at": "${todayIso}",`,
    `  "scenario": "Reforço personalizado com base nos erros reais da sessão Gemini Live: ${lesson.title}.",`,
    '  "phrases": [',
    "    {",
    '      "id": "p1",',
    '      "speaker": "Tutor",',
    '      "en": "Frase corrigida e natural em inglês",',
    '      "pt": "Tradução natural em português",',
    '      "chunk": "expressão-chave trabalhada",',
    '      "connected_speech": "dica curta de pronúncia e ligação de sons",',
    '      "pause_seconds": 4',
    "    }",
    "  ],",
    '  "quiz": [',
    "    {",
    '      "prompt_pt": "Pergunta objetiva em português baseada em um erro real da conversa",',
    '      "options": ["Opção A", "Opção B", "Opção C"],',
    '      "correct_index": 0,',
    '      "explanation": "Explicação curta do porquê a resposta está correta."',
    "    }",
    "  ]",
    "}",
    "```",
    'Requisitos estritos ao receber "J": inclua de 3 a 6 frases em `phrases` corrigindo os meus erros reais, 2 a 4 tags em `topics` refletindo os erros, `grammar_note` em português, exatamente 2 perguntas em `quiz`, `source`: "gemini", `category`: "Reforço Gemini" e `id` em slug minúsculo (`^[a-z0-9-]+$`).',
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/**
 * Fill safe defaults when Gemini omits optional-in-practice metadata such as created_at or speaker.
 * @param {object} obj
 * @returns {object}
 */
export function applySafeLessonDefaults(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const copy = { ...obj };

  if (!isNonEmptyString(copy.created_at)) {
    copy.created_at = todayIsoUtc();
  }
  if (typeof copy.estimated_minutes !== "number") {
    copy.estimated_minutes = 5;
  }
  if (Array.isArray(copy.phrases)) {
    copy.phrases = copy.phrases.map((phrase, idx) => {
      if (!phrase || typeof phrase !== "object" || Array.isArray(phrase)) return phrase;
      return {
        ...phrase,
        speaker: isNonEmptyString(phrase.speaker)
          ? phrase.speaker
          : idx % 2 === 0
          ? "Tutor"
          : "You",
      };
    });
  }
  return copy;
}

/**
 * Extract and parse a JSON object from raw text that may contain Markdown fences
 * and conversational prose before/after the JSON payload, applying safe defaults.
 * @param {string} rawText
 * @returns {object}
 */
export function extractLessonJson(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new Error("Cole a resposta do Gemini contendo o bloco JSON antes de importar.");
  }

  const stripped = rawText
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");

  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("Nenhum objeto JSON encontrado no texto colado (esperado '{ ... }').");
  }

  const candidate = stripped.slice(firstBrace, lastBrace + 1);

  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("O JSON colado deve representar um único objeto de aula.");
    }
    return applySafeLessonDefaults(parsed);
  } catch (err) {
    throw new Error(`JSON malformado: ${err.message}`);
  }
}

/**
 * Validate a lesson object against the FluentLoop V2 Schema 4.1 and closed lists.
 * @param {unknown} lesson
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLessonObject(lesson) {
  const errors = [];

  if (!lesson || typeof lesson !== "object" || Array.isArray(lesson)) {
    return { valid: false, errors: ["A aula deve ser um objeto JSON válido."] };
  }

  if (!isNonEmptyString(lesson.id)) {
    errors.push("Campo 'id' é obrigatório e deve ser texto não vazio.");
  } else if (!SLUG_REGEX.test(lesson.id)) {
    errors.push(`Campo 'id' ('${lesson.id}') deve seguir o padrão slug ^[a-z0-9-]+$.`);
  }

  if (!isNonEmptyString(lesson.title)) {
    errors.push("Campo 'title' é obrigatório.");
  }

  if (!isNonEmptyString(lesson.scenario)) {
    errors.push("Campo 'scenario' é obrigatório.");
  }

  if (!isNonEmptyString(lesson.grammar_note)) {
    errors.push("Campo 'grammar_note' é obrigatório.");
  }

  if (!ALLOWED_LEVELS.includes(lesson.level)) {
    errors.push(`Campo 'level' inválido. Permitidos: ${ALLOWED_LEVELS.join(", ")}.`);
  }

  if (!ALLOWED_CATEGORIES.includes(lesson.category)) {
    errors.push(`Campo 'category' inválido. Permitidos: ${ALLOWED_CATEGORIES.join(", ")}.`);
  }

  if (!ALLOWED_ACCENTS.includes(lesson.accent)) {
    errors.push(`Campo 'accent' inválido. Permitidos: ${ALLOWED_ACCENTS.join(", ")}.`);
  }

  if (!ALLOWED_SOURCES.includes(lesson.source)) {
    errors.push(`Campo 'source' inválido. Permitidos: ${ALLOWED_SOURCES.join(", ")}.`);
  }

  if (
    !Array.isArray(lesson.topics) ||
    lesson.topics.length < 2 ||
    lesson.topics.length > 4 ||
    !lesson.topics.every(isNonEmptyString)
  ) {
    errors.push("Campo 'topics' é obrigatório e deve ter entre 2 e 4 tags em texto não vazio.");
  }

  if (
    typeof lesson.estimated_minutes !== "number" ||
    !Number.isInteger(lesson.estimated_minutes) ||
    lesson.estimated_minutes < 1
  ) {
    errors.push("Campo 'estimated_minutes' deve ser um número inteiro positivo.");
  }

  if (!isValidIsoDate(lesson.created_at)) {
    errors.push("Campo 'created_at' deve estar no formato ISO YYYY-MM-DD válido.");
  }

  const isBase = lesson.source === "base";
  const minPhrases = isBase ? 8 : 3;
  const maxPhrases = isBase ? 12 : 8;

  if (!Array.isArray(lesson.phrases)) {
    errors.push(`Campo 'phrases' é obrigatório e deve ser uma lista (${minPhrases} a ${maxPhrases} itens).`);
  } else {
    if (lesson.phrases.length < minPhrases || lesson.phrases.length > maxPhrases) {
      errors.push(
        `Campo 'phrases' deve ter entre ${minPhrases} e ${maxPhrases} itens para source='${lesson.source}' (encontrado: ${lesson.phrases.length}).`
      );
    }
    const seenPhraseIds = new Set();
    lesson.phrases.forEach((phrase, idx) => {
      const pPrefix = `phrases[${idx}]`;
      if (!phrase || typeof phrase !== "object" || Array.isArray(phrase)) {
        errors.push(`${pPrefix} deve ser um objeto.`);
        return;
      }
      if (!isNonEmptyString(phrase.id)) {
        errors.push(`${pPrefix}.id é obrigatório.`);
      } else if (!SLUG_REGEX.test(phrase.id)) {
        errors.push(`${pPrefix}.id ('${phrase.id}') deve seguir o padrão slug ^[a-z0-9-]+$.`);
      } else if (seenPhraseIds.has(phrase.id)) {
        errors.push(`${pPrefix}.id ('${phrase.id}') está duplicado nesta aula.`);
      } else {
        seenPhraseIds.add(phrase.id);
      }

      for (const field of ["speaker", "en", "pt", "chunk", "connected_speech"]) {
        if (!isNonEmptyString(phrase[field])) {
          errors.push(`${pPrefix}.${field} é obrigatório.`);
        }
      }

      if (
        typeof phrase.pause_seconds !== "number" ||
        !Number.isFinite(phrase.pause_seconds) ||
        phrase.pause_seconds <= 0
      ) {
        errors.push(`${pPrefix}.pause_seconds deve ser um número positivo.`);
      }
    });
  }

  const minQuiz = isBase ? 2 : 1;
  if (!Array.isArray(lesson.quiz) || lesson.quiz.length < minQuiz) {
    errors.push(`Campo 'quiz' é obrigatório e deve conter ao menos ${minQuiz} pergunta(s).`);
  } else {
    lesson.quiz.forEach((item, idx) => {
      const qPrefix = `quiz[${idx}]`;
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        errors.push(`${qPrefix} deve ser um objeto.`);
        return;
      }
      if (!isNonEmptyString(item.prompt_pt)) {
        errors.push(`${qPrefix}.prompt_pt é obrigatório.`);
      }
      if (!isNonEmptyString(item.explanation)) {
        errors.push(`${qPrefix}.explanation é obrigatório.`);
      }
      if (
        !Array.isArray(item.options) ||
        item.options.length < 2 ||
        !item.options.every(isNonEmptyString)
      ) {
        errors.push(`${qPrefix}.options deve ter ao menos 2 opções em texto não vazio.`);
      } else if (
        typeof item.correct_index !== "number" ||
        !Number.isInteger(item.correct_index) ||
        item.correct_index < 0 ||
        item.correct_index >= item.options.length
      ) {
        errors.push(
          `${qPrefix}.correct_index deve ser um inteiro entre 0 e ${item.options.length - 1}.`
        );
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Full pipeline: extract JSON from Gemini output, apply safe defaults, validate schema,
 * and check ID uniqueness.
 * @param {string} rawText
 * @param {string[]} [existingIds]
 * @returns {{ ok: true, lesson: object } | { ok: false, errors: string[] }}
 */
export function parseAndValidateGeminiLesson(rawText, existingIds = []) {
  let parsed;
  try {
    parsed = extractLessonJson(rawText);
  } catch (err) {
    return { ok: false, errors: [err.message] };
  }

  const { valid, errors } = validateLessonObject(parsed);
  if (!valid) {
    return { ok: false, errors };
  }

  if (existingIds.includes(parsed.id)) {
    return {
      ok: false,
      errors: [`Já existe uma aula com o id '${parsed.id}'. Altere o campo 'id' para um slug único.`],
    };
  }

  return { ok: true, lesson: parsed };
}
