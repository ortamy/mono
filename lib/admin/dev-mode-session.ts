/**
 * Контроль исполнения Developer Mode: пауза, продолжение, стоп.
 *
 * Почему отдельный слой, а не статусы `orchestrator_sessions`: в таблице CHECK
 * перечисляет семь значений (миграция 031), и новые `PAUSING/PAUSED/STOPPED`
 * туда не записать без DDL — а миграции в этом репозитории применяет человек.
 * Поэтому контроль живёт отдельно: в памяти процесса (источник истины) плюс
 * небольшой JSON-файл, чтобы после перезапуска было видно, на чём остановились.
 *
 * Ограничения честные:
 *   • пауза и стоп срабатывают МЕЖДУ шагами: текущий вызов модели (до 240 с)
 *     не прерывается — UI обязан писать «остановится после шага»;
 *   • ожидание resume живёт в промисах этого процесса; если процесс перезапущен,
 *     `gate` уже никто не ждёт, и resume-роут поднимает цикл заново
 *     (`runOrchestratorSteps` продолжит с `results.length`).
 *
 * Модуль серверный: `node:fs`. Клиент получает только типы из `./dev-mode`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { DevSessionControlSnapshot, DevSessionState } from './dev-mode';

const STORE_PATH =
  process.env.MONO_DEV_SESSION_STORE || join(process.cwd(), 'data', 'dev-mode-session.json');

const MAX_STEPS = 8;

interface Control extends DevSessionControlSnapshot {}

const idle = (): Control => ({
  state: 'IDLE',
  sessionId: null,
  currentStep: 0,
  totalSteps: 0,
  updatedAt: new Date().toISOString(),
});

let control: Control = idle();
let hydrated = false;

/** Ожидание resume для конкретной сессии: одно на процесс. */
const waiters = new Map<string, { resolve: () => void }>();

