import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { normalizeDomain } from '@/lib/accounts/types';
import { persistAxArtifacts } from '@/lib/agents/ax-run';
import { parseBriefForAgent } from '@/lib/agents/briefs';
import { runAgentReport } from '@/lib/agents/executive';
import * as store from '@/lib/agents/store';
import { recordTraceEvent } from '@/lib/agents/trace';
import type { AxDesignerBrief } from '@/lib/agents/types';
import {
  actualCredits,
  creditLimit,
  currentDayStartISO,
  currentPeriodDate,
  isSalesLedInstall,
  isUnpaidTier,
  plannedCredits,
} from '@/lib/marketplace/credits';
import { resolveEntitlementBySlug } from '@/lib/marketplace/entitlements';
import {
  refundCredits,
  reserveCredits,
  settleCredits,
} from '@/lib/marketplace/ledger';
import {
  currentMonthStartISO,
  gateMarketplaceRun,
} from '@/lib/marketplace/run-gate';
import type { MarketplaceLimits } from '@/lib/marketplace/types';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * POST /api/dashboard/marketplace/agents/run — запуск купленного агента из кабинета.
 *
 * Отличие от админского роута: аккаунт берётся из сессии, а не из тела запроса,
 * и `target` не передаётся клиентом. Клиент может аудировать только **свой**
 * домен из настроек аккаунта: иначе оплаченная квота превращалась бы в бесплатный
 * аудит чужих сайтов, а `accountId` в артефактах стал бы ложью.
 *
 * Порядок тот же, что в админском запуске: entitlement → счётчик → гейт → модель.
 * Гейт стоит до вызова модели, поэтому 403/429 не стоят токенов. Тариф и
 * productId приходят из entitlement, а не из тела — подменить tier нельзя.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const runSchema = z.object({
  /** Slug, а не id: entitlement резолвится той же функцией, что и на витрине. */
  productSlug: z.string().trim().min(2, 'Некорректный productSlug').max(64),
  /**
   * Только два режима: `orchestration` — внутренний контур студии, клиенту он
   * не продаётся (и не входит ни в один тариф).
   */
  mode: z.enum(['contract', 'acceptance']),
  /** Задача агента; сервер требует её только для приёмки (`parseBriefForAgent`). */
  task: z.string().trim().max(300).optional(),
});

/**
 * Десять запусков в час на аккаунт — предохранитель от цикла в UI. Квоту
 * тарифа это не заменяет: она проверяется отдельно и по месяцу.
 */
const RUN_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 10 };

