import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { crawlerBriefSchema } from '@/lib/agents/briefs';
import * as store from '@/lib/agents/store';
import { CRAWLER_SLUG } from '@/lib/agents/types';
import { llmFailureDetails } from '@/lib/llm/failures';
import { runCrawler, type CrawlResult } from '@/lib/outreach/crawl';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { checkRateLimit } from '@/lib/rate-limit';
import { storageMode } from '@/lib/store/supabase';

/**
 * POST /api/admin/agents/crawler — запуск краулера базы из карточки агента.
 *
 * Почему отдельный роут, а не ветка в `/api/admin/agents/run`. Краулер — не
 * «отчёт по роли»: он не зовёт модель, а поднимает браузер и пишет строки в
 * `outreach_prospects`. Общий роут для этого пришлось бы учить третьему
 * исключению после аутрича, а форма входа у него своя (`query` + `limit`).
 *
 * Роут синхронный, как и остальные агентские: `maxDuration = 300`, дедлайн
 * пайплайна 240 с, ответ — один JSON. Фонового воркера в проекте нет, и заводить
 * его ради одного агента нерационально: результат всё равно должен попасть в
 * `agent_runs`, чтобы карточка отрисовала его штатной модалкой.
 *
 * Память. Прод — Render Starter, 512 МБ на контейнер, и Chromium живёт в том же
 * процессе, что и Next (как в `lib/outreach/visual/capture.ts`). Поэтому запуск
 * закрыт флагом `CRAWLER_ENABLED`: выключенный флаг отдаёт 503, а не роняет сайт
 * по OOM. Лимит в брифе (≤20) — вторая половина той же защиты.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Мягкий дедлайн под `maxDuration = 300`: минута запаса на запись и ответ. */
const CRAWL_DEADLINE_MS = 240_000;

/** Не чаще шести прогонов в час: каждый — это минуты браузера на 0.5 CPU. */
const CRAWL_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 6 };

/**
 * Запуск захватывает браузер целиком, поэтому параллельные прогоны бессмысленны:
 * два Chromium в 512 МБ — это OOM, а очередь из одного слота лучше. Lock
 * внутрипроцессный, как `activeOutreachRuns` в роуте запуска агентов: на одном
 * инстансе Render этого достаточно.
 */
const activeCrawl = new Set<string>();

/**
 * Вход карточки: `{ query, limit }`. Схема живёт в `lib/agents/briefs.ts` —
 * там же, где брифы остальных ролей, чтобы клиент и сервер не разошлись в
 * правилах (`limit ≤ 20` продублирован в модалке через `maxLength`/`max`).
 */
const schema = crawlerBriefSchema;

