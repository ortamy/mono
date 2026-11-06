import {
  BACKLOG_STATUSES,
  BACKLOG_TAGS,
  BACKLOG_TYPES,
  type BacklogItemView,
  type BacklogStatus,
  type BacklogTag,
  type BacklogType,
} from '@/lib/backlog/types';

/**
 * Чистые функции бэклога: фильтры, счётчики и URL-состояние.
 *
 * Держим их отдельно от React, чтобы можно было проверять без DOM и чтобы
 * панель не превращалась в 600 строк с бизнес-логикой. Порядок групп задан
 * явно: сначала «в работе», затем «запланировано», «готово», «отложено».
 */

export const STATUS_ORDER: BacklogStatus[] = ['in_progress', 'todo', 'done', 'icebox'];
export const TYPE_ORDER: BacklogType[] = ['feature', 'bug', 'debt', 'ops', 'research'];
export const TAG_ORDER: BacklogTag[] = [
  'aeo',
  'marketplace',
  'frontend',
  'agents',
  'voice',
  'billing',
  'dashboard',
  'integrations',
  'infra',
  'content',
  'docs',
];

export type StatusFilter = 'all' | BacklogStatus;
export type TypeFilter = 'all' | BacklogType;

export interface BacklogFilters {
  q: string;
  status: StatusFilter;
  type: TypeFilter;
  tags: BacklogTag[];
}

export const EMPTY_FILTERS: BacklogFilters = {
  q: '',
  status: 'all',
  type: 'all',
  tags: [],
};

function normalize(value: string): string {
  return value.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

export function hasFilters(filters: BacklogFilters): boolean {
  return Boolean(filters.q.trim()) || filters.status !== 'all' || filters.type !== 'all' || filters.tags.length > 0;
}

/**
 * Поиск — AND по токенам, теги — OR внутри фасета, статус и тип — AND.
 * `searchText` уже нормализован на сервере; `q` нормализуем здесь.
 */
export function filterItems(items: BacklogItemView[], filters: BacklogFilters): BacklogItemView[] {
  const tokens = normalize(filters.q).split(' ').filter(Boolean);

  return items.filter((item) => {
    if (filters.status !== 'all' && item.status !== filters.status) return false;
    if (filters.type !== 'all' && item.type !== filters.type) return false;
    if (filters.tags.length > 0 && !filters.tags.some((tag) => item.tags.includes(tag))) return false;
    if (tokens.length > 0) {
      for (const token of tokens) {
        if (!item.searchText.includes(token)) return false;
      }
    }
    return true;
  });
}

/** Счётчики вкладок статуса: остальные фильтры учитываются, сам статус — нет. */
export function countByStatus(
  items: BacklogItemView[],
  filters: BacklogFilters,
): Record<StatusFilter, number> {
  const base = filterItems(items, { ...filters, status: 'all' });
  const counts = { all: base.length } as Record<StatusFilter, number>;
  for (const status of BACKLOG_STATUSES) counts[status] = 0;
  for (const item of base) counts[item.status] += 1;
  return counts;
}

/** Счётчики тегов: остальные фильтры учитываются, выбранные теги — нет. */
export function countByTag(
  items: BacklogItemView[],
  filters: BacklogFilters,
): Record<BacklogTag, number> {
  const base = filterItems(items, { ...filters, tags: [] });
  const counts = Object.fromEntries(BACKLOG_TAGS.map((tag) => [tag, 0])) as Record<BacklogTag, number>;
  for (const item of base) {
    for (const tag of item.tags) counts[tag] += 1;
  }
  return counts;
}

const STATUS_SET = new Set<string>(BACKLOG_STATUSES);
const TYPE_SET = new Set<string>(BACKLOG_TYPES);
const TAG_SET = new Set<string>(BACKLOG_TAGS);

export interface ParsedSearch {
  filters: BacklogFilters;
  itemId: string | null;
}

/** Разбирает `?q=&status=&type=&tag=&item=`; неизвестное отбрасывает. */
export function parseSearch(search: string): ParsedSearch {
  const params = new URLSearchParams(search);
  const status = params.get('status') ?? 'all';
  const type = params.get('type') ?? 'all';
  const tags = (params.get('tag') ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => TAG_SET.has(tag)) as BacklogTag[];

  return {
    filters: {
      q: params.get('q') ?? '',
      status: STATUS_SET.has(status) ? (status as BacklogStatus) : 'all',
      type: TYPE_SET.has(type) ? (type as BacklogType) : 'all',
      tags: Array.from(new Set(tags)),
    },
    itemId: params.get('item') || null,
  };
}

/**
 * Собирает query, сохраняя чужие параметры (`tab`, UTM и т.п.). Пустые
 * значения удаляются, чтобы URL оставался каноническим.
 */
export function serializeSearch(
  search: string,
  filters: BacklogFilters,
  itemId: string | null,
): string {
  const params = new URLSearchParams(search);

  if (filters.q.trim()) params.set('q', filters.q.trim());
  else params.delete('q');

  if (filters.status !== 'all') params.set('status', filters.status);
  else params.delete('status');

  if (filters.type !== 'all') params.set('type', filters.type);
  else params.delete('type');

  if (filters.tags.length > 0) params.set('tag', filters.tags.join(','));
  else params.delete('tag');

  if (itemId) params.set('item', itemId);
  else params.delete('item');

  const query = params.toString();
  return query ? `?${query}` : '';
}

/** Детерминированная дата без часового пояса: `2026-11-07` → `07.11.2026`. */
export function formatDate(value: string | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}
