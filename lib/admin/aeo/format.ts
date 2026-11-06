/**
 * Форматирование чисел и дат для AEO-отчёта.
 *
 * Вынесено из дашборда, потому что те же строки нужны печатной странице.
 * `Intl.NumberFormat` создаётся один раз на модуль: конструктор дорогой, а
 * отчёт рисует десятки чисел.
 *
 * Локаль фиксирована (`ru-RU`), пока админка одноязычная: число должно
 * выглядеть одинаково на экране и в PDF. Когда появится EN-словарь, локаль
 * придёт параметром — сигнатуры уже это позволяют.
 */

const NUMBER = new Intl.NumberFormat('ru-RU');

export function digits(value: number): string {
  return NUMBER.format(Math.round(value));
}

export function usd(value: number): string {
  return `${digits(value)} $`;
}

export function usdPrecise(value: number): string {
  return `$${value.toFixed(4)}`;
}

export function pluralPoints(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'балл';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'балла';
  return 'баллов';
}

export function duration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} с` : `${ms} мс`;
}

export function formatDate(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDay(value: string): string {
  return new Date(value).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
