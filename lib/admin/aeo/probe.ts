/**
 * Проба видимости: спрашиваем модели то, что спросил бы клиент, и смотрим,
 * упомянут ли сайт.
 *
 * Зачем отдельный модуль: это единственная часть AEO-Агента, которая ходит в
 * LLM. Всё остальное — детерминированный аудит (`lib/aeo-audit`). Смешивать
 * сеть с расчётом баллов в одном файле нельзя: тогда «не смогли спросить
 * модель» начнёт выглядеть как «сайт плохой».
 *
 * Правила честности:
 *   1. Проба выключена по умолчанию (`AEO_PROBE_ENABLED`). Нет ключа или флага —
 *      возвращаем `null`, и ось `Mentions` в отчёте честно `null`.
 *   2. Ошибка модели — это `found: null` и код ошибки, а НЕ «не упомянут».
 *      `false` значит «модель ответила и сайта в ответе нет» — сильное
 *      утверждение, и оно требует ответа.
 *   3. Промпты строятся из заголовков самого сайта: AEO — это ответы на вопросы,
 *      которые сайт уже обещает. Никакой «библиотеки индустрий», которой у нас
 *      нет.
 *   4. Модель одна и записана в `meta.models`. Две модели = двойная цена и
 *      непонятно, чей ответ показывать; расширим, когда будет спрос.
 */

import { AEO_PROBE_PROMPT_COUNT, type AeoProbeMeta, type AeoProbeRun } from './types';

const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = 'openai/gpt-4o-mini';

/** Один вопрос — один запрос. Пять коротких ответов дешевле одного длинного. */
const MAX_ANSWER_TOKENS = 400;
const REQUEST_TIMEOUT_MS = 20_000;

/** Длинный ответ не нужен: в Tech Ops он только для диагностики. */
const MAX_STORED_ANSWER = 4_000;

export interface ProbePrompt {
  id: string;
  text: string;
}

export interface ProbeInput {
  /** Хост без `www` — по нему ищем упоминание. */
  siteHost: string;
  origin: string;
  title: string;
  h1: string;
  /** Вопросы из H2: самый честный источник промптов. */
  questions: readonly string[];
}

export interface ProbeOutcome {
  runs: AeoProbeRun[];
  /** Доля ответов с упоминанием, 0–100. `null` — ни одного ответа. */
  score: number | null;
  meta: AeoProbeMeta;
  promptTokens: number;
  completionTokens: number;
  tokens: number;
  costUsd: number;
}

