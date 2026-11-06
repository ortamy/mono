'use client';

/**
 * Спарклайн балла AEO: чистый SVG, без библиотек (Recharts в проекте нет).
 *
 * Три состояния, и все три честные:
 *   • точек нет        — компонент не рисует ничего (вызывающий уже молчит);
 *   • одна точка       — бейдж «Первый аудит»: линия из одной точки — обман;
 *   • две и больше     — линия, точки и подписи первой/последней даты.
 *
 * Цвет — это направление, а не бренд: рост `agentos-up`, падение
 * `agentos-down`, без изменений `agentos-muted`. Используется `text-*`-токен +
 * `currentColor`, поэтому линия и точки всегда одного цвета и переключаются
 * вместе с темой.
 *
 * Шкала по Y — не 0–100, а диапазон вокруг значений (±8): на спарклайне
 * 58→61 при фиксированных 100 выглядело бы плоской линией. Компенсация —
 * `aria-label` со всеми датами и баллами: скринридер получает цифры, а не
 * «картинку».
 */

import type { AeoHistoryPoint } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

const WIDTH = 220;
const HEIGHT = 56;
const PAD_X = 8;
const PAD_TOP = 8;
const PAD_BOTTOM = 6;

function dayLabel(date: string): string {
  // `YYYY-MM-DD` → `DD.MM` без Date: не хочется сдвигать дату таймзоной.
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

function trendOf(points: readonly AeoHistoryPoint[]): 'up' | 'down' | 'flat' {
  const first = points[0].score;
  const last = points[points.length - 1].score;
  if (last > first) return 'up';
  if (last < first) return 'down';
  return 'flat';
}

const TREND_CLASS: Record<'up' | 'down' | 'flat', string> = {
  up: 'text-agentos-up',
  down: 'text-agentos-down',
  flat: 'text-agentos-muted',
};

const TREND_WORD: Record<'up' | 'down' | 'flat', string> = {
  up: 'рост',
  down: 'снижение',
  flat: 'без изменений',
};

export interface AeoScoreTrendProps {
  points: readonly AeoHistoryPoint[];
  className?: string;
}

export default function AeoScoreTrend({ points, className }: AeoScoreTrendProps) {
  if (points.length === 0) return null;

  if (points.length === 1) {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-meta text-agentos-muted',
          className,
        )}
      >
        Первый аудит
      </span>
    );
  }

  const scores = points.map((point) => point.score);
  const trend = trendOf(points);
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const low = Math.max(0, min - 8);
  const high = Math.min(100, max + 8);
  const span = Math.max(1, high - low);

  const x = (index: number): number =>
    PAD_X + (index * (WIDTH - PAD_X * 2)) / (points.length - 1);
  const y = (score: number): number =>
    PAD_TOP + (1 - (score - low) / span) * (HEIGHT - PAD_TOP - PAD_BOTTOM);

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.score).toFixed(1)}`)
    .join(' ');

  const ariaLabel = `Динамика балла: ${points
    .map((point) => `${dayLabel(point.date)} — ${point.score}`)
    .join(', ')}. Итог: ${TREND_WORD[trend]} за период.`;

  return (
    <figure className={cn('min-w-0', className)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={cn('h-auto w-full', TREND_CLASS[trend])}
        role="img"
        aria-label={ariaLabel}
        fill="none"
      >
        {/* Базовая линия — не ось значений, а «пол» графика: держит взгляд. */}
        <line
          x1={PAD_X}
          y1={HEIGHT - PAD_BOTTOM}
          x2={WIDTH - PAD_X}
          y2={HEIGHT - PAD_BOTTOM}
          className="stroke-agentos-line"
          strokeWidth={1}
          aria-hidden="true"
        />
        <path
          d={path}
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          aria-hidden="true"
        />
        {points.map((point, index) => (
          <circle
            key={`${point.date}-${index}`}
            cx={x(index).toFixed(1)}
            cy={y(point.score).toFixed(1)}
            r={index === points.length - 1 ? 2.75 : 1.75}
            fill="currentColor"
            aria-hidden="true"
          />
        ))}
      </svg>

      <figcaption className="mt-1 flex justify-between font-mono text-meta tabular-nums text-agentos-subtle">
        <span>{dayLabel(points[0].date)}</span>
        <span>{dayLabel(points[points.length - 1].date)}</span>
      </figcaption>
    </figure>
  );
}
