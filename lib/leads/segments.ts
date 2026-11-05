/**
 * Сегментация заявок (миграция 090).
 *
 * Изоморфный модуль: его читают `/api/lead`, серверный стор, админский роут,
 * клиентский fetch и таблица «Лиды». Один список значений на всех — иначе
 * `smb` в форме и `SMB` в фильтре разошлись бы молча.
 *
 * `unknown` — это «не спросили/не определили», а не «маленький бизнес». Пустое
 * значение из старых форм не должно притворяться SMB: метрики по сегментам
 * иначе завысили бы долю малых клиентов.
 */

export const LEAD_SEGMENTS = ['smb', 'mid', 'enterprise', 'unknown'] as const;
export type LeadSegment = (typeof LEAD_SEGMENTS)[number];

/**
 * Откуда взялся сегмент. `manual`/`import` ставит человек/импорт, остальные —
 * резолвер (`lib/leads/attribution.ts`). NULL означает «строка до 090 или код
 * не проставил», поэтому `unknown` с NULL — это «не спрашивали», а не сбой.
 */
export const LEAD_SEGMENT_SOURCES = ['form', 'page', 'turnover', 'manual', 'import'] as const;
export type LeadSegmentSource = (typeof LEAD_SEGMENT_SOURCES)[number];

/** Потолок входного `agent_interest`: это короткая метка, а не описание задачи. */
export const MAX_AGENT_INTEREST = 120;

/**
 * Канон slug'а. Совпадает с CHECK в миграции 090 и строже регулярки каталога
 * (079 допускает ведущий дефис). Свободный текст здесь запрещён: по колонке
 * группируют и фильтруют, «AX-дизайнер» и «ax-designer» — разные значения.
 */
const AGENT_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

export function isLeadSegment(value: unknown): value is LeadSegment {
  return typeof value === 'string' && (LEAD_SEGMENTS as readonly string[]).includes(value);
}

export function isLeadSegmentSource(value: unknown): value is LeadSegmentSource {
  return (
    typeof value === 'string' &&
    (LEAD_SEGMENT_SOURCES as readonly string[]).includes(value)
  );
}

/**
 * Привести значение к канону. Неизвестное/пустое — `unknown`, а не ошибка:
 * сегмент приходит из формы, и старый клиент без поля не должен получать 400.
 */
export function normalizeLeadSegment(value: unknown): LeadSegment {
  if (typeof value !== 'string') return 'unknown';
  const normalized = value.trim().toLowerCase();
  return isLeadSegment(normalized) ? normalized : 'unknown';
}

/** Провенанс: чужое значение — `null`, а не подделка под `form`. */
export function normalizeSegmentSource(value: unknown): LeadSegmentSource | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return isLeadSegmentSource(normalized) ? normalized : null;
}

/**
 * Привести интерес к агенту к slug'у. Невалидное значение — `null`, а не 400:
 * потерять атрибуцию неприятно, потерять лид — хуже. Регистр и пробелы по краям
 * нормализуются; «AX Designer» с пробелом внутри slug'ом не станет.
 */
export function normalizeAgentInterest(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  return AGENT_SLUG_RE.test(normalized) ? normalized : null;
}
