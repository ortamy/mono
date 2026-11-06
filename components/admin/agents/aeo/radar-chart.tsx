'use client';

/**
 * Профиль AEO по пяти осям — чистый SVG, без chart-библиотек.
 *
 * Recharts в проекте удалён (конфликт `React.createContext` в Next 16 +
 * Turbopack), поэтому радар нарисован руками. Плюсы здесь не только в
 * зависимостях: inline-SVG печатается в PDF без сюрпризов, а `ResponsiveContainer`
 * в `@media print` регулярно схлопывается в ноль.
 *
 * Данные — ровно `AeoAxis[]` из `AeoClientReport`: `you` — балл сайта,
 * `benchmark` — медиана прочитанных конкурентов. `null` означает «не считали»,
 * такого вопроса не было или сайт не прочитан, и рисуется как ноль ТОЛЬКО для
 * формы полигона: подпись честно показывает «—».
 *
 * Скринридер получает не картинку, а перечисление: `aria-label` содержит названия
 * осей, значения и медиану конкурентов — график бесполезен без этой строки.
 */

import type { AeoAxis, AeoAxisId } from '@/lib/admin/aeo/types';
import { cn } from '@/lib/utils';

const WIDTH = 400;
const HEIGHT = 330;
const CENTER_X = 200;
const CENTER_Y = 160;
const RADIUS = 100;
const LABEL_RADIUS = 118;
const RING_STEPS = [0.25, 0.5, 0.75, 1] as const;

/** Короткие подписи: полные названия осей не влезают по бокам. */
const DEFAULT_LABELS: Record<AeoAxisId, string> = {
  readability: 'Читаемость',
  trust: 'Доверие',
  depth: 'Глубина',
  technical: 'Техника',
  mentions: 'Упоминания',
};

interface Point {
  x: number;
  y: number;
}

function angleAt(index: number, total: number): number {
  return -Math.PI / 2 + (index * 2 * Math.PI) / total;
}

function pointAt(index: number, total: number, radius: number): Point {
  const angle = angleAt(index, total);
  return {
    x: CENTER_X + Math.cos(angle) * radius,
    y: CENTER_Y + Math.sin(angle) * radius,
  };
}

