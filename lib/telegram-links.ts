import { escapeHtml } from '@/lib/escape'
import { pageUrl } from '@/lib/site'

/**
 * Ссылки в Telegram-сообщениях: гиперссылка вместо голого URL.
 *
 * Зачем отдельный модуль:
 *   • голый URL в тексте — это ещё и карточка предпросмотра. Даже с выключенным
 *     превью (`lib/telegram.ts`) оператору нужна не «простыня адреса», а
 *     короткая подпись «Открыть лиды»;
 *   • админка уже умеет deep links на вкладки (`/admin/leads/`, `/admin/tasks/`),
 *     поэтому ссылка ведёт прямо в сущность, а не на обзор;
 *   • не у каждой вкладки есть свой маршрут: «Клиенты» и «Очередь» живут
 *     только в `?tab=<id>` на `/admin/`. Строить для них `/admin/clients/`
 *     значит вести оператора в 404, поэтому путь вкладки — одна карта ниже;
 *   • `escapeHtml` из `lib/escape.ts` намеренно не трогает кавычки (он для
 *     текстовых узлов), а в `href` они обязательны — здесь отдельный
 *     экранировщик атрибута.
 *
 * Модуль изоморфный: только строки и `lib/site.ts` (чтение env на сборке).
 */

/** Вкладки админки, на которые осмысленно звать из сообщения. */
export const ADMIN_TABS = [
  'overview',
  'leads',
  'clients',
  'tasks',
  'agents',
  'actions',
  'dialogs',
  'payments',
  'analytics',
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

/** Короткие подписи: длинная ссылка ломает компактность сообщения. */
export const ADMIN_TAB_LABELS: Record<AdminTab, string> = {
  overview: 'Обзор',
  leads: 'Лиды',
  clients: 'Клиенты',
  tasks: 'Задачи',
  agents: 'Агенты',
  actions: 'Очередь действий',
  dialogs: 'Диалоги',
  payments: 'Платежи',
  analytics: 'Аналитика',
};

/**
 * Экранирование значения атрибута `href`.
 *
 * Отдельно от `escapeHtml`, потому что тот кавычки не экранирует: подстановка
 * URL с `"` разорвала бы атрибут и позволила дописать свой тег в сообщение.
 */
export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Канонический путь вкладки — ровно тот, что открывает сама админка.
 *
 * `Record<AdminTab, string>` — не украшение: новый пункт в `ADMIN_TABS` не
 * соберётся без пути, поэтому ссылка не сможет молча уехать на несуществующий
 * `/admin/<tab>/`. Вкладки без собственного route (`clients`, `actions`)
 * открываются query-параметром на `/admin`, как их и переключает SPA.
 */
const ADMIN_TAB_PATHS: Record<AdminTab, string> = {
  overview: '/admin/',
  leads: '/admin/leads/',
  clients: '/admin/?tab=clients',
  tasks: '/admin/tasks/',
  agents: '/admin/agents/',
  actions: '/admin/?tab=actions',
  dialogs: '/admin/dialogs/',
  payments: '/admin/payments/',
  analytics: '/admin/analytics/',
};

/** Абсолютный URL вкладки админки; без аргумента — корень админки. */
export function adminTabUrl(tab?: AdminTab | null): string {
  if (!tab) return pageUrl('/admin');

  const [pathname, query] = ADMIN_TAB_PATHS[tab].split('?');
  const url = pageUrl(pathname);

  // pageUrl дописывает «/» в конец строки: для `?tab=` это дало бы
  // `/admin/?tab=clients/`, поэтому query приклеиваем уже после нормализации.
  return query ? `${url}?${query}` : url;
}

/** Гиперссылка для `parse_mode: HTML`. Подпись экранируется как текст. */
export function tgLink(url: string, label: string): string {
  return `<a href="${escapeAttribute(url)}">${escapeHtml(label)}</a>`;
}
