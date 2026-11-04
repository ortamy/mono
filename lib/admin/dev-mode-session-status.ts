/**
 * Снимок контроля Developer Mode для фронтенда.
 *
 * Отдельный GET, а не SSE: капсула по умолчанию на паузе и поток не открывает,
 * но обязана знать, что пайплайн уже идёт (запущен из вкладки «Агенты»), иначе
 * она врала бы про PAUSED. Здесь же «примирение»: если контроль пуст, а сессия
 * `executing` — отдаём RUNNING; если сессия завершилась, а контроль завис —
 * возвращаем IDLE.
 */

import { listOrchestratorSessions } from '@/lib/agents/store';
import type { OrchestratorSessionStatus } from '@/lib/agents/types';

import { finishDevSession, getDevSessionControl, reconcileDevSession } from './dev-mode-session';
import type { DevSessionControlSnapshot } from './dev-mode';

export interface DevSessionStatusPayload {
  control: DevSessionControlSnapshot;
  /** Статус последней сессии оркестратора — нужен умному Play. */
  sessionStatus: OrchestratorSessionStatus | null;
}

export async function readDevSessionStatus(): Promise<DevSessionStatusPayload> {
  let sessionStatus: OrchestratorSessionStatus | null = null;
  const control = getDevSessionControl();

  try {
    const sessions = await listOrchestratorSessions(1);
    const latest = sessions[0];
    if (!latest) return { control: getDevSessionControl(), sessionStatus: null };

    sessionStatus = latest.status;

    if (latest.status === 'executing') {
      return {
        control: reconcileDevSession(latest.id, latest.currentStep, latest.plan.steps.length),
        sessionStatus,
      };
    }

    // Сессия уже завершилась, а контроль всё ещё RUNNING/PAUSING — процесс
    // перезапустили или цикл упал, не успев позвать finishDevSession.
    if (
      control.sessionId === latest.id &&
      (control.state === 'RUNNING' || control.state === 'PAUSING')
    ) {
      finishDevSession('IDLE');
      return { control: getDevSessionControl(), sessionStatus };
    }
  } catch (error) {
    console.warn(
      '[dev-mode-session-status] session read failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }

  return { control: getDevSessionControl(), sessionStatus };
}
