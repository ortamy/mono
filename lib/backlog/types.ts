/**
 * Контракт бэклога: типы общие для сервера и клиента.
 *
 * Здесь нет `fs` и нет данных: только словари и форма DTO. Серверная сборка
 * живёт в `lib/backlog/parse.ts` / `server.ts`, индекс — в `data/backlog.ts`.
 */

export const BACKLOG_STATUSES = ['done', 'in_progress', 'todo', 'icebox'] as const;

export type BacklogStatus = (typeof BACKLOG_STATUSES)[number];

export const BACKLOG_TYPES = ['feature', 'bug', 'debt', 'ops', 'research'] as const;

export type BacklogType = (typeof BACKLOG_TYPES)[number];

export const BACKLOG_TAGS = [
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
] as const;

export type BacklogTag = (typeof BACKLOG_TAGS)[number];

export const BACKLOG_PRIORITIES = ['P0', 'P1', 'P2'] as const;

export type BacklogPriority = (typeof BACKLOG_PRIORITIES)[number];

/** Указатель на секцию markdown-документа, из которой берётся тело пункта. */
export interface BacklogSourceRef {
  /** Путь от корня проекта: `docs/01-product/BACKLOG.md`. */
  doc: string;
  /** Точный текст H2 (без `##`). */
  h2: string;
}

/** Авторская часть пункта: то, что живёт в `data/backlog.ts`. */
export interface BacklogItemMeta {
  /** Стабильный kebab-case; ключ URL и React-key. */
  id: string;
  /** Короткий UI-заголовок; может отличаться от H2. */
  title: string;
  /** 1–2 предложения для списка; plain text, ≤ 160 знаков. */
  summary: string;
  status: BacklogStatus;
  type: BacklogType;
  tags: BacklogTag[];
  priority: BacklogPriority;
  /** ISO-дата, если известна. Не подставляем mtime. */
  updatedAt?: string;
  source: BacklogSourceRef;
}

/** Вычисляемая часть пункта: то, что собирает сервер. */
export interface BacklogItemView extends Omit<BacklogItemMeta, 'source'> {
  /** HTML тела пункта; собран `markdownToHtml` и уже экранирован. */
  bodyHtml: string;
  /** Нормализованный текст для поиска: title + summary + теги + тело. */
  searchText: string;
  /** Ссылка на полный документ в docs-читалке. */
  sourceHref: string;
  /** Человекочитаемая подпись источника для детали. */
  sourceLabel: string;
}

export interface BacklogMeta {
  /** Дата обновления документа, если её удалось прочитать. */
  updatedAt?: string;
  total: number;
  counts: Record<BacklogStatus, number>;
  /** Секции, которые не нашлись в источнике; страница не падает, но сигналит. */
  warnings: string[];
}

/** Ответ `/api/admin/backlog`. `markdown` сохранён для старой панели до Step 2. */
export interface BacklogPayload {
  items: BacklogItemView[];
  meta: BacklogMeta;
  markdown: string;
}
