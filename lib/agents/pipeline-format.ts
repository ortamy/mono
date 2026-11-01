/**
 * Длительности пайплайна: чистый модуль без Node, Supabase и React.
 *
 * Отдельно от `lib/agents/pipeline.ts` намеренно. Тот модуль читает сторы, и
 * клиентский компонент не может импортировать из него значения — только типы,
 * иначе в браузерный бандл уехали бы `node:fs` и service-ключ Supabase. А
 * форматировать медианы нужно именно в браузере, поэтому помощники живут здесь,
 * где нет ни одного импорта.
 */

/** Единицы длительности. Подписи («мс», «мин») — в словаре админки. */
export const PIPELINE_DURATION_UNITS = ['ms', 's', 'min', 'h'] as const;
export type PipelineDurationUnit = (typeof PIPELINE_DURATION_UNITS)[number];

export interface PipelineDuration {
  value: number;
  unit: PipelineDurationUnit;
}

/**
 * Медиана по массиву миллисекунд, округлённая до целого.
 *
 * Отрицательные и нечисловые значения отбрасываются: `enriched_at` раньше
 * `created_at` — не «быстрый проспект», а битые данные, и такая пара не должна
 * тянуть медиану вниз. Пустой массив — `null`, а не ноль.
 */
export function median(values: number[]): number | null {
  const clean = values.filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;

  const middle = Math.floor(clean.length / 2);
  if (clean.length % 2 === 1) return Math.round(clean[middle]);

  return Math.round((clean[middle - 1] + clean[middle]) / 2);
}

/**
 * Миллисекунды в удобную единицу. Единица выбирается по величине, значение
 * никогда не округляется до нуля: «0 мин» читалось бы как «мгновенно».
 */
export function humanizeDuration(ms: number): PipelineDuration {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;

  if (safe < 1_000) return { value: Math.round(safe), unit: 'ms' };
  if (safe < 60_000) return { value: Math.max(1, Math.round(safe / 1_000)), unit: 's' };
  if (safe < 3_600_000) return { value: Math.max(1, Math.round(safe / 60_000)), unit: 'min' };

  return { value: Math.max(1, Math.round(safe / 3_600_000)), unit: 'h' };
}

/**
 * Разница между двумя ISO-метками в миллисекундах.
 *
 * `null`, если любая метка не парсится или вторая раньше первой: такие пары
 * отбрасываются, а не превращаются в отрицательное время.
 */
export function elapsedMs(fromIso: string, toIso: string | null): number | null {
  if (!toIso) return null;

  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;

  return to - from;
}
