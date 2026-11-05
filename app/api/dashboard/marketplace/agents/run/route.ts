import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { accountByToken } from '@/lib/accounts/server';
import { accountTokenFromRequest } from '@/lib/accounts/request-session';
import { normalizeDomain } from '@/lib/accounts/types';
import { persistAxArtifacts } from '@/lib/agents/ax-run';
import { parseBriefForAgent } from '@/lib/agents/briefs';
import { runAgentReport } from '@/lib/agents/executive';
import * as store from '@/lib/agents/store';
import type { AxDesignerBrief } from '@/lib/agents/types';
import { resolveEntitlementBySlug } from '@/lib/marketplace/entitlements';
import {
  currentMonthStartISO,
  gateMarketplaceRun,
} from '@/lib/marketplace/run-gate';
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
  const usedRuns = entitlement
    ? await store.countMarketplaceRuns({
        accountId: account.id,
        productId: entitlement.product.id,
        sinceISO: monthStart,
      })
    : 0;

  const gate = gateMarketplaceRun({
    entitlement,
    usedRuns,
    mode: parsed.data.mode,
  });
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false, error: gate.message, code: gate.code },
      { status: gate.status },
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

  try {
    const report = await runAgentReport(agent, task, {
      accountId: account.id,
      brief: briefResult.brief,
    });
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: report.text,
      valueGenerated: report.text.trim().length > 0,
      error: null,
      ...runAttribution,
    });

    const persisted = await persistAxArtifacts({
      agent,
      runId: run.id,
      reportText: report.text,
      brief,
      accountId: account.id,
      productId: gate.entitlement.product.id,
      tier: gate.entitlement.tier.tier,
    });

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
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить агента';
    console.error('[api/dashboard/marketplace/agents/run]', message.slice(0, 300));

    // Неудачная попытка тоже принадлежит тенанту и тарифу: квота считает
    // попытки, иначе сбой провайдера обходил бы лимит.
    await store
      .createAgentRun({
        agentId: agent.id,
        status: 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
        ...runAttribution,
      })
      .catch(() => null);

    return NextResponse.json(
      { ok: false, error: `Запуск не удался: ${message.slice(0, 200)}` },
      { status: 502 },
    );
  }
}