function readFromDisk(): Control {
  try {
    if (!existsSync(STORE_PATH)) return idle();
    const parsed = JSON.parse(readFileSync(STORE_PATH, 'utf8')) as Partial<Control>;
    if (typeof parsed.state !== 'string') return idle();
    return {
      state: parsed.state as DevSessionState,
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
      currentStep: Number.isFinite(parsed.currentStep) ? Number(parsed.currentStep) : 0,
      totalSteps: Number.isFinite(parsed.totalSteps) ? Number(parsed.totalSteps) : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return idle();
  }
}

function persist(next: Control): void {
  try {
    mkdirSync(dirname(STORE_PATH), { recursive: true });
    writeFileSync(STORE_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  } catch (error) {
    console.warn(
      '[dev-mode-session] persist failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }
}

function ensureHydrated(): void {
  if (hydrated) return;
  hydrated = true;
  control = readFromDisk();
}

function setControl(patch: Partial<Control>): Control {
  ensureHydrated();
  control = { ...control, ...patch, updatedAt: new Date().toISOString() };
  persist(control);
  return control;
}

/** Текущее состояние контроля (без побочных эффектов). */
export function getDevSessionControl(): DevSessionControlSnapshot {
  ensureHydrated();
  return { ...control };
}

/**
 * «Примирение» после перезапуска: если контроль пуст, а сессия исполняется —
 * показываем RUNNING, как требуют правила. Иначе UI врал бы про паузу.
 */
export function reconcileDevSession(
  sessionId: string | null,
  currentStep: number,
  totalSteps: number,
): DevSessionControlSnapshot {
  ensureHydrated();
  if (!sessionId) return { ...control };
  if (control.sessionId === sessionId) return { ...control, currentStep, totalSteps };

  return setControl({
    state: 'RUNNING',
    sessionId,
    currentStep,
    totalSteps: Math.min(totalSteps, MAX_STEPS),
  });
}

/** Старт нового исполнения: вызывается роутом одобрения плана. */
export function beginDevSession(sessionId: string, totalSteps: number): DevSessionControlSnapshot {
  waiters.clear();
  return setControl({
    state: 'RUNNING',
    sessionId,
    currentStep: 0,
    totalSteps: Math.min(totalSteps, MAX_STEPS),
  });
}

/** Прогресс после шага — чтобы капсула показывала актуальный счётчик. */
export function noteDevSessionProgress(
  sessionId: string,
  currentStep: number,
  totalSteps: number,
): void {
  ensureHydrated();
  if (control.sessionId !== sessionId) return;
  setControl({ currentStep, totalSteps: Math.min(totalSteps, MAX_STEPS) });
}

export type DevSessionErrorCode = 'NO_SESSION' | 'BAD_STATE' | 'CONFLICT';

export interface DevSessionAction {
  ok: boolean;
  control: DevSessionControlSnapshot;
  code?: DevSessionErrorCode;
  /** true, если пауза действительно кого-то ждала (иначе цикл поднимут заново). */
  waiting?: boolean;
}

/** Пауза: RUNNING → PAUSING (цикл поставит PAUSED сам на ближайшей границе). */
export function requestDevSessionPause(): DevSessionAction {
  ensureHydrated();
  if (control.state === 'IDLE' || control.state === 'STOPPED' || control.state === 'ERROR' || !control.sessionId) {
    return { ok: false, code: 'NO_SESSION', control: getDevSessionControl() };
  }
  if (control.state === 'PAUSING' || control.state === 'PAUSED') {
    return { ok: true, control: getDevSessionControl() };
  }
  return { ok: true, control: setControl({ state: 'PAUSING' }) };
}

/**
 * Продолжение: PAUSED/PAUSING → RUNNING и будим ожидающий gate.
 * `waiting=false` означает, что ждать некого (процесс перезапускался) — роут
 * должен поднять цикл заново.
 */
export function requestDevSessionResume(): DevSessionAction {
  ensureHydrated();
  if (!control.sessionId) {
    return { ok: false, code: 'NO_SESSION', control: getDevSessionControl() };
  }
  if (control.state === 'RUNNING') {
    return { ok: true, control: getDevSessionControl() };
  }
  if (control.state === 'STOPPED' || control.state === 'ERROR' || control.state === 'IDLE') {
    return { ok: false, code: 'BAD_STATE', control: getDevSessionControl() };
  }

  const waiter = waiters.get(control.sessionId);
  waiters.delete(control.sessionId);
  const next = setControl({ state: 'RUNNING' });
  waiter?.resolve();
  return { ok: true, control: next, waiting: Boolean(waiter) };
}

/** Стоп: терминален для текущего запуска, будит ожидание. */
export function requestDevSessionStop(): DevSessionAction {
  ensureHydrated();
  if (!control.sessionId) {
    return { ok: false, code: 'NO_SESSION', control: getDevSessionControl() };
  }
  if (control.state === 'STOPPED') {
    return { ok: true, control: getDevSessionControl() };
  }

  const waiter = waiters.get(control.sessionId);
  waiters.delete(control.sessionId);
  const next = setControl({ state: 'STOPPED' });
  waiter?.resolve();
  return { ok: true, control: next, waiting: Boolean(waiter) };
}

/** Нет активного контроля — например, процесс перезапустился. */
export function resetDevSessionControl(): void {
  waiters.clear();
  setControl(idle());
}

/** Завершение цикла: успех → IDLE, ошибка → ERROR (STOPPED ставит `stop`). */
export function finishDevSession(state: 'IDLE' | 'ERROR'): void {
  ensureHydrated();
  waiters.clear();
  setControl({ state, sessionId: null, currentStep: control.currentStep });
}

/**
 * Точка синхронизации перед запуском следующего шага.
 *
 * Возвращает `stop`, если пришёл стоп (или контроль принадлежит другому запуску),
 * иначе ждёт, пока пауза снята. Никаких таймаутов: ждать человека можно сколько
 * угодно, а рестарт процесса лечится `resume`-роутом.
 */
export async function devSessionGate(sessionId: string): Promise<'continue' | 'stop'> {
  ensureHydrated();

  for (;;) {
    if (control.sessionId && control.sessionId !== sessionId) return 'stop';
    if (control.state === 'STOPPED') return 'stop';
    if (control.state === 'PAUSING') {
      setControl({ state: 'PAUSED' });
    }
    if (control.state === 'PAUSED') {
      await new Promise<void>((resolve) => {
        waiters.set(sessionId, { resolve });
      });
      continue;
    }
    return 'continue';
  }
}
