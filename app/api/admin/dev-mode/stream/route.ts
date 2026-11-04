import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import type { DevLogEntry, DevSessionStatus, DevStatusSnapshot, DevStreamSource } from '@/lib/admin/dev-mode';
import { getDevSessionControl, reconcileDevSession } from '@/lib/admin/dev-mode-session';
import {
  DEV_DEMO_TIMELINE,
  demoSnapshot,
  demoStepAt,
  devProposalVersion,
  listDevProposals,
} from '@/lib/admin/dev-mode-store';
import { getOrchestratorSession, listAgents, listOrchestratorSessions } from '@/lib/agents/store';
import type { OrchestratorSession } from '@/lib/agents/types';

/**
 * GET /api/admin/dev-mode/stream — SSE-поток Developer Mode.
 *
 * Почему SSE, а не WebSocket: поток односторонний (сервер → лист), а EventSource
 * переподключается сам. В проекте до этого среза realtime не было вовсе —
 * оркестратор опрашивал статус раз в две секунды, — поэтому поток сделан
 * аддитивным: клиент умеет откатиться к опросу, если соединение не живёт.
 *
 * Что честно может отдать сервер:
 *   • `status`    — снимок сессии оркестратора (`status`, `currentStep`, `totalSteps`);
 *   • `log`       — строка, выведенная из реального события (шаг завершился);
 *   • `proposals` — список предложений правок из dev-mode-стора.
 * Отдельного журнала действий агентов в базе нет, поэтому в живом режиме
 * строки потока — это производные от шагов, а не выдуманный текст. Если живой
 * сессии нет, включается демо-сценарий, и каждое событие помечено `source:
 * 'demo'` — UI обязан показать бейдж.
 *
 * Проверка сессии стоит ДО открытия потока: иначе заголовки ответа уже ушли бы,
 * и отказать было бы нечем. Литерал `adminRequestLogin` обязателен — по нему
 * `tests/admin-routes-guard.test.mts` находит защиту во всех роутах админки.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Ритм потока: 40 тактов по 1.2 с ≈ 48 с, дальше EventSource переподключится. */
const TICK_MS = 1200;
const MAX_TICKS = 40;
/**
 * Не больше шести одновременных потоков на процесс: это инструмент, а не шина.
 * Свёрнутая пилюля держит поток постоянно, поэтому лимит поднят с трёх: админ
 * с четырьмя открытыми вкладками не должен получать 429 на четвёртой.
 */
const MAX_STREAMS = 6;
/** Комментарий-пинг, чтобы прокси и браузер не закрыли соединение по тишине. */
const HEARTBEAT_MS = 5000;
/** Такты, после которых шлём `status` в демо-режиме. */
const DEMO_STATUS_EVERY = 2;

const liveStreams = new Set<string>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function realSnapshot(session: OrchestratorSession, agentNames: string[]): DevStatusSnapshot {
  const steps = session.plan.steps.map((step, index) => {
    const result = session.results[index];
    const state = result
      ? result.status === 'success'
        ? ('done' as const)
        : ('failed' as const)
      : index === session.currentStep && session.status === 'executing'
        ? ('running' as const)
        : ('pending' as const);

    return { agent: step.agentName, task: step.task.slice(0, 140), state };
  });

  return {
    source: 'real',
    status: session.status as DevSessionStatus,
    currentStep: session.currentStep,
    totalSteps: session.plan.steps.length,
    agentNames,
    sessionId: session.id,
    updatedAt: new Date().toISOString(),
    steps,
    // Контроль исполнения живёт отдельно от статуса сессии; снимок всегда
    // приносит его, чтобы капсула и модалка говорили одно и то же.
    control: reconcileDevSession(session.id, session.currentStep, session.plan.steps.length),
  };
}

function demoScreenshot(tick: number, agentNames: string[]): DevStatusSnapshot {
  const demo = demoSnapshot(tick);
  // Демо-шаги строим из того же сценария, что и лог: выдуманных ролей нет.
  const steps = DEV_DEMO_TIMELINE.map((step, index) => ({
    agent: step.agent,
    task: step.text,
    state:
      index < demo.currentStep
        ? ('done' as const)
        : index === demo.currentStep
          ? ('running' as const)
          : ('pending' as const),
  }));

  return {
    source: demo.source,
    status: demo.status,
    currentStep: demo.currentStep,
    totalSteps: demo.totalSteps,
    agentNames,
    sessionId: null,
    updatedAt: new Date().toISOString(),
    steps,
    control: getDevSessionControl(),
  };
}

function isRunning(status: string): boolean {
  return status === 'planning' || status === 'approved' || status === 'executing';
}

/** Живая сессия: сначала явный `sessionId`, иначе последняя исполняемая. */
async function resolveSession(sessionId: string | null): Promise<OrchestratorSession | null> {
  try {
    if (sessionId) {
      const requested = await getOrchestratorSession(sessionId);
      if (requested) return requested;
    }

    const [latest] = await listOrchestratorSessions(1);
    if (latest && isRunning(latest.status)) return latest;
    return null;
  } catch (error) {
    // Стор может быть недоступен (нет Supabase и файлового fallback) — это не
    // повод рвать поток: лист должен открыться и показать демо-сценарий.
    console.warn(
      '[api/admin/dev-mode/stream] session lookup failed:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown error',
    );
    return null;
  }
}

