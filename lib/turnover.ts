/**
 * Единый источник правды по диапазонам оборота.
 *
 * Раньше лендинг и API держали диапазоны каждый в своём файле, и значения не
 * совпадали: форма отдавала '1M-3M' / '3M-10M', а карта экономии в API ждала
 * '1-3M' / '3-10M'. Лиды с самым частым оборотом молча получали savings = 0.
 * Теперь и подписи select, и расчёт берутся отсюда.
 */

import type { AgentsLang } from '@/lib/locale';

export interface TurnoverBand {
  /** Ключ диапазона: он же value в select и одновременно ключ расчёта. */
  value: string;
  /** Подпись для выпадающего списка формы. */
  label: string;
  /** Оценка годовой экономии на своём магазине, USD. */
  savings: number;
}

const TURNOVER_LABELS_EN: Record<string, string> = {
  '100-500k': '$1k–$5k / mo',
  '500k-1M': '$5k–$11k / mo',
  '1-3M': '$11k–$33k / mo',
  '3-10M': '$33k–$111k / mo',
  '10M+': '$111k+ / mo',
};

export const TURNOVER_BANDS: TurnoverBand[] = [
  { value: '100-500k', label: '$1,000 — $5,000/мес', savings: 3_300 },
  { value: '500k-1M', label: '$5,000 — $11,000/мес', savings: 10_000 },
  { value: '1-3M', label: '$11,000 — $33,000/мес', savings: 26_700 },
  { value: '3-10M', label: '$33,000 — $111,000/мес', savings: 86_700 },
  { value: '10M+', label: 'больше $111,000/мес', savings: 200_000 },
];

const BY_VALUE = new Map(TURNOVER_BANDS.map((band) => [band.value, band]));

/** Годовая экономия по диапазону; 0 для неизвестного значения. */
export function savingsForBand(turnover: string): number {
  return BY_VALUE.get(turnover)?.savings ?? 0;
}

/** Человекочитаемая подпись диапазона для уведомления в Telegram. */
export function turnoverLabel(turnover: string): string {
  return BY_VALUE.get(turnover)?.label ?? turnover;
}

export function turnoverBands(lang: AgentsLang = 'ru'): TurnoverBand[] {
  if (lang !== 'en') return TURNOVER_BANDS;
  return TURNOVER_BANDS.map((band) => ({
    ...band,
    label: TURNOVER_LABELS_EN[band.value] ?? band.label,
  }));
}