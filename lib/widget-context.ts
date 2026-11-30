/**
 * Бюджет контекста виджета: окно истории и выборка знаний.
 *
 * Зачем отдельный модуль. Промпт консьержа раньше нёс **всю** базу знаний и всю
 * историю диалога: у клиента с большой базой это десятки тысяч токенов на каждую
 * реплику, а история росла без предела (до 12 реплик по 1000 символов). Здесь
 * два ограничителя, которые можно проверить без сети:
 *
 *   1. История — только последние `HISTORY_WINDOW` реплик, каждая не длиннее
 *      `HISTORY_TEXT_LIMIT` символов (телефон/имя обычно в начале реплики).
 *   2. База знаний — базовый RAG по ключевым словам: выбираем релевантные
 *      фрагменты, а не весь документ. Это не эмбеддинги: дешёвый детерминированный
 *      отбор, который не требует индекса и работает в одном процессе.
 *   3. Память диалога — при истории длиннее `MEMORY_SUMMARY_THRESHOLD` старые
 *      реплики сжимаются в абзац, а дословно идут только последние две.
 *
 * `estimatePromptTokens` — консервативная оценка (3 символа на токен): русский
 * текст токенизируется хуже английского, и оптимистичные «4 символа = токен»
 * давали бы ложную уверенность в лимите 5000. Фактические `prompt_tokens`
 * пишутся в `admin_actions` (`llm_request`) и сверяются с этой оценкой.
 */

/** Сколько последних реплик истории видит модель. */
export const HISTORY_WINDOW = 10;

/** Потолок одной реплики в контексте: дальше модель всё равно не прочитает. */
export const HISTORY_TEXT_LIMIT = 300;

/** Потолок выбранной базы знаний (RU/EN и прочие негрузинские языки). */
export const MAX_KNOWLEDGE_CHARS = 2500;

/** Потолок грузинской базы: она нужна только для грузинского вопроса. */
export const MAX_KNOWLEDGE_KA_CHARS = 2000;

/** Сколько символов вопроса участвует в отборе фрагментов (и попадает в промпт). */
export const MAX_QUESTION_CHARS = 800;

export interface SelectedKnowledge {
  /** Текст для `<<<KNOWLEDGE_RU>>>`/`<<<KNOWLEDGE_KA>>>`. */
  text: string;
  /** Сколько символов вошло (для лога бюджета). */
  chars: number;
  /** Всего фрагментов в базе. */
  totalChunks: number;
  /** Сколько фрагментов вошло. */
  usedChunks: number;
}

/** Обрезать историю до окна и до потолка текста каждой реплики. */
export function windowHistory<T extends { text: string }>(items: readonly T[]): T[] {
  return items.slice(-HISTORY_WINDOW).map((item) => ({
    ...item,
    text: item.text.slice(0, HISTORY_TEXT_LIMIT),
  }));
}

/* ----------------------------- Память диалога ------------------------------ */

/**
 * Порог истории: длиннее — старые реплики сжимаются в один абзац памяти.
 *
 * Почему 8, а не «всегда»: до 8 реплик дешевле передать дословно, чем платить
 * отдельным вызовом модели за сводку. Сжатие включается только там, где окно
 * истории гарантированно больше двух последних реплик.
 */
export const MEMORY_SUMMARY_THRESHOLD = 8;

/** Последние реплики, которые всегда уходят в модель дословно. */
export const MEMORY_RECENT_MESSAGES = 2;

/** Потолок абзаца памяти: короткая сводка, а не второй диалог. */
export const MEMORY_SUMMARY_MAX_CHARS = 600;

/** Порог можно поднять/опустить без деплоя: `WIDGET_MEMORY_THRESHOLD`. */
export function memoryThreshold(): number {
  const raw = Number(process.env.WIDGET_MEMORY_THRESHOLD);
  return Number.isFinite(raw) && raw > MEMORY_RECENT_MESSAGES
    ? Math.trunc(raw)
    : MEMORY_SUMMARY_THRESHOLD;
}

export interface HistoryMemoryPlan<T> {
  /** Старые реплики — их нужно сжать в память. */
  older: T[];
  /** Последние реплики — уходят в модель как есть. */
  recent: T[];
}

/**
 * Разделить историю на «сжать» и «оставить дословно».
 *
 * Пустой `older` — истории мало, сжатие не нужно и модель вызывать не надо.
 */
export function planHistoryMemory<T>(
  items: readonly T[],
  threshold: number = MEMORY_SUMMARY_THRESHOLD,
): HistoryMemoryPlan<T> {
  if (items.length <= threshold) return { older: [], recent: [...items] };
  const recent = items.slice(-MEMORY_RECENT_MESSAGES);
  return { older: items.slice(0, items.length - recent.length), recent };
}

/** Транскрипт старых реплик для суммаризатора: роль + текст, без разметки. */
export function memoryTranscript(items: readonly { role: string; text: string }[]): string {
  return items
    .map((item) => `${item.role === 'user' ? 'Клиент' : 'Консьерж'}: ${item.text}`)
    .join('\n');
}

/**
 * Сводка должна быть одним абзацем: модель иногда добавляет заголовок, список
 * или пустую строку, а в промпт должен уйти компактный факт-блок.
 */
export function clampMemorySummary(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MEMORY_SUMMARY_MAX_CHARS).trim();
}

/** Ограничить вопрос: модель не должна получать километровый ввод. */
export function clampQuestion(text: string): string {
  return text.slice(0, MAX_QUESTION_CHARS);
}