/** Имена агентов для шапки и для строк потока. Ошибка стора не критична. */
async function resolveAgentNames(): Promise<{ names: string[]; byId: Map<string, string> }> {
  try {
    const agents = await listAgents();
    const byId = new Map(agents.map((agent) => [agent.id, agent.name]));
    return { names: agents.slice(0, 6).map((agent) => agent.name), byId };
  } catch {
    return { names: [], byId: new Map<string, string>() };
  }
}

function firstLine(text: string, limit = 160): string {
  const line = text.split('\n').map((part) => part.trim()).find((part) => part.length > 0) ?? '';
  return line.length > limit ? `${line.slice(0, limit)}…` : line;
}

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  if (liveStreams.size >= MAX_STREAMS) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много открытых потоков Developer Mode' },
      { status: 429 },
    );
  }

  const requestedSession = request.nextUrl.searchParams.get('sessionId');
  const sessionId =
    requestedSession && /^[a-z0-9-]{8,64}$/i.test(requestedSession) ? requestedSession : null;

  const encoder = new TextEncoder();
  const streamId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  liveStreams.add(streamId);

  let closed = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Клиент ушёл между enqueue и закрытием — просто перестаём писать.
          closed = true;
        }
      };

      const send = (event: string, data: unknown) => {
        write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const cleanup = () => {
        liveStreams.delete(streamId);
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
      };

      const finish = () => {
        const wasClosed = closed;
        closed = true;
        cleanup();
        if (wasClosed) return;
        try {
          controller.close();
        } catch {
          // Уже закрыт потребителем — это нормальный выход.
        }
      };

      heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
      request.signal.addEventListener('abort', finish);

      void (async () => {
        const session = await resolveSession(sessionId);
        const source: DevStreamSource = session ? 'real' : 'demo';
        const { names, byId } = await resolveAgentNames();

        // `state_change` шлём только при смене состояния: пауза приходит
        // отдельным событием, чтобы UI не выводил её из статуса сессии.
        let lastControlKey = '';
        const sendSnapshot = (snapshot: DevStatusSnapshot) => {
          send('status', snapshot);
          const control = snapshot.control;
          if (!control) return;
          const key = `${control.state}:${control.sessionId ?? ''}`;
          if (key !== lastControlKey) {
            lastControlKey = key;
            send('state_change', control);
          }
        };

        sendSnapshot(session ? realSnapshot(session, names) : demoScreenshot(0, names));

        let lastProposalVersion = devProposalVersion();
        send('proposals', listDevProposals());

        let lastKey = session
          ? `${session.status}:${session.currentStep}:${session.results.length}`
          : '';
        let lastResults = session?.results.length ?? 0;

        for (let tick = 1; tick <= MAX_TICKS && !closed; tick += 1) {
          await sleep(TICK_MS);
          if (closed) break;

          if (source === 'real' && session) {
            const fresh = await getOrchestratorSession(session.id).catch(() => null);
            if (fresh) {
              const key = `${fresh.status}:${fresh.currentStep}:${fresh.results.length}`;
              if (key !== lastKey) {
                lastKey = key;
                sendSnapshot(realSnapshot(fresh, names));

                const nextResults = fresh.results.slice(lastResults);
                lastResults = fresh.results.length;
                for (const result of nextResults) {
                  const entry: DevLogEntry = {
                    id: `${fresh.id}-${result.agentId}-${lastResults}-${tick}`,
                    at: new Date().toISOString(),
                    agent: byId.get(result.agentId) ?? 'Агент',
                    text:
                      result.status === 'success'
                        ? firstLine(result.report) || 'Шаг завершён.'
                        : `Шаг не удался: ${firstLine(result.error ?? 'без описания', 120)}`,
                    kind: result.status === 'success' ? 'step' : 'info',
                    source: 'real',
                  };
                  send('log', entry);
                }
              }

              if (!isRunning(fresh.status) && fresh.results.length >= fresh.plan.steps.length) {
                finish();
                return;
              }
            }
          } else {
            const step = demoStepAt(tick);
            send('log', {
              id: `demo-${Date.now().toString(36)}-${tick}`,
              at: new Date().toISOString(),
              agent: step.agent,
              text: step.text,
              kind: step.kind,
              source: 'demo',
            } satisfies DevLogEntry);

            if (tick % DEMO_STATUS_EVERY === 0) sendSnapshot(demoScreenshot(tick, names));
          }

          if (devProposalVersion() !== lastProposalVersion) {
            lastProposalVersion = devProposalVersion();
            send('proposals', listDevProposals());
          }
        }

        finish();
      })().catch((error: unknown) => {
        console.warn(
          '[api/admin/dev-mode/stream] loop failed:',
          error instanceof Error ? error.message.slice(0, 200) : 'unknown error',
        );
        send('error', { message: 'Поток недоступен. Повторите открытие.' });
        finish();
      });
    },
    cancel() {
      closed = true;
      liveStreams.delete(streamId);
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate',
      connection: 'keep-alive',
      // Render/Nginx буферизуют ответ иначе — поток «замирает» до закрытия.
      'x-accel-buffering': 'no',
      'content-encoding': 'identity',
    },
  });
}
