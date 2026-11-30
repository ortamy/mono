import { z } from 'zod';

import type { AuditResponse } from '@/lib/aeo-audit/types';
import { requestWidgetAudit } from './audit-bridge';

/**
 * Контракт инструмента `mono_run_aeo_audit` — единственный источник правды для
 * схемы, аннотаций и обработчика.
 *
 * Почему описание на английском. Имя, описание, схемы и тексты ошибок читает
 * модель-агент, а не посетитель. Страница `/ai-search` русская, но агент
 * перескажет результат на языке пользователя; держать два словаря (RU/EN) в
 * контракте значит завести третье место, которое разойдётся с первыми двумя.
 *
 * Почему в схеме нет `profile`, хотя у API он есть. Профиль (AEO / Web3 / B2A)
 * — свойство страницы, а не намерения пользователя. Если бы агент мог выбрать
 * профиль, он мог бы незаметно подменить смысл отчёта (B2A-отчёт вместо AEO).
 * Инструмент обслуживает ровно тот сканер, который смонтирован на странице.
 *
 * Бюджеты — из WebMCP tool security: 500 символов на описание, 150 на параметр,
 * 30 на имя, 1.5K на вывод. Держим их тестом, а не «на глаз».
 */

/** Префикс `mono_` — на чужом сайте (виджет) рядом живут инструменты клиента. */
export const AEO_AUDIT_TOOL_NAME = 'mono_run_aeo_audit';

export const AEO_AUDIT_TOOL_DESCRIPTION =
  "Runs mono.'s free AEO audit for one website: returns a 0-100 score for how visible the site is to AI answer engines (ChatGPT, Gemini, Perplexity) and the top 3 issues. Use when the user asks whether AI recommends their business. Opens the audit result on the page; read-only, no login.";

/**
 * JSON Schema для `registerTool`. Ровно те же правила, что у zod-схемы ниже:
 * один параметр, никаких лишних ключей. `additionalProperties: false` —
 * инструмент не принимает «свободные» поля, которые потом уйдут в API.
 */
export const AEO_AUDIT_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    url: {
      type: 'string',
      description: 'Website address to audit, for example https://example.com',
    },
  },
  required: ['url'],
  additionalProperties: false,
} as const;

/**
 * Аннотации — подсказки браузеру, а не защита.
 *
 * `readOnlyHint` — скан ничего не меняет у нас и на сайте клиента (создаёт
 * запись в кэше на 10 минут, это не пользовательское состояние).
 * `untrustedContentHint` — балл и проблемы выведены из содержимого чужого
 * сайта, то есть это недоверенные данные для агента.
 * `consequentialHint: false` — необратимых действий нет; вызов не требует
 * подтверждения, но и не пишет ничего без человека.
 */
export const AEO_AUDIT_ANNOTATIONS = {
  readOnlyHint: true,
  untrustedContentHint: true,
  consequentialHint: false,
} as const;

/** Потолок вывода: больше агент всё равно обрежет своим бюджетом токенов. */
export const AEO_AUDIT_MAX_OUTPUT_CHARS = 1500;

/** Сколько проблем отдаём: столько же, сколько в модалке и в отчёте. */
export const AEO_AUDIT_MAX_ISSUES = 3;

/** Максимум символов в URL: тот же предел, что у роута (`requestSchema`). */
const MAX_URL_LENGTH = 500;

/**
 * URL в выводе — отдельный, более короткий предел.
 *
 * Финальный адрес после редиректов бывает длиннее любого разумного бюджета
 * (UTM-хвосты, трекеры) и один способен выбить весь лимит вывода. Агенту нужен
 * домен, а не полотно параметров, поэтому длинный URL режем явно, а не надеемся
 * на «повезёт».
 */
const MAX_OUTPUT_URL_CHARS = 300;

/**
 * Валидация аргументов. `.strict()` — не косметика: лишнее поле от агента
 * должно стать ошибкой инструмента, а не тихо уехать в API.
 */
export const aeoAuditArgsSchema = z
  .object({
    url: z.string().trim().min(3).max(MAX_URL_LENGTH),
  })
  .strict();

export type AeoAuditArgs = z.infer<typeof aeoAuditArgsSchema>;

/** Компактный вывод: только то, что агент перескажет человеку. */
export interface AeoAuditToolOutput {
  url: string;
  readable: boolean;
  score: number | null;
  band: string | null;
  issues?: Array<{ check: string; points: number; severity: string }>;
  note?: string;
  truncated?: boolean;
}

/**
 * Сжимает ответ API до бюджета вывода.
 *
 * `checks` не отдаём никогда: у гостя их и так нет (пейволл), а у админа это 24
 * строки, которые агенту не нужны. `visibility` — тоже нет: это отдельная
 * проба с LLM, её место в модалке, а не в ответе инструмента.
 */
export function compactAuditResult(result: AuditResponse): string {
  const finalUrl = result.url.final || result.url.requested;
  const base: AeoAuditToolOutput = {
    url:
      finalUrl.length <= MAX_OUTPUT_URL_CHARS
        ? finalUrl
        : `${finalUrl.slice(0, MAX_OUTPUT_URL_CHARS)}…`,
    readable: result.readable,
    score: result.score,
    band: result.band,
  };

  if (!result.readable) {
    return JSON.stringify({
      ...base,
      note: 'The page could not be read (blocked, JS-only or not HTML).',
    });
  }

  const issues = result.topIssues
    .slice(0, AEO_AUDIT_MAX_ISSUES)
    .map((issue) => ({ check: issue.id, points: issue.points, severity: issue.severity }));

  const full = JSON.stringify({ ...base, issues });
  if (full.length <= AEO_AUDIT_MAX_OUTPUT_CHARS) return full;

  // Аномально длинный ответ (например, гигантский финальный URL после
  // редиректов) не должен превращаться в обрезанный JSON — агент не сможет его
  // разобрать. Отдаём валидный объект без деталей.
  return JSON.stringify({ ...base, truncated: true });
}

/** Ошибка инструмента: текст уходит агенту, поэтому он короткий и без стека. */
export class AeoAuditToolError extends Error {
  readonly code: 'invalid_arguments' | 'audit_failed' | 'unavailable';

  constructor(code: AeoAuditToolError['code'], message: string) {
    super(message);
    this.name = 'AeoAuditToolError';
    this.code = code;
  }
}

/**
 * Обработчик инструмента.
 *
 * Никакого своего fetch: скан выполняет виджет через `requestWidgetAudit`.
 * `request` — точка инъекции для тестов; в проде это всегда мост.
 *
 * Ошибки бросаем, а не возвращаем: `use-webmcp-tool` превращает throw в
 * `{ isError: true }`, и агент видит неудачу как неудачу, а не как успешный
 * ответ с текстом «не получилось».
 */
export async function executeAeoAuditTool(
  rawArgs: unknown,
  options: {
    signal?: AbortSignal;
    request?: typeof requestWidgetAudit;
  } = {},
): Promise<string> {
  const parsed = aeoAuditArgsSchema.safeParse(rawArgs);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AeoAuditToolError(
      'invalid_arguments',
      issue?.message ?? 'Invalid arguments: expected { url: string }.',
    );
  }

  const request = options.request ?? requestWidgetAudit;

  try {
    const result = await request(parsed.data.url, { signal: options.signal });
    return compactAuditResult(result);
  } catch (error) {
    // Отмену пробрасываем как есть: это не ошибка инструмента, а отмена
    // вызова агентом или таймаут страницы. Хук в этом случае не зовёт onError.
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new AeoAuditToolError('audit_failed', message);
  }
}