/** Включён ли краулер: `CRAWLER_ENABLED=1|true` в дашборде Render. */
function crawlerEnabled(): boolean {
  const raw = process.env.CRAWLER_ENABLED?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

/** Текст прогона для `agent_runs.output_text`: лог плюс итог, без простыни. */
function runText(result: CrawlResult, query: string, limit: number): string {
  const { stats } = result;
  const head = [
    `Краулер: «${query}» · лимит ${limit}`,
    `Найдено ${stats.found}, с контактом ${stats.withContact}, ` +
      `обогащено ${stats.enriched} (реанимировано ${stats.revived}), ` +
      `вставлено ${stats.inserted}, дублей ${stats.skippedDuplicates}, ошибок ${stats.failed}.`,
    `Время: ${Math.round(stats.elapsedMs / 1000)} с.`,
  ];
  if (result.blocked) head.push(`Останов: ${result.blocked} — нужна смена IP или пауза.`);
  else if (stats.stoppedReason === 'deadline') head.push('Останов: дедлайн, обработана часть карточек.');

  // Лог по карточкам может быть длинным (до 20 строк на прогон) — он полезен
  // админу целиком, но потолок на всякий случай держим. Первую строку лога
  // (приглашение запуска) срезаем: она уже стоит в шапке выше.
  const body = result.log.slice(1).join('\n');
  return `${head.join('\n')}\n\n${body}`.trim().slice(0, 20_000);
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  if (!crawlerEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Краулер выключен: включите CRAWLER_ENABLED=1 в переменных окружения Render. ' +
          'Причина флага — Chromium в контейнере на 512 МБ.',
      },
      { status: 503 },
    );
  }

  const limit = await checkRateLimit(`admin-crawler-run:${actor}`, CRAWL_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      {
        ok: false,
        error: `Слишком много прогонов подряд — следующий через ${Math.ceil(
          limit.retryAfter / 60,
        )} мин.`,
      },
      { status: 429 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте запрос' },
      { status: 400 },
    );
  }
  const brief = parsed.data;

  if (activeCrawl.has(CRAWLER_SLUG)) {
    return NextResponse.json(
      { ok: false, error: 'Краулер уже выполняется. Дождитесь завершения текущего прогона.' },
      { status: 409 },
    );
  }

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === CRAWLER_SLUG) ?? null;
  if (!agent) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Агент «crawler» не заведён: примените supabase/migrations/074_crawler_agent.sql',
      },
      { status: 503 },
    );
  }

  const mode = await storageMode();
  if (mode !== 'supabase') {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Краулер из админки работает только с Supabase: проспекты должны попасть в базу, ' +
          'а не в локальный файл. Задайте SUPABASE_URL и SUPABASE_SERVICE_KEY.',
      },
      { status: 503 },
    );
  }

  const outreachSchema = await checkOutreachSchema({ needDedupe: false });
  if (!outreachSchema.ok) {
    return NextResponse.json(
      { ok: false, error: `Схема аутрича не готова: ${outreachSchema.problems.join('; ')}` },
      { status: 503 },
    );
  }

  activeCrawl.add(CRAWLER_SLUG);
  try {
    const result = await runCrawler({
      query: brief.query,
      limit: brief.limit,
      deadlineAt: Date.now() + CRAWL_DEADLINE_MS,
    });

    const { stats } = result;
    const produced = stats.inserted > 0 || stats.enriched > 0;

    /*
     * Статус — про исполнение, а не про прирост. Прогон, где всё найденное уже
     * было в базе, отработал штатно: дубли отсекла дедупликация, и это успех, а
     * не провал. `failed` остаётся за двумя настоящими отказами — стеной
     * (CAPTCHA/consent) и «ни одна карточка не открылась». `timeout` — дедлайн:
     * данные сохранены, но прогон не дочитан.
     */
    const status: 'success' | 'failed' | 'timeout' = result.blocked
      ? 'failed'
      : stats.stoppedReason === 'deadline'
        ? 'timeout'
        : stats.failed > 0 && stats.failed >= stats.found
          ? 'failed'
          : 'success';

    const run = await store.createAgentRun({
      agentId: agent.id,
      status,
      outputText: runText(result, brief.query, brief.limit),
      // Ценность — реально появившиеся данные, а не сам факт прогона.
      valueGenerated: produced,
      error: result.blocked ? `Останов: ${result.blocked}` : null,
    });

    await logAdminAction({
      actor,
      action: 'agent.crawler_run',
      entityType: 'agent',
      entityId: agent.id,
      details: {
        runId: run.id,
        // Запрос — публичный поисковый термин, не данные клиента; всё же режем
        // по длине, чтобы поле аудита оставалось полем, а не логом.
        query: brief.query.slice(0, 120),
        limit: brief.limit,
        found: stats.found,
        inserted: stats.inserted,
        enriched: stats.enriched,
        revived: stats.revived,
        failed: stats.failed,
        blocked: result.blocked,
        stoppedReason: stats.stoppedReason,
        elapsedMs: stats.elapsedMs,
      },
    });

    return NextResponse.json({
      ok: true,
      run,
      crawl: stats,
      blocked: result.blocked,
      enabled: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить краулер';
    console.error('[api/admin/agents/crawler]', message.slice(0, 300));

    // Failed-run пишем best-effort: ошибка записи не должна маскировать причину.
    try {
      const failed = await store.createAgentRun({
        agentId: agent.id,
        status: 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
      });
      await logAdminAction({
        actor,
        action: 'agent.crawler_run_failed',
        entityType: 'agent',
        entityId: agent.id,
        details: { runId: failed.id, error: message.slice(0, 300), ...llmFailureDetails(error) },
      });
    } catch (writeError) {
      console.warn(
        '[api/admin/agents/crawler] failed run write:',
        writeError instanceof Error ? writeError.message : writeError,
      );
    }

    return NextResponse.json(
      { ok: false, error: `Краулер не справился: ${message.slice(0, 200)}` },
      { status: 502 },
    );
  } finally {
    activeCrawl.delete(CRAWLER_SLUG);
  }
}
