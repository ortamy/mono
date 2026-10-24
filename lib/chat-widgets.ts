/**
 * Общие типы и подписи парсера чат-виджетов.
 *
 * Модуль изоморфный: его импортируют и клиентская страница кабинета, и
 * серверный роут /api/parser. Здесь нет ни fetch, ни fs — только чистые
 * данные, чтобы клиентский бандл не тянул серверный код.
 */

/** Больше 20 сайтов за один запуск не берём: запросы идут последовательно. */
export const MAX_PARSER_URLS = 20;

export type WidgetId =
  | 'jivosite'
  | 'intercom'
  | 'crisp'
  | 'chatra'
  | 'bitrix24'
  | 'tawk.to'
  | 'livechat'
  | 'zendesk';

/**
 * Человеческие названия для таблицы. Порядок совпадает с порядком проверки
 * сигнатур на сервере, поэтому чипы в строке идут предсказуемо.
 */
export const WIDGET_LABELS: Record<WidgetId, string> = {
  jivosite: 'JivoSite',
  intercom: 'Intercom',
  crisp: 'Crisp',
  chatra: 'Chatra',
  bitrix24: 'Bitrix24',
  'tawk.to': 'Tawk.to',
  livechat: 'LiveChat',
  zendesk: 'Zendesk',
};

export const WIDGET_IDS = Object.keys(WIDGET_LABELS) as WidgetId[];

/**
 * success — виджет найден;
 * empty   — страница скачалась, но сигнатур нет;
 * error   — сайт недоступен, таймаут или ответ не HTML.
 */
export type ParserStatus = 'success' | 'empty' | 'error';

export interface ParserRow {
  url: string;
  status: ParserStatus;
  widgets: WidgetId[];
  /** HTTP-статус последнего ответа, если он был. */
  httpStatus?: number;
  /** Текст ошибки для status === 'error'. */
  error?: string;
  /** Сколько заняла проверка — UI показывает это в подсказке. */
  durationMs?: number;
}

export interface ParserResponse {
  ok: boolean;
  checkedAt: string;
  rows: ParserRow[];
  /** Удалось ли дописать найденные виджеты в data/found-chats.json. */
  saved: boolean;
  savedCount: number;
  /** Причина, по которой результаты не сохранились (не ошибка парсинга). */
  saveError?: string;
  error?: string;
}

export function isWidgetId(value: unknown): value is WidgetId {
  return typeof value === 'string' && (WIDGET_IDS as string[]).includes(value);
}

/**
 * Приводит строку из textarea к абсолютному URL.
 *
 * «dentalhouse.ge» → «https://dentalhouse.ge/», «http://x» остаётся как есть.
 * Пустые строки, не-http(s) схемы и мусор возвращают null — такие строки
 * отбрасываются до запроса, чтобы не тратить 10 секунд таймаута.
 */
export function normalizeWidgetUrl(value: string): string | null {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}
