import { NextResponse, type NextRequest } from 'next/server';

import { adminRequestLogin } from '@/lib/admin/auth';
import { getGraphRun, type GraphRun } from '@/lib/agents/graph/store';

/**
 * GET /api/admin/graph/runs/[id]/stream — SSE-поток прогона.
 *
 * polling в браузере заменяем потоком, но источник истины остаётся в БД:
 * движок пишет `agent_graph_runs` после каждого перехода, поэтому SSE-роут
 * опрашивает стор и отправляет только изменения. Это работает и на нескольких
 * инстансах, в отличие от in-process EventEmitter.
 *
 * Полный `state_json` в поток не кладём: он до 256 КБ, а инспектору он нужен
 * только при открытии Drawer. Событие `snapshot` отдаёт историю один раз,
 * `delta` — только новые записи; полный снимок клиент берёт из
 * `GET /api/admin/graph/runs/[id]`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Ритм опроса: 80 тактов по 700 мс ≈ 56 с, дальше EventSource переподключится. */
const TICK_MS = 700;
const MAX_TICKS = 80;
/** Комментарий-пинг, чтобы прокси не закрыли соединение по тишине. */
const HEARTBEAT_MS = 15_000;
/** Не больше восьми одновременных потоков на процесс. */
const MAX_STREAMS = 8;

const liveStreams = new Set<string>();

type Params = { params: Promise<{ id: string }> };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTerminal(status: string): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/** Лёгкий снимок без `state`: его инспектор запросит отдельно. */
function summary(run: GraphRun) {
  return {
    id: run.id,
    graphId: run.graphId,
    status: run.status,
    currentNodeId: run.currentNodeId,
    pendingInterrupt: run.pendingInterrupt,
    error: run.error,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    historyCount: run.history.length,
  };
}

function streamKey(run: GraphRun): string {
  return `${run.updatedAt}:${run.status}:${run.currentNodeId ?? ''}:${run.history.length}`;
}

export async function GET(request: NextRequest, { params }: Params) {
  // Литерал `adminRequestLogin` обязателен: по нему статический тест
  // `tests/admin-routes-guard.test.mts` находит защиту во всех роутах админки.
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  if (liveStreams.size >= MAX_STREAMS) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много открытых потоков графа' },
      { status: 429 },
    );
  }

  const { id } = await params;

  let initial: GraphRun | null;
  try {
    initial = await getGraphRun(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось прочитать прогон';
    console.error('[api/admin/graph/runs/:id/stream] read failed:', message.slice(0, 300));
    return NextResponse.json({ ok: false, error: 'Снимок недоступен' }, { status: 500 });
  }

  if (!initial) {
    return NextResponse.json({ ok: false, error: 'Прогон графа не найден' }, { status: 404 });
  }

  const encoder = new TextEncoder();
  const streamId = `graph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
          // Поток уже закрыт потребителем — нормальный выход.
        }
      };

      // `retry` говорит EventSource, через сколько переподключаться после
      // штатного закрытия на `maxDuration`.
      write('retry: 2000\n\n');
      heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
      request.signal.addEventListener('abort', finish);

      void (async () => {
        let current = initial as GraphRun;
        let lastKey = streamKey(current);
        let lastHistory = current.history.length;

        send('snapshot', { run: summary(current), history: current.history });

        if (isTerminal(current.status)) {
          send('done', { run: summary(current) });
          finish();
          return;
        }

        for (let tick = 0; tick < MAX_TICKS && !closed; tick += 1) {
          await sleep(TICK_MS);
          if (closed) break;

          let fresh: GraphRun | null;
          try {
            fresh = await getGraphRun(id);
          } catch (error) {
            const message = error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
            console.warn('[api/admin/graph/runs/:id/stream] poll failed:', message);
            send('error', { message: 'Поток недоступен. Переподключитесь.' });
            finish();
            return;
          }

          if (!fresh) {
            send('error', { message: 'Прогон графа не найден' });
            finish();
            return;
          }

          const key = streamKey(fresh);
          if (key !== lastKey) {
            const added = fresh.history.slice(lastHistory);
            lastKey = key;
            lastHistory = fresh.history.length;
            send('delta', { run: summary(fresh), added });

            if (isTerminal(fresh.status)) {
              send('done', { run: summary(fresh) });
              finish();
              return;
            }
          }
        }

        finish();
      })().catch((error: unknown) => {
        console.warn(
          '[api/admin/graph/runs/:id/stream] loop failed:',
          error instanceof Error ? error.message.slice(0, 200) : 'unknown error',
        );
        send('error', { message: 'Поток недоступен. Переподключитесь.' });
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
