/**
 * Календарные утилиты внутренней аналитики.
 *
 * Вынесены из `lib/admin/metrics.ts`, потому что теперь их используют два
 * модуля: сборщик метрик и сборщик трёх графиков (`lib/admin/analytics.ts`).
 * Держать две копии `tbilisiDateKey` нельзя: окно и бакеты должны совпадать до
 * последнего дня, иначе сумма графика не равна сумме KPI.
 *
 * Часовой пояс фиксирован: Asia/Tbilisi, без перехода на летнее время. Это
 * решение проекта, а не настройка — все «дни» в админке означают один и тот же
 * календарный день.
 */

export const TIME_ZONE = 'Asia/Tbilisi';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Локальная дата Тбилиси, `YYYY-MM-DD`. Невалидная дата — пустая строка. */
export function tbilisiDateKey(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** ISO-строка из базы → ключ дня Тбилиси. */
export function dateKeyOf(value: string): string {
  return tbilisiDateKey(new Date(value));
}

/** Последние `count` календарных дней Тбилиси, включая сегодняшний. */
export function lastDateKeys(now: Date, count: number): string[] {
  const keys: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    keys.push(tbilisiDateKey(new Date(now.getTime() - index * DAY_MS)));
  }
  return keys;
}

/** Полуинтервал `[fromMs, toMs)`: та же граница, что у остальных метрик. */
export function inRange(value: string, fromMs: number, toMs: number): boolean {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms >= fromMs && ms < toMs;
}

/**
 * Дата оплаты заказа: `paid_at` у оплаченных, иначе `created_at`.
 *
 * `paid_at` nullable by design (106_core_tables.sql:114): ручная выдача и часть
 * вебхуков его не пишут. Считать выручку только по `paid_at` — потерять такие
 * заказы; только по `created_at` — потерять поздно оплаченные.
 */
export function paidMomentOf(order: { paidAt: string | null; createdAt: string }): string {
  return order.paidAt ?? order.createdAt;
}