/**
 * Разбить документ на фрагменты.
 *
 * Сначала по пустым строкам (обычная структура базы знаний: заголовок + абзац),
 * затем длинные фрагменты режем по строкам и, если строка сама гигантская, по
 * символам. Без этого «одна строка на 80 КБ» осталась бы одним куском и отбор
 * не имел бы смысла.
 */
export function splitKnowledgeChunks(text: string, maxChunk = 1200): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs: string[] = [];
  for (const block of normalized.split(/\n\s*\n/)) {
    const trimmed = block.trim();
    if (trimmed) paragraphs.push(trimmed);
  }

  const chunks: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph.length <= maxChunk) {
      chunks.push(paragraph);
      continue;
    }

    let current = '';
    for (const line of paragraph.split('\n')) {
      if (line.length > maxChunk) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        for (let offset = 0; offset < line.length; offset += maxChunk) {
          chunks.push(line.slice(offset, offset + maxChunk));
        }
        continue;
      }
      if (current.length + line.length + 1 > maxChunk) {
        chunks.push(current);
        current = line;
      } else {
        current = current ? `${current}\n${line}` : line;
      }
    }
    if (current) chunks.push(current);
  }

  return chunks;
}

/** Слова запроса: нижний регистр, буквы/цифры, минимум 3 символа. */
function queryTokens(
  question: string,
  history: readonly { text: string; role?: string }[],
): string[] {
  const raw = [
    question,
    ...history
      .filter((item) => item.role === 'user')
      .slice(-4)
      .map((item) => item.text),
  ].join(' ');

  // Явные диапазоны вместо \p{L}: проект собирается под ES5, и флаг `u` с
  // Unicode-свойствами недоступен. Латиница + кириллица + грузинский покрывают
  // реальные языки виджета.
  const tokens =
    raw.toLowerCase().match(/[a-z0-9\u00c0-\u024f\u0400-\u04ff\u10a0-\u10ff]{3,}/g) ?? [];
  return Array.from(new Set(tokens)).slice(0, 80);
}

function scoreChunk(chunk: string, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const lower = chunk.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    // Грубый стем: «лазерная» и «лазерной» — одно слово для отбора. Полноценная
    // морфология здесь не нужна: задача — не дать нужному разделу проиграть
    // случайному абзацу, а не построить поисковый индекс.
    const stem = token.length >= 5 ? token.slice(0, 5) : token;
    if (lower.includes(stem)) score += token.length >= 5 ? 2 : 1;
  }
  return score;
}

/**
 * Базовый RAG: всегда первый фрагмент (о компании) + самые релевантные куски до
 * `maxChars`. Если совпадений нет, отдаём начало документа — модель не должна
 * остаться совсем без знаний. Фрагменты возвращаются в исходном порядке, чтобы
 * прайс и правила не перемешивались.
 */
export function selectRelevantKnowledge(
  text: string,
  question: string,
  history: readonly { text: string; role?: string }[] = [],
  maxChars: number = MAX_KNOWLEDGE_CHARS,
): SelectedKnowledge {
  const source = text.trim();
  if (!source) return { text: '', chars: 0, totalChunks: 0, usedChunks: 0 };

  if (source.length <= maxChars) {
    return { text: source, chars: source.length, totalChunks: 1, usedChunks: 1 };
  }

  const chunks = splitKnowledgeChunks(source);
  if (chunks.length <= 1) {
    return {
      text: source.slice(0, maxChars),
      chars: Math.min(source.length, maxChars),
      totalChunks: 1,
      usedChunks: 1,
    };
  }

  const tokens = queryTokens(question, history);
  const ranked = chunks
    .map((chunk, index) => ({ chunk, index, score: scoreChunk(chunk, tokens) }))
    .sort((left, right) => {
      // Первый фрагмент — визитка компании, он нужен всегда.
      if (left.index === 0) return -1;
      if (right.index === 0) return 1;
      if (right.score !== left.score) return right.score - left.score;
      return left.index - right.index;
    });

  const selected: Array<{ chunk: string; index: number }> = [];
  let used = 0;
  for (const row of ranked) {
    if (selected.length > 0 && used + row.chunk.length + 2 > maxChars) continue;
    if (selected.length === 0 && row.chunk.length > maxChars) {
      selected.push({ chunk: row.chunk.slice(0, maxChars), index: row.index });
      used = maxChars;
      break;
    }
    selected.push({ chunk: row.chunk, index: row.index });
    used += row.chunk.length + 2;
    if (used >= maxChars) break;
  }

  // Если ничего не влезло (гигантский первый фрагмент) — честный префикс.
  if (selected.length === 0) {
    selected.push({ chunk: chunks[0].slice(0, maxChars), index: 0 });
    used = Math.min(chunks[0].length, maxChars);
  }

  const ordered = selected.sort((left, right) => left.index - right.index);
  const result = ordered.map((row) => row.chunk).join('\n\n');

  return {
    text: result,
    chars: result.length,
    totalChunks: chunks.length,
    usedChunks: ordered.length,
  };
}

/** Консервативная оценка токенов промпта: 1 токен ≈ 3 символа. */
export function estimatePromptTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

/** Суммарная оценка по сообщениям OpenAI-формата (content строка). */
export function estimateMessagesTokens(
  messages: ReadonlyArray<{ content?: unknown }>,
): number {
  let chars = 0;
  for (const message of messages) {
    if (typeof message.content === 'string') chars += message.content.length;
  }
  return Math.ceil(chars / 3);
}