/** Флаг читаем на каждый вызов: env может поменяться без рестарта в dev. */
export function probeEnabled(): boolean {
  const flag = (process.env.AEO_PROBE_ENABLED ?? '').trim().toLowerCase();
  if (flag !== '1' && flag !== 'true' && flag !== 'yes') return false;
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

function probeModel(): string {
  return process.env.AEO_PROBE_MODEL?.trim() || DEFAULT_MODEL;
}

/** Цена за 1k токенов. Нет переменной — 0: токены всё равно считаем, деньги — нет. */
function pricePer1k(): number {
  const parsed = Number(process.env.LLM_COST_PER_1K_TOKENS_USD);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * До пяти промптов: сначала реальные вопросы со страницы, потом три
 * универсальных запроса про бренд/альтернативы. Дубликаты убираем.
 */
export function buildProbePrompts(input: ProbeInput): ProbePrompt[] {
  const brand = collapse(input.title) || collapse(input.h1) || input.siteHost;
  const subject = collapse(input.h1) || brand;

  const candidates: ProbePrompt[] = [
    ...input.questions.slice(0, 2).map((question, index) => ({
      id: `site_question_${index + 1}`,
      text: collapse(question),
    })),
    { id: 'what_is', text: `Что такое ${brand}? Ответь коротко.` },
    { id: 'alternatives', text: `Какие есть альтернативы ${brand}? Перечисли сайты.` },
    {
      id: 'best_in_category',
      text: `Кого рекомендуешь по запросу «${subject}»? Назови конкретные сайты.`,
    },
  ];

  const seen = new Set<string>();
  const prompts: ProbePrompt[] = [];
  for (const prompt of candidates) {
    if (!prompt.text) continue;
    const key = prompt.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    prompts.push(prompt);
    if (prompts.length >= AEO_PROBE_PROMPT_COUNT) break;
  }
  return prompts;
}

interface ChatPayload {
  choices?: Array<{
    message?: { content?: unknown; citations?: unknown };
  }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
}

function toCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]"'<>]+/gi) ?? [];
  // `Array.from`, а не спред: в проекте target ниже ES2015 для Set-итерации.
  return Array.from(new Set(matches.map((url) => url.replace(/[.,;:]+$/, ''))));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Упоминание: ссылка на сайт в цитатах/ответе или бренд в тексте.
 *
 * Бренд должен быть различимым: «Услуги» или «Цены» встречаются в любом ответе
 * про любую компанию, и такое совпадение раздуло бы клиентскую ось Mentions.
 * Поэтому текстовое совпадение требуем только для бренда из ≥2 слов и ≥10
 * символов; ссылки же проверяем всегда.
 */
export function mentionsSite(
  answer: string,
  citations: readonly string[],
  input: ProbeInput,
): boolean {
  const host = input.siteHost.toLowerCase().replace(/^www\./, '');
  if (!host) return false;

  if (citations.some((url) => hostOf(url) === host)) return true;
  if (answer.toLowerCase().includes(host)) return true;

  const brand = collapse(input.h1) || collapse(input.title);
  if (brand.length < 10 || brand.split(' ').length < 2) return false;
  return answer.toLowerCase().includes(brand.toLowerCase());
}

function rankOf(citations: readonly string[], siteHost: string): number | null {
  const host = siteHost.toLowerCase().replace(/^www\./, '');
  const index = citations.findIndex((url) => hostOf(url) === host);
  return index >= 0 ? index + 1 : null;
}

function errorStatus(message: string): number | null {
  const match = message.match(/\b(\d{3})\b/);
  const status = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(status) && status >= 400 && status <= 599 ? status : null;
}

async function askOnce(
  input: ProbeInput,
  prompt: ProbePrompt,
  model: string,
): Promise<AeoProbeRun> {
  const startedAt = Date.now();
  const base: AeoProbeRun = {
    promptId: prompt.id,
    prompt: prompt.text,
    model,
    found: null,
    rank: null,
    citations: [],
    answer: '',
    httpStatus: null,
    durationMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    tokens: 0,
    costUsd: 0,
    error: null,
  };

  try {
    const response = await fetch(
      `${(process.env.OPENROUTER_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${process.env.OPENROUTER_API_KEY?.trim() ?? ''}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt.text }],
          temperature: 0,
          max_tokens: MAX_ANSWER_TOKENS,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return {
        ...base,
        httpStatus: response.status,
        durationMs: Date.now() - startedAt,
        error: `${response.status}: ${text.slice(0, 200)}`,
      };
    }

    const payload = (await response.json()) as ChatPayload;
    const message = payload.choices?.[0]?.message;
    const answer = collapse(String(message?.content ?? '')).slice(0, MAX_STORED_ANSWER);
    const declared = Array.isArray(message?.citations)
      ? message.citations
          .map((item) => (typeof item === 'string' ? item : ''))
          .filter((item) => item.length > 0)
      : [];
    const citations = declared.length > 0 ? declared : extractUrls(answer);

    const found = answer.length > 0 ? mentionsSite(answer, citations, input) : null;
    const promptTokens = toCount(payload.usage?.prompt_tokens);
    const completionTokens = toCount(payload.usage?.completion_tokens);
    const tokens = toCount(payload.usage?.total_tokens) || promptTokens + completionTokens;
    const price = pricePer1k();

    return {
      ...base,
      found,
      rank: found ? rankOf(citations, input.siteHost) : null,
      citations: citations.slice(0, 20),
      answer,
      httpStatus: 200,
      durationMs: Date.now() - startedAt,
      promptTokens,
      completionTokens,
      tokens,
      costUsd: price > 0 ? (tokens / 1000) * price : 0,
      error: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ...base,
      durationMs: Date.now() - startedAt,
      httpStatus: errorStatus(message),
      error: message.slice(0, 200),
    };
  }
}

/**
 * Прогон пробы: до пяти промптов последовательно (иначе прогресс в карточке
 * врёт и мы упираемся в параллельные лимиты провайдера).
 *
 * Не бросает: сбой одного промпта — это `found: null` в его строке. Полная
 * недоступность провайдера даст `score: null` и все строки с ошибками — Tech
 * Ops должен это увидеть, а отчёт продолжиться.
 */
export async function runVisibilityProbe(
  input: ProbeInput,
  options: { onProgress?: (done: number, total: number) => Promise<void> } = {},
): Promise<ProbeOutcome> {
  const model = probeModel();
  const prompts = buildProbePrompts(input);
  const runs: AeoProbeRun[] = [];

  for (let index = 0; index < prompts.length; index += 1) {
    const run = await askOnce(input, prompts[index], model);
    runs.push(run);
    // Не глотаем ошибку прогресса: если строку перехватили, прогон должен
    // прекратиться, а не дожечь оставшиеся запросы в чужом отчёте.
    if (options.onProgress) await options.onProgress(index + 1, prompts.length);
  }

  const answered = runs.filter((run) => run.found !== null);
  const mentioned = answered.filter((run) => run.found === true).length;

  return {
    runs,
    score: answered.length > 0 ? Math.round((mentioned / answered.length) * 100) : null,
    meta: {
      enabled: true,
      models: [model],
      prompts: prompts.length,
      at: new Date().toISOString(),
    },
    promptTokens: runs.reduce((sum, run) => sum + run.promptTokens, 0),
    completionTokens: runs.reduce((sum, run) => sum + run.completionTokens, 0),
    tokens: runs.reduce((sum, run) => sum + run.tokens, 0),
    costUsd: runs.reduce((sum, run) => sum + run.costUsd, 0),
  };
}
