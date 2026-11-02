'use client';

import { useSyncExternalStore } from 'react';

/**
 * Общие часы кабинета с шагом в минуту.
 *
 * Зачем не `useState` + `setInterval` в панели: очередь держит до 100 карточек,
 * и одно состояние «сейчас» на весь список перерисовывало бы его целиком
 * каждую минуту. Здесь тик один на всё приложение, а подписаны на него только
 * маленькие индикаторы (`DraftTiming`), поэтому перерисовываются они, а не
 * Battle Card с текстом черновика.
 *
 * `useSyncExternalStore` — не украшение: это тот же приём, что в
 * `lib/education-progress.ts` и `components/theme-toggle.tsx`. Он даёт
 * стабильный снимок между рендерами (снимок — число, а не объект), поэтому
 * React не уходит в цикл «снимок изменился».
 *
 * Снимок — момент времени, округлённый до минуты, в миллисекундах. `0` —
 * «часы ещё не пошли»: сервер и гидратация получают `0`, и индикаторы до
 * первых тиков не рисуются (панель всё равно сначала показывает загрузку).
 */

const MINUTE_MS = 60_000;

const listeners = new Set<() => void>();

/** Номер минуты от эпохи: по нему видно, сменилась ли минута. */
let minuteIndex = Math.floor(Date.now() / MINUTE_MS);

let timer: number | null = null;

function tick(): void {
  // В скрытой вкладке браузер и так душит таймеры, а лишняя работа там не
  // нужна: при возврате `visibilitychange` догонит время одним тиком.
  if (document.visibilityState === 'hidden') return;

  const next = Math.floor(Date.now() / MINUTE_MS);
  if (next === minuteIndex) return;

  minuteIndex = next;
  // `forEach`, а не `for…of`: tsconfig целится в ES5 без `downlevelIteration`.
  listeners.forEach((listener) => listener());
}

function handleVisibilityChange(): void {
  tick();
}

export function subscribeToMinute(listener: () => void): () => void {
  listeners.add(listener);

  if (listeners.size === 1) {
    // Между первым рендером и подпиской минута могла смениться: снимок
    // пересчитывается, иначе индикатор показывал бы старое «сейчас».
    minuteIndex = Math.floor(Date.now() / MINUTE_MS);
    timer = window.setInterval(tick, MINUTE_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;

    if (timer !== null) window.clearInterval(timer);
    timer = null;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}

/** Снимок в миллисекундах, округлённый до минуты; `0` — время неизвестно. */
export function getMinuteSnapshot(): number {
  return minuteIndex * MINUTE_MS;
}

export function getMinuteServerSnapshot(): number {
  return 0;
}

/** «Сейчас» с шагом в минуту. Один тик на всё приложение. */
export function useMinuteClock(): number {
  return useSyncExternalStore(subscribeToMinute, getMinuteSnapshot, getMinuteServerSnapshot);
}