export async function POST(request: NextRequest) {
  const account = await accountByToken(await accountTokenFromRequest(request));
  if (!account) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в кабинет' }, { status: 401 });
  }

  const limit = await checkRateLimit(`marketplace-agent-run:${account.id}`, RUN_RATE_LIMIT);
  if (limit.limited) {
    return NextResponse.json(
      { ok: false, error: 'Слишком много запусков подряд — попробуйте через час', code: 'rate-limited' },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте параметры запуска' },
      { status: 400 },
    );
  }

  /**
   * Домен — единственный разрешённый target. Пустой домен означает «клиент ещё
   * не настроил сайт»: аудит студии под его account_id был бы ложной атрибуцией.
   */
  const domain = normalizeDomain(account.domain);
  if (!domain) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Сначала укажите домен сайта в настройках кабинета — агенту нужен адрес системы.',
        code: 'no-domain',
      },
      { status: 400 },
    );
  }

  const entitlement = await resolveEntitlementBySlug(account.id, parsed.data.productSlug).catch(
    () => null,
  );
  const monthStart = currentMonthStartISO();
  const dayStart = currentDayStartISO();
  /**
   * Два счётчика (Этап 2):
   *   • месячная квота — только успешные прогоны: неудача по нашей вине не
   *     должна съедать оплаченный лимит (кредиты за неё и так возвращаются);
   *   • суточный предохранитель — все попытки, включая неудачные: он про спам
   *     и циклы в UI, а не про деньги.
   */
  const [usedRuns, usedRunsToday] = entitlement
    ? await Promise.all([
        store.countMarketplaceRuns({
          accountId: account.id,
          productId: entitlement.product.id,
          sinceISO: monthStart,
          statuses: ['success'],
        }),
        store.countMarketplaceRuns({
          accountId: account.id,
          productId: entitlement.product.id,
          sinceISO: dayStart,
        }),
      ])
    : [0, 0];

  const gate = gateMarketplaceRun({
    entitlement,
    usedRuns,
    usedRunsToday,
    mode: parsed.data.mode,
  });
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false, error: gate.message, code: gate.code },
      { status: gate.status },
    );
  }

  /**
   * Тариф без цены — Custom / Contact Sales (Super Smart).
   *
   * Self-serve запуск закрыт: иначе ручная выдача с ценой 0 стала бы бесплатным
   * безлимитом. Исключение — установка, которую админ выдал явно
   * (`manual_grant`/`admin`): это и есть «ручное одобрение админа». Кредиты
   * тарифа при этом всё равно ограничены (миграция 088).
   */
  if (!isSalesLedInstall(gate.entitlement.install.source) && isUnpaidTier(gate.entitlement.tier.priceUsd)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Этот тариф продаётся через отдел продаж: запуск откроется после согласования и ручной выдачи доступа.',
        code: 'unpaid-tier',
      },
      { status: 403 },
    );
  }

  const limits: MarketplaceLimits = gate.entitlement.limits;
  const creditsLimit = creditLimit(limits);
  if (creditsLimit <= 0) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Лимит задач для тарифа не настроен — запуск закрыт. Напишите в поддержку.',
        code: 'quota-not-configured',
      },
      { status: 403 },
    );
  }

  const agent = gate.entitlement.product.agentId
    ? await store.getAgent(gate.entitlement.product.agentId)
    : null;
  if (!agent) {
    return NextResponse.json(
      { ok: false, error: 'Роль агента не найдена. Напишите в поддержку.', code: 'agent-missing' },
      { status: 409 },
    );
  }

  const brief: AxDesignerBrief = {
    target: `https://${domain}`,
    mode: parsed.data.mode,
    ...(parsed.data.mode === 'acceptance' && parsed.data.task
      ? { task: parsed.data.task }
      : {}),
  };
  const briefResult = parseBriefForAgent(agent.slug, brief);
  if (!briefResult.ok) {
    return NextResponse.json({ ok: false, error: briefResult.error }, { status: 400 });
  }

  const tasks = await store.listTasks();
  const agentTasks = tasks.filter((row) => row.agentId === agent.id);
  const task =
    agentTasks.find(
      (row) => typeof row.config.instruction === 'string' && row.config.instruction.trim().length > 0,
    ) ??
    agentTasks[0] ??
    null;

  const runAttribution = {
    accountId: account.id,
    productId: gate.entitlement.product.id,
    tier: gate.entitlement.tier.tier,
    source: 'marketplace' as const,
  };

  /**
   * Резерв до вызова модели (088). Планируем верхнюю границу, после прогона
   * фиксируем факт и возвращаем разницу. Ключ повтора уникален на запрос:
   * двойной клик создаёт два прогона (это две работы), а повтор упавшей сети —
   * тот же ключ и без второго списания.
   */
  const planned = plannedCredits({ limits, mode: parsed.data.mode });
  const periodDate = currentPeriodDate();
  const reservation = await reserveCredits({
    accountId: account.id,
    productId: gate.entitlement.product.id,
    periodDate,
    planned,
    limit: creditsLimit,
    idempotencyKey: `run:${randomUUID()}`,
    metadata: {
      mode: parsed.data.mode,
      agentSlug: agent.slug,
      tier: gate.entitlement.tier.tier,
    },
  });

  if (!reservation.ok) {
    const status =
      reservation.code === 'quota-exceeded' ? 429 : reservation.code === 'invalid' ? 403 : 503;
    return NextResponse.json(
      {
        ok: false,
        error:
          reservation.code === 'quota-exceeded'
            ? `Лимит задач исчерпан: ${reservation.used} из ${creditsLimit}. Докупите задачи в кабинете.`
            : reservation.message,
        code: reservation.code,
        credits: {
          used: reservation.used,
          remaining: reservation.remaining,
          limit: creditsLimit,
          periodStart: periodDate,
        },
      },
      { status },
    );
  }

  let settledCredits = 0;
  /**
   * Один `trace_id` на запуск: передаём его в исполнителя заранее, чтобы
   * события `llm_call` и `end_run` ссылались на одну запись даже при падении.
   */
  const traceId = randomUUID();
  const traceStartedAt = Date.now();

  try {
    const report = await runAgentReport(agent, task, {
      accountId: account.id,
      brief: briefResult.brief,
      traceId,
    });
    // Кредиты пишем после settle: до него стоимость — резерв, а не факт.
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: report.text,
      valueGenerated: report.text.trim().length > 0,
      error: null,
      credits: 0,
      // Телеметрия 092: себестоимость видна в кабинете и таймлайне.
      provider: report.provider,
      model: report.model ?? null,
      usage: report.usage ?? null,
      latencyMs: report.latencyMs ?? null,
      traceId,
      ...runAttribution,
    });

    void recordTraceEvent({
      traceId,
      runId: run.id,
      agentSlug: agent.slug,
      accountId: account.id,
      name: 'end_run',
      startTime: new Date(traceStartedAt),
      endTime: new Date(),
      durationMs: Date.now() - traceStartedAt,
      status: 'ok',
      attributes: {
        status: run.status,
        provider: report.provider,
        model: report.model ?? null,
        prompt_tokens: report.usage?.promptTokens ?? null,
        completion_tokens: report.usage?.completionTokens ?? null,
        cost_usd: run.costUsd ?? null,
      },
    });

    const persisted = await persistAxArtifacts({
      agent,
      runId: run.id,
      reportText: report.text,
      brief,
      accountId: account.id,
      productId: gate.entitlement.product.id,
      tier: gate.entitlement.tier.tier,
      traceId,
    });

    /**
     * Факт: база + страницы + артефакты, прошедшие гейт тарифа. `pages = 1` —
     * AX-дизайнер читает один снимок; когда появятся многостраничные роли,
     * значение придёт из их отчёта. Факт не может превысить резерв.
     */
    const actual = Math.min(
      planned,
      actualCredits({
        limits,
        mode: parsed.data.mode,
        pages: 1,
        artifacts: persisted.artifacts.length,
      }),
    );
    const settled = await settleCredits(reservation.reservation.ledgerId, actual, run.id);
    settledCredits = settled.ok ? settled.charged : actual;
    if (!settled.ok) {
      console.warn(
        '[api/dashboard/marketplace/agents/run] credit settle failed:',
        settled.message.slice(0, 200),
      );
    }
    await store.updateAgentRunCredits(run.id, settledCredits);

    const response = NextResponse.json({
      ok: true,
      run: {
        id: run.id,
        createdAt: run.createdAt,
        status: run.status,
        outputText: run.outputText,
      },
      tier: gate.entitlement.tier.tier,
      artifacts: persisted.artifacts,
      artifactsDropped: persisted.dropped,
      artifactError: persisted.error,
      // Кабинет обновляет прогресс-бар локально: счётчик уже знает, что этот
      // прогон состоялся, поэтому +1 честнее повторного запроса из UI.
      usage: {
        usedRuns: (usedRuns ?? 0) + 1,
        limitRuns: gate.entitlement.limits.runsPerMonth,
        periodStart: monthStart,
      },
      // Новый контракт (088): кредиты вместо «прогонов». Старое поле `usage`
      // остаётся до Этапа 3, чтобы не ломать панель кабинета.
      credits: {
        planned,
        charged: settledCredits,
        used: reservation.reservation.used + settledCredits,
        reserved: Math.max(0, reservation.reservation.reserved - planned),
        limit: creditsLimit,
        remaining: Math.max(0, creditsLimit - reservation.reservation.used - settledCredits),
        periodStart: periodDate,
      },
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить агента';
    console.error('[api/dashboard/marketplace/agents/run]', message.slice(0, 300));

    /**
     * Обязательный возврат (088): ошибка или таймаут до результата не стоят
     * клиенту кредитов. Возврат best-effort: если RPC недоступен, запуск всё
     * равно закрывается с ошибкой, а «зависший» резерв снимет
     * release_stale_credits через 30 минут.
     */
    const refunded = await refundCredits(reservation.reservation.ledgerId, 'run-failed');
    if (!refunded.ok) {
      console.warn(
        '[api/dashboard/marketplace/agents/run] credit refund failed:',
        refunded.message.slice(0, 200),
      );
    }

    const timedOut = error instanceof Error && error.name === 'AbortError';
    // Неудачная попытка остаётся в истории тенанта, но кредиты не списаны:
    // `credits: 0` — это факт, а не «не считали».
    const failed = await store
      .createAgentRun({
        agentId: agent.id,
        status: timedOut ? 'timeout' : 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
        credits: 0,
        traceId,
        ...runAttribution,
      })
      .catch(() => null);
    void recordTraceEvent({
      traceId,
      runId: failed?.id ?? null,
      agentSlug: agent.slug,
      accountId: account.id,
      name: 'end_run',
      startTime: new Date(traceStartedAt),
      endTime: new Date(),
      durationMs: Date.now() - traceStartedAt,
      status: 'error',
      attributes: { status: failed?.status ?? 'failed', error: message.slice(0, 300) },
    });

    return NextResponse.json(
      {
        ok: false,
        error: `Запуск не удался: ${message.slice(0, 200)}`,
        code: 'run-failed',
        credits: {
          planned,
          charged: 0,
          refunded: planned,
          used: reservation.reservation.used,
          limit: creditsLimit,
          remaining: Math.max(0, creditsLimit - reservation.reservation.used),
          periodStart: periodDate,
        },
      },
      { status: 502 },
    );
  }
}
