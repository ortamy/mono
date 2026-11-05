/**
 * Атрибуция заявки: сегмент, страница и связь с каталогом агентов (миграция 090).
 *
 * Модуль изоморфный и, кроме `resolveProductId`, чистый: никаких fs/Supabase.
 * Это важно для тестов — правила сегментации проверяются без базы, а запрос в
 * каталог живёт отдельно (`lib/leads/product-link.ts`).
 *
 * Приоритет источников: явный сегмент формы → pathname страницы → диапазон
 * оборота → `unknown`. `source` в приоритете нет намеренно: `marketplace`
 * бывает любым сегментом, и выводить размер бизнеса из тега воронки нельзя.
 *
 * Атрибуция — аналитика, а не граница безопасности: значения приходят из формы
 * и Referer, их нельзя использовать для цен, прав или платежей.
 */

import {
  normalizeAgentInterest,
  normalizeLeadSegment,
  type LeadSegment,
  type LeadSegmentSource,
} from './segments';

/** Минимальная форма товара для резолва: id и стабильный slug. */
export interface ProductRef {
  id: string;
  slug: string;
}

/** Откуда резолвер взял сегмент. `manual`/`import` ставит не он. */
export type ResolvedSegmentSource = Extract<
  LeadSegmentSource,
  'form' | 'page' | 'turnover'
>;

export interface AttributionInput {
  /** Явное значение из формы; пустое/`unknown` — «не выбрано». */
  segment?: unknown;
  /** Pathname страницы (из Referer или из формы). */
  pagePath?: string | null;
  /** Диапазон оборота из формы (`1-3M`, `10M+`, …). */
  turnover?: string | null;
}

export interface Attribution {
  segment: LeadSegment;
  segmentSource: ResolvedSegmentSource | null;
}

/**
 * Привести pathname к безопасному виду: только путь, без query/хеша/хоста.
 *
 * Возвращает null, если это не путь: `//evil`, `https://…`, `javascript:…`,
 * пустая строка. Потолок 200 совпадает с CHECK в миграции 090.
 */
export function normalizePagePath(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;

  let path = value.trim();
  if (!path || path.startsWith('//') || path.startsWith('/\\')) return null;

  const stop = path.search(/[?#]/);
  if (stop >= 0) path = path.slice(0, stop);

  if (!path.startsWith('/')) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;

  return path.slice(0, 200);
}

/**
 * Pathname из заголовка Referer.
 *
 * Браузер шлёт полный адрес страницы, с которой ушла форма; query и UTM
 * отбрасываем (они уже живут в payload). Относительный путь тоже принимаем:
 * так функцию можно переиспользовать на клиенте.
 */
export function pagePathFrom(referer: string | null | undefined): string | null {
  if (typeof referer !== 'string') return null;
  const raw = referer.trim();
  if (!raw || raw.startsWith('//')) return null;

  try {
    const url = new URL(raw, 'https://referer.invalid');
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return normalizePagePath(url.pathname);
  } catch {
    return null;
  }
}

/**
 * Pathname → сегмент. Маппинг намеренно узкий: сегментные хабы и два
 * лид-магнита малого бизнеса (`/audit`, `/ai-search`). Всё остальное — не
 * сегмент, а страница продукта.
 *
 * `/marketplace/*` исключён: товар покупает любой сегмент, и запись на карточке
 * агента не должна выдавать себя за enterprise/SMB.
 */
const SEGMENT_PATH_PREFIXES: ReadonlyArray<readonly [string, LeadSegment]> = [
  // Лид-магниты SMB: бесплатный UX-аудит и AEO-аудит сайта.
  ['/audit', 'smb'],
  ['/en/audit', 'smb'],
  ['/ai-search', 'smb'],
  ['/en/ai-search', 'smb'],
  // Сегментные хабы.
  ['/for-small-business', 'smb'],
  ['/en/for-small-business', 'smb'],
  ['/for-mid-market', 'mid'],
  ['/en/for-mid-market', 'mid'],
  ['/for-enterprise', 'enterprise'],
  ['/en/for-enterprise', 'enterprise'],
];

export function segmentForPath(pagePath: string | null | undefined): LeadSegment | null {
  const path = normalizePagePath(pagePath);
  if (!path) return null;
  if (path === '/marketplace' || path.startsWith('/marketplace/')) return null;

  for (const [prefix, segment] of SEGMENT_PATH_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return segment;
  }
  return null;
}

/**
 * Диапазон оборота → сегмент. Только fallback: он есть не у всех воронок, а
 * «оборот маркетплейса» — не то же самое, что размер компании.
 */
const TURNOVER_SEGMENTS: Readonly<Record<string, LeadSegment>> = {
  '100-500k': 'smb',
  '500k-1m': 'smb',
  '1-3m': 'mid',
  '3-10m': 'mid',
  '10m+': 'enterprise',
};

export function segmentForTurnover(
  turnover: string | null | undefined,
): LeadSegment | null {
  if (typeof turnover !== 'string') return null;
  const key = turnover.trim().toLowerCase();
  return TURNOVER_SEGMENTS[key] ?? null;
}

/**
 * Итоговый сегмент и его провенанс.
 *
 * Явный `unknown` из формы — не ответ пользователя, а отсутствие выбора:
 * проваливаемся к странице и обороту. Если не сработало ничего — `unknown` без
 * провенанса, и это честно отличается от `form`/`page`/`turnover`.
 */
export function resolveAttribution(input: AttributionInput = {}): Attribution {
  const explicit =
    typeof input.segment === 'string' ? normalizeLeadSegment(input.segment) : 'unknown';
  if (explicit !== 'unknown') {
    return { segment: explicit, segmentSource: 'form' };
  }

  const byPath = segmentForPath(input.pagePath);
  if (byPath) return { segment: byPath, segmentSource: 'page' };

  const byTurnover = segmentForTurnover(input.turnover);
  if (byTurnover) return { segment: byTurnover, segmentSource: 'turnover' };

  return { segment: 'unknown', segmentSource: null };
}

/**
 * Slug → id товара. Чистая функция: каталог передаёт вызывающий.
 *
 * `null` — товара ещё нет (AEO-лендинг до создания карточки) или slug не
 * канонический. Заявку из-за этого не теряем: `product_id` остаётся NULL, а
 * `agent_interest` сохраняет слаг для будущего бэкфилла.
 */
export function resolveProductId(
  slug: string | null | undefined,
  catalog: ReadonlyArray<ProductRef>,
): string | null {
  const clean = normalizeAgentInterest(slug);
  if (!clean) return null;
  return catalog.find((product) => product.slug === clean)?.id ?? null;
}
