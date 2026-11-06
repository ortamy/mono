'use client';

/**
 * Индикатор работы агента — обёртка над `thinking-orbs`.
 *
 * Библиотека рисует точки на 2D-canvas и сама держит три вещи, которые легко
 * потерять в ручной обёртке:
 *   • тему — `theme="auto"` читает `data-theme` на `<html>` и следит за
 *     переключателем через `MutationObserver` (в mono тема живёт именно там,
 *     `lib/theme.ts`), поэтому в админке не нужны ни тёмные варианты, ни HEX;
 *   • `prefers-reduced-motion` — вместо анимации рисуется статичный кадр;
 *   • паузу вне вьюпорта и в скрытой вкладке (общий клок на все инстансы).
 *
 * Наружу пробрасываются только размер, скорость и пауза. Подпись обязательна:
 * дефолтные `aria-label` библиотеки английские («Searching…»), а админка
 * русская и английская. Рядом с текстом статуса орб декоративен — `decorative`
 * ставит `aria-hidden`, чтобы скринридер не читал одно и то же дважды.
 */

import { ThinkingOrb as Orb } from 'thinking-orbs';
import type { OrbSize, OrbState } from 'thinking-orbs';

import { cn } from '@/lib/utils';

export type { OrbSize, OrbState };

export interface ThinkingOrbProps {
  /** Что делает агент: `working`, `searching`, `solving`. */
  state: OrbState;
  /** Готовый пресет библиотеки: 64 — экран загрузки, 20 — инлайн. */
  size?: OrbSize;
  /** Множитель скорости поверх встроенной в пресет. */
  speed?: number;
  /** Замереть на текущем кадре. */
  paused?: boolean;
  /** Подпись для скринридера на языке интерфейса. */
  label: string;
  /** Рядом уже есть текст статуса — орб не дублируется в дереве доступности. */
  decorative?: boolean;
  className?: string;
}

export function ThinkingOrb({
  state,
  size,
  speed,
  paused,
  label,
  decorative = false,
  className,
}: ThinkingOrbProps) {
  return (
    <Orb
      state={state}
      size={size}
      speed={speed}
      paused={paused}
      className={cn('shrink-0', className)}
      aria-label={label}
      aria-hidden={decorative || undefined}
    />
  );
}