function clampScore(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function polygonPoints(axes: readonly AeoAxis[], pick: (axis: AeoAxis) => number | null): string | null {
  const total = axes.length;
  if (total === 0) return null;
  const hasData = axes.some((axis) => pick(axis) !== null);
  if (!hasData) return null;

  return axes
    .map((axis, index) => {
      const score = pick(axis);
      // null → 0 для формы: иначе полигон не замкнуть. Подпись при этом «—»,
      // то есть читатель видит, что точка не измерена.
      const point = pointAt(index, total, (RADIUS * clampScore(score ?? 0)) / 100);
      return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    })
    .join(' ');
}

function ringPoints(total: number, ratio: number): string {
  return Array.from({ length: total }, (_, index) => {
    const point = pointAt(index, total, RADIUS * ratio);
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(' ');
}

function anchorFor(cos: number): 'start' | 'middle' | 'end' {
  if (cos > 0.25) return 'start';
  if (cos < -0.25) return 'end';
  return 'middle';
}

function describe(axes: readonly AeoAxis[], labels: Record<AeoAxisId, string>): string {
  const own = axes
    .map((axis) => {
      const value = axis.you === null ? 'нет данных' : `${axis.you} из 100`;
      return `${labels[axis.id]}: ${value}`;
    })
    .join(', ');

  const benchmark = axes
    .filter((axis) => axis.benchmark !== null)
    .map((axis) => `${labels[axis.id]} ${axis.benchmark}`)
    .join(', ');

  return benchmark.length > 0
    ? `Профиль AEO по пяти осям. ${own}. Медиана конкурентов: ${benchmark}.`
    : `Профиль AEO по пяти осям. ${own}. Конкуренты не прочитаны.`;
}

export interface AeoRadarChartProps {
  axes: readonly AeoAxis[];
  /** Подписи осей; по умолчанию короткие русские. */
  labels?: Partial<Record<AeoAxisId, string>>;
  className?: string;
}

export default function AeoRadarChart({ axes, labels, className }: AeoRadarChartProps) {
  const resolved: Record<AeoAxisId, string> = { ...DEFAULT_LABELS, ...labels };
  const total = axes.length;
  const youPolygon = polygonPoints(axes, (axis) => axis.you);
  const benchmarkPolygon = polygonPoints(axes, (axis) => axis.benchmark);
  const empty = youPolygon === null && benchmarkPolygon === null;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={cn('h-auto w-full max-w-[400px]', className)}
      role="img"
      aria-label={describe(axes, resolved)}
    >
      {/* Сетка: изолинии 25/50/75/100 и спицы от центра. */}
      <g aria-hidden="true">
        {RING_STEPS.map((ratio) => (
          <polygon
            key={ratio}
            points={ringPoints(total, ratio)}
            className="fill-none stroke-agentos-line"
            strokeWidth={1}
          />
        ))}
        {axes.map((axis, index) => {
          const end = pointAt(index, total, RADIUS);
          return (
            <line
              key={axis.id}
              x1={CENTER_X}
              y1={CENTER_Y}
              x2={end.x.toFixed(1)}
              y2={end.y.toFixed(1)}
              className="stroke-agentos-line"
              strokeWidth={1}
            />
          );
        })}
      </g>

      {/* Медиана конкурентов — пунктир без заливки, чтобы не спорить с профилем. */}
      {benchmarkPolygon ? (
        <polygon
          points={benchmarkPolygon}
          className="fill-none stroke-agentos-muted"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          aria-hidden="true"
        />
      ) : null}

      {/* Профиль клиента. */}
      {youPolygon ? (
        <g aria-hidden="true">
          <polygon
            points={youPolygon}
            className="fill-agentos-ink stroke-agentos-ink"
            fillOpacity={0.14}
            strokeWidth={1.75}
            strokeLinejoin="round"
          />
          {axes.map((axis, index) => {
            if (axis.you === null) return null;
            const point = pointAt(index, total, (RADIUS * clampScore(axis.you)) / 100);
            return (
              <circle
                key={axis.id}
                cx={point.x.toFixed(1)}
                cy={point.y.toFixed(1)}
                r={2.75}
                className="fill-agentos-ink"
              />
            );
          })}
        </g>
      ) : null}

      {/* Подписи осей и значения. */}
      <g aria-hidden="true">
        {axes.map((axis, index) => {
          const angle = angleAt(index, total);
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const labelX = CENTER_X + cos * LABEL_RADIUS;
          const labelY = CENTER_Y + sin * LABEL_RADIUS;
          // Верхней оси подпись ставим чуть ниже изолинии, нижним — ниже точки.
          const valueY = labelY + (sin > 0.3 ? 14 : 13);

          return (
            <g key={axis.id}>
              <text
                x={labelX.toFixed(1)}
                y={labelY.toFixed(1)}
                textAnchor={anchorFor(cos)}
                className="fill-agentos-muted text-meta font-medium"
              >
                {resolved[axis.id]}
              </text>
              <text
                x={labelX.toFixed(1)}
                y={valueY.toFixed(1)}
                textAnchor={anchorFor(cos)}
                className="fill-agentos-subtle text-meta tabular-nums"
              >
                {axis.you === null ? '—' : `${axis.you}/100`}
              </text>
            </g>
          );
        })}
      </g>

      {empty ? (
        <text
          x={CENTER_X}
          y={CENTER_Y + 4}
          textAnchor="middle"
          className="fill-agentos-muted text-caption"
        >
          Сайт не прочитан
        </text>
      ) : null}
    </svg>
  );
}
