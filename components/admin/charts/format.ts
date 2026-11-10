import type { Language } from '@/lib/i18n';

/**
 * Мелочи для трёх графиков: подпись товара, «красивый» верх оси и цвет сегмента.
 *
 * Модуль изоморфный и без состояния: его импортируют клиентские графики, тест
 * может проверить `niceCeil` без рендера.
 */

/**
 * Подпись товара на текущем языке. Приоритет: локализованное имя из
 * `marketplace_products.copy` → slug. Пустая строка не показывается: лучше slug,
 * чем пустая строка в списке.
 */
export function productLabel(
  row: { nameRu: string | null; nameEn: string | null; slug: string },
  lang: Language,
): string {
  const preferred = lang === 'en' ? row.nameEn : row.nameRu;
  const fallback = lang === 'en' ? row.nameRu : row.nameEn;
  return preferred ?? fallback ?? row.slug;
}

/**
 * Верх оси: «красивое» число ≥ значения. Ось с тиками $0 / $620 / $1 240
 * читается хуже, чем $0 / $1 000 / $2 000, а скачущий максимум заставляет бары
 * «дёргаться» между пересчётами.
 */
export function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = Math.pow(10, exponent);
  const fraction = value / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

/**
 * Монохромный рэмп сегментов доната. Токены `--chart-1…5` уже описаны в
 * `components/ui/tokens.css:422-426` как ink → graphite → subtle → faint → line.
 * Новых цветов не вводим: за пределами рэмпа — `line`.
 */
const CHART_RAMP = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
] as const;

export function chartSegmentColor(index: number): string {
  return CHART_RAMP[index] ?? 'var(--agentos-line)';
}
