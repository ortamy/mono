import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import type { DroppedArtifact } from '@/lib/agents/artifacts';
import { parseBriefForAgent } from '@/lib/agents/briefs';
import {
  actionTypeForLifecycleAgent,
  isLifecycleAgentSlug,
  MAX_ACTION_TEXT,
  MAX_FINANCIAL_BUSINESS,
  MAX_FINANCIAL_REPORT,
  MAX_FINOPS_REPORT,
  MAX_FINOPS_SUGGESTIONS,
  MIN_FINANCIAL_REPORT,
  type AgentDraft,
  type FinopsReportSuggestion,
} from '@/lib/agents/action-types';
import { persistAxArtifacts, type AxArtifactRef } from '@/lib/agents/ax-run';
import { runAgentReport } from '@/lib/agents/executive';
import { AgentDeadlineError, LlmBalanceExhaustedError } from '@/lib/agents/llm';
import { llmFailureDetails } from '@/lib/llm/failures';
import { COST_OPTIMIZER_SLUG } from '@/lib/agents/prompts/cost-optimizer';
import { ensureFinancialAnalystSections } from '@/lib/agents/prompts/financial-analyst';
import * as store from '@/lib/agents/store';
import { recordTraceEvent } from '@/lib/agents/trace';
import { draftAction } from '@/lib/agents/tools/action-tools';
import {
  AX_DESIGNER_SLUG,
  FINANCIAL_ANALYST_SLUG,
  isAxDesignerBrief,
  isFinancialAnalystBrief,
  isLeadDeveloperBrief,
  isPromptArchitectBrief,
  isRevenueScoutBrief,
  isStubAgent,
  type AxDesignerBrief,
} from '@/lib/agents/types';
import type { AgentRunMode } from '@/lib/marketplace/capabilities';
import {
  actualCredits,
  creditLimit,
  currentDayStartISO,
  currentPeriodDate,
  plannedCredits,
} from '@/lib/marketplace/credits';
import { resolveEntitlement, resolveEntitlementBySlug } from '@/lib/marketplace/entitlements';
import { getAccessSnapshot } from '@/lib/marketplace/subscriptions';
import {
  refundCredits,
  reserveCredits,
  settleCredits,
  type CreditReservation,
} from '@/lib/marketplace/ledger';
import { gateMarketplaceRun } from '@/lib/marketplace/run-gate';
import type { MarketplaceEntitlement, MarketplaceLimits, MarketplaceTier } from '@/lib/marketplace/types';
import {
  HUNTER_SLUG,
  MAX_OUTREACH_LIMIT,
  OUTREACH_RUN_DEADLINE_MS,
  runOutreachAgent,
} from '@/lib/outreach/admin-run';
import { checkOutreachSchema } from '@/lib/outreach/readiness';
import { storageMode } from '@/lib/store/supabase';

/**
 * POST /api/admin/agents/run — отчёт агента из карточки (Agent Command Center).
 *
 * Роут синхронный: ждёт модель, сохраняет `agent_runs` и отдаёт полный текст
 * отчёта. Никаких инструментов и побочных действий модель не получает —
 * только Markdown. «Ценность» карточки считается по успешным записям
 * `agent_runs` (value_generated = true).
 *
 * Исключение — `outreach-hunter`: его карточка запускает пакет черновиков
 * (несколько LLM-вызовов), поэтому роут держит запас по времени и уходит в
 * `lib/outreach/admin-run.ts` вместо `runAgentReport`.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Запуск аутрича — тяжёлая операция с несколькими LLM-вызовами. Два таба или
 * два администратора не должны запускать один и тот же пайплайн параллельно:
 * дедупликация черновиков спасёт от дублей в очереди, но не от двойной оплаты
 * токенов. Это in-process lock, как `activeExecutions` у оркестратора; для
 * одного инстанса Render этого достаточно.
 */
const activeOutreachRuns = new Set<string>();

/**
 * Бриф «Разведчика выручки»: отрасль и город плюс необязательные факты.
 *
 * `icpCount` — проверенное человеком число клиентов. Если оно есть, промпт
 * запрещает модели «уточнять» его оценкой. `note` может содержать данные
 * клиента, поэтому в аудит уходит только длина, а не текст.
 *
 * Схема и разбор живут в `lib/agents/briefs.ts`: там же бриф «Ведущего
 * разработчика». Маршрут валидирует `brief` схемой конкретного slug уже после
 * чтения агента, поэтому бриф одной роли не может уехать в промпт другой.
 */
const schema = z.object({
  agentId: z.string().uuid('Некорректный id агента'),
  /**
   * Тенант для клиентского агента (миграция 041): чей сайт и чью базу знаний
   * читать. Необязателен: без него агент отработает по fallback-сайту студии и
   * запишет предупреждение в лог — это отладочный режим, а не боевой запуск.
   */
  accountId: z.string().uuid('Некорректный accountId').optional(),
  /**
   * Товар маркетплейса, если запуск пришёл из каталога. Необязателен: без него
   * товар находится по слагу роли (`ax-designer`), а тариф и лимиты всё равно
   * читаются из entitlement, а не из тела запроса. Клиент не может прислать
   * себе тариф — это поле только выбирает товар, но не права.
   */
  productId: z.string().uuid('Некорректный productId').optional(),
  /**
   * Бриф карточки агента. Форму задаёт роль: отрасль/город у разведчика,
   * запрос на фичу у ведущего разработчика, сырая идея у промпт-архитектора.
   * Поле намеренно `unknown` — конкретную zod-схему выбирает
   * `parseBriefForAgent` после чтения агента. Без брифа роль честно скажет,
   * чего не хватает.
   */
  brief: z.unknown().optional(),
  /**
   * «Следующий шаг» для аутрича: сервер сам определит, у кого 1→2, а у кого
   * 2→3, по истории одобренных черновиков. Игнорируется остальными ролями.
   */
  outreachFollowUp: z.boolean().optional(),
  /**
   * Точечный запуск Hunter для отмеченных в «Лид-менеджере» строк. Поля нет в
   * обычном запуске карточки: старый путь по-прежнему берёт первые `new`.
   * Потолок совпадает с серверным `MAX_OUTREACH_LIMIT`.
   */
  outreachProspectIds: z
    .array(z.string().uuid('Некорректный id проспекта'))
    .min(1)
    .max(MAX_OUTREACH_LIMIT)
    .optional(),
});

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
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
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте agentId' },
      { status: 400 },
    );
  }

  const agent = await store.getAgent(parsed.data.agentId);
  if (!agent) {
    return NextResponse.json({ ok: false, error: 'Агент не найден' }, { status: 404 });
  }

  /**
   * Роль-заглушка (`video-creator`, Phase 1): карточка в списке уже есть, но
   * промпта и рендера нет. 409 до чтения задач и вызова модели: иначе общий
   * системный промпт выдал бы Markdown-отчёт от роли «Видео-Агент», админ решил
   * бы, что ролик сгенерирован, а токены были бы потрачены впустую.
   *
   * В UI кнопка «Запустить» заблокирована списком `STUB_AGENT_SLUGS`; эта ветка
   * нужна для прямого POST и для бота/скрипта, который обходит панель.
   */
  if (isStubAgent(agent.slug)) {
    return NextResponse.json(
      { ok: false, error: 'Агент в разработке — запуск ещё недоступен.' },
      { status: 409 },
    );
  }

  // Выбор проспектов имеет смысл только у Hunter. Молча игнорировать поле у
  // другой роли нельзя: оператор решил бы, что строки обработаны.
  if (parsed.data.outreachProspectIds && agent.slug !== HUNTER_SLUG) {
    return NextResponse.json(
      { ok: false, error: 'Выбор проспектов доступен только для агента outreach-hunter' },
      { status: 400 },
    );
  }

  /**
   * Бриф валидируется схемой роли, а не общей формой: две формы несовместимы,
   * и «широкая» схема молча пропускала бы бриф одной роли в промпт другой.
   * 400 с понятным текстом — до вызова модели, чтобы не платить за пустой вход.
   */
  const briefResult = parseBriefForAgent(agent.slug, parsed.data.brief);
  if (!briefResult.ok) {
    return NextResponse.json({ ok: false, error: briefResult.error }, { status: 400 });
  }
  const brief = briefResult.brief;

  // «Системный промпт» агента живёт в его задаче по умолчанию: название и
  // config.instruction. Если у агента несколько задач, предпочитаем ту, где
  // инструкция действительно заполнена. Задачи нет — остаётся роль из описания.
  const tasks = await store.listTasks();
  const agentTasks = tasks.filter((row) => row.agentId === agent.id);
  const task =
    agentTasks.find(
      (row) => typeof row.config.instruction === 'string' && row.config.instruction.trim().length > 0,
    ) ??
    agentTasks[0] ??
    null;

  /**
   * Гейт маркетплейса: право на запуск, режим и квоту проверяем ДО вызова
   * модели. Без этого клиент на Standard получил бы пакет Super Smart, а
   * повторные запуски обходили бы `runsPerMonth` — монетизация держалась бы на
   * честном слове UI.
   *
   * Запуск без `accountId` — внутренний прогон студии: атрибуция `admin`, тариф
   * не применяется. Запуск с `accountId` обязан иметь активный entitlement;
   * иначе 403 ещё до оплаты токенов. `tier` и `productId` берутся из
   * entitlement, а не из тела запроса: клиент не может «прислать себе» тариф.
   */
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  let runAttribution: {
    accountId: string | null;
    productId: string | null;
    tier: MarketplaceTier | null;
    source: 'admin' | 'marketplace';
  } = {
    accountId: parsed.data.accountId ?? null,
    productId: null,
    tier: null,
    source: 'admin',
  };
  let axTier: MarketplaceTier | null = null;
  let axDropped: DroppedArtifact[] = [];
  /**
   * Кредитный резерв админского запуска (088). Живёт до settle/refund; если
   * прогон не состоялся, catch вернёт кредиты клиенту.
   */
  let axCredit: {
    reservation: CreditReservation;
    planned: number;
    limit: number;
    limits: MarketplaceLimits;
    mode: AgentRunMode;
  } | null = null;

  if (agent.slug === AX_DESIGNER_SLUG && parsed.data.accountId) {
    const axMode = isAxDesignerBrief(brief) ? brief.mode : 'contract';

    /*
     * Даже админский контур не обходит обязательную Agent OS: без неё нет
     * кабинета и пула кредитов. Это тот же Postgres-гейт (108), что у клиента.
     */
    const accessSnapshot = await getAccessSnapshot(parsed.data.accountId).catch(() => null);
    if (!accessSnapshot || !accessSnapshot.os || accessSnapshot.blocked) {
      return NextResponse.json(
        {
          ok: false,
          error: accessSnapshot?.blocked
            ? 'Аккаунт заблокирован администратором'
            : 'У аккаунта нет активной подписки Agent OS — запуск закрыт',
          code: accessSnapshot?.blocked ? 'blocked' : 'os-required',
          ...(accessSnapshot ? { access: accessSnapshot } : {}),
        },
        { status: 403 },
      );
    }

    let entitlement: MarketplaceEntitlement | null = null;
    try {
      entitlement = parsed.data.productId
        ? await resolveEntitlement(parsed.data.accountId, parsed.data.productId)
        : await resolveEntitlementBySlug(parsed.data.accountId, agent.slug);
    } catch (entitlementError) {
      // Нет таблиц маркетплейса или база недоступна — это «нет доступа», а не
      // 500: клиент должен увидеть честное «не установлено», а не стектрейс.
      console.warn(
        '[api/admin/agents/run] entitlement read failed:',
        entitlementError instanceof Error ? entitlementError.message.slice(0, 200) : entitlementError,
      );
      entitlement = null;
    }

    const dayStart = currentDayStartISO();
    /**
     * Этап 2: месячная квота считает только успешные прогоны (неудача по нашей
     * вине не съедает оплаченный лимит), суточный предохранитель — все попытки.
     * Для админского контура это те же правила, что и для кабинета.
     */
    const [usedRuns, usedRunsToday] = entitlement
      ? await Promise.all([
          store.countMarketplaceRuns({
            accountId: parsed.data.accountId,
            productId: entitlement.product.id,
            sinceISO: monthStart.toISOString(),
            statuses: ['success'],
          }),
          store.countMarketplaceRuns({
            accountId: parsed.data.accountId,
            productId: entitlement.product.id,
            sinceISO: dayStart,
          }),
        ])
      : [0, 0];

    const gate = gateMarketplaceRun({ entitlement, usedRuns, usedRunsToday, mode: axMode });
    if (!gate.ok) {
      return NextResponse.json(
        { ok: false, error: gate.message, code: gate.code },
        { status: gate.status },
      );
    }

    /**
     * Админский контур позволяет запускать и тарифы «по запросу» (price 0):
     * это тестовый прогон студии, а не продажа. Кредитный гейт при этом
     * действует — без настроенного лимита запуск закрывается и здесь.
     */
    const limits = gate.entitlement.limits;
    const limit = creditLimit(limits);
    if (limit <= 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Лимит задач тарифа не настроен (нужна миграция 088) — запуск закрыт.',
          code: 'quota-not-configured',
        },
        { status: 403 },
      );
    }

    const planned = plannedCredits({ limits, mode: axMode });
    const periodDate = currentPeriodDate();
    const reservation = await reserveCredits({
      accountId: parsed.data.accountId,
      productId: gate.entitlement.product.id,
      periodDate,
      planned,
      limit,
      idempotencyKey: `admin-run:${randomUUID()}`,
      metadata: {
        mode: axMode,
        agentSlug: agent.slug,
        tier: gate.entitlement.tier.tier,
        source: 'admin',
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
              ? `Лимит задач исчерпан: ${reservation.used} из ${limit}.`
              : reservation.message,
          code: reservation.code,
        },
        { status },
      );
    }

    axCredit = {
      reservation: reservation.reservation,
      planned,
      limit,
      limits,
      mode: axMode,
    };

    runAttribution = {
      accountId: parsed.data.accountId,
      productId: gate.entitlement.product.id,
      tier: gate.entitlement.tier.tier,
      source: 'marketplace',
    };
    axTier = gate.entitlement.tier.tier;
  }

  /**
   * Один `trace_id` на запуск: он передаётся в `runAgentReport` заранее,
   * поэтому остаётся известным и в `catch`, где пишется failed-run. Иначе
   * падение оставляло бы события `llm_call` без связи с `agent_runs`.
   */
  const traceId = randomUUID();
  const traceStartedAt = Date.now();

  try {
    /**
     * Аутрич — не «отчёт по роли», а пакет черновиков в Action Queue.
     *
     * Пайплайн живёт в `lib/outreach/hunter.ts`; здесь только проверка
     * готовности схемы, запуск с дедлайном и детерминированный summary в
     * `agent_runs.output_text`. `runAgentReport` не вызывается: иначе модель
     * написала бы обычный Markdown-отчёт и ничего не попало бы в очередь.
     */
    if (agent.slug === HUNTER_SLUG) {
      if (activeOutreachRuns.has(agent.id)) {
        return NextResponse.json(
          { ok: false, error: 'Аутрич уже выполняется. Дождитесь завершения текущего запуска.' },
          { status: 409 },
        );
      }

      activeOutreachRuns.add(agent.id);
      try {
        const mode = await storageMode();
        if (mode !== 'supabase') {
          return NextResponse.json(
            {
              ok: false,
              error:
                'Аутрич из админки работает только с Supabase: черновики должны попасть в Action Queue, а не в локальный файл. Задайте SUPABASE_URL и SUPABASE_SERVICE_KEY.',
            },
            { status: 503 },
          );
        }

        const schema = await checkOutreachSchema({ needDedupe: true });
        if (!schema.ok) {
          return NextResponse.json(
            {
              ok: false,
              error: `Схема аутрича не готова: ${schema.problems.join('; ')}`,
            },
            { status: 503 },
          );
        }

        const batch = await runOutreachAgent({
          agentId: agent.id,
          deadlineAt: Date.now() + OUTREACH_RUN_DEADLINE_MS,
          followUp: parsed.data.outreachFollowUp === true,
          prospectIds: parsed.data.outreachProspectIds,
        });

        /**
         * Пакет без единого созданного черновика, где были ошибки провайдера,
         * честно пишем как failed: иначе история показывала бы успех при
         * нескольких упавших проспектах. Отчёт всё равно отдаём в outputText,
         * чтобы админ видел причины.
         */
        const batchFailed = batch.result.created === 0 && batch.result.failed > 0;
        const run = await store.createAgentRun({
          agentId: agent.id,
          status: batchFailed ? 'failed' : 'success',
          outputText: batch.summary,
          // Новые черновики — это ценность запуска; «уже было» — не новая работа.
          valueGenerated: batch.result.created > 0,
          error: batchFailed ? batch.summary.slice(0, 2000) : null,
        });

        await logAdminAction({
          actor,
          action: 'agent.run',
          entityType: 'agent',
          entityId: agent.id,
          details: {
            runId: run.id,
            taskId: task?.id ?? null,
            valueGenerated: run.valueGenerated,
            targeted: parsed.data.outreachProspectIds?.length ?? 0,
            outreach: batch.stats,
          },
        });

        return NextResponse.json({ ok: true, run, outreach: batch.stats });
      } finally {
        activeOutreachRuns.delete(agent.id);
      }
    }

    const report = await runAgentReport(agent, task, {
      accountId: parsed.data.accountId ?? null,
      brief,
      traceId,
    });
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: report.text,
      valueGenerated: report.text.trim().length > 0,
      error: null,
      // Кредиты фиксируются после settle: до него это резерв, а не факт (088).
      credits: 0,
      // Телеметрия 092: реальный провайдер, модель, токены и расчёт стоимости.
      provider: report.provider,
      model: report.model ?? null,
      usage: report.usage ?? null,
      latencyMs: report.latencyMs ?? null,
      traceId,
      // Атрибуция 081: чей прогон, каким товаром и тарифом. Для внутреннего
      // запуска это `admin`/null, для клиентского — marketplace + tier.
      ...runAttribution,
    });

    void recordTraceEvent({
      traceId,
      runId: run.id,
      agentSlug: agent.slug,
      accountId: runAttribution.accountId ?? null,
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
        // Ответ на бесплатном резерве — деградация: трейс и AgentOps не должны
        // показывать такой прогон как полноценный успех платного провайдера.
        degraded: report.degraded === true,
        source: report.source ?? null,
      },
    });

    /**
     * AX-дизайнер: отчёт — история, артефакты — версионируемый пакет.
     *
     * Извлечение, гейт по тарифу, сохранение версий и постановка публикации в
     * очередь живут в `lib/agents/ax-run.ts`: тот же пайплайн нужен кабинетному
     * запуску, и вторая копия разошлась бы на первом изменении контракта.
     * Ошибка пакета не отменяет отчёт: `run` уже записан.
     */
    let axArtifacts: AxArtifactRef[] = [];
    let axDraftIds: string[] = [];
    let axArtifactError: string | null = null;

    if (agent.slug === AX_DESIGNER_SLUG && isAxDesignerBrief(brief ?? null)) {
      const persisted = await persistAxArtifacts({
        agent,
        runId: run.id,
        reportText: report.text,
        brief: brief as AxDesignerBrief,
        accountId: runAttribution.accountId,
        productId: runAttribution.productId,
        tier: axTier,
        traceId,
      });
      axArtifacts = persisted.artifacts;
      axDraftIds = persisted.draftIds;
      axDropped = persisted.dropped;
      axArtifactError = persisted.error;
    }

    /**
     * Факт по кредитам (088): база + артефакты, прошедшие гейт тарифа.
     * Ошибка settle не отменяет отчёт: прогон уже состоялся, а расхождение
     * видно в аудите. Резерв без settle снимет release_stale_credits.
     */
    let axCreditsCharged = 0;
    if (axCredit) {
      const actual = Math.min(
        axCredit.planned,
        actualCredits({
          limits: axCredit.limits,
          mode: axCredit.mode,
          pages: 1,
          artifacts: axArtifacts.length,
        }),
      );
      const settled = await settleCredits(axCredit.reservation.ledgerId, actual, run.id);
      axCreditsCharged = settled.ok ? settled.charged : actual;
      if (!settled.ok) {
        console.warn(
          '[api/admin/agents/run] credit settle failed:',
          settled.message.slice(0, 200),
        );
      }
      await store.updateAgentRunCredits(run.id, axCreditsCharged);
    }

    /**
     * Агент жизненного цикла не отправляет сообщение сам: его ответ — черновик
     * для очереди действий. Отправка произойдёт только после одобрения
     * человеком через /api/admin/action-queue (executeAction).
     *
     * Ошибка записи черновика не отменяет отчёт: run уже сохранён, и
     * пользователь должен увидеть текст.
     */
    let draft: AgentDraft | null = null;
    if (isLifecycleAgentSlug(agent.slug) && report.text.trim().length > 0) {
      try {
        draft = await draftAction(
          agent.id,
          report.targetAccountId ?? null,
          actionTypeForLifecycleAgent(agent.slug),
          {
            kind: 'send_telegram',
            text: report.text.trim().slice(0, MAX_ACTION_TEXT),
          },
        );
      } catch (draftError) {
        console.warn(
          '[api/admin/agents/run] draft create failed:',
          draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
        );
      }
    }

    /**
     * FinOps-агент (`token-optimizer`, миграция 094) не меняет код и промпты.
     * Его ответ — отчёт и план; чтобы человек принял решение осознанно, отчёт
     * идёт черновиком `publish_finops_report` в `action_queue`. Цифры берём из
     * `report.finops` (их посчитал `lib/finops/derive.ts`), а не парсим текст
     * модели: карточка одобрения должна показывать проверяемые числа.
     *
     * Ошибка записи черновика не отменяет прогон: отчёт уже сохранён, и
     * пользователь должен увидеть текст.
     */
    if (
      agent.slug === COST_OPTIMIZER_SLUG &&
      report.finops &&
      report.text.trim().length > 0
    ) {
      const finopsSuggestions: FinopsReportSuggestion[] = report.finops.suggestions
        .slice(0, MAX_FINOPS_SUGGESTIONS)
        .map((suggestion) => ({
          id: suggestion.id.slice(0, 80),
          title: suggestion.title.slice(0, 160),
          detail: suggestion.detail.slice(0, 600),
          risk: suggestion.risk,
          estimatedSavingsUsdPerMonth: suggestion.estimatedSavingsUsdPerMonth,
        }));
      try {
        draft = await draftAction(
          agent.id,
          null,
          'publish_finops_report',
          {
            kind: 'publish_finops_report',
            report: report.text.trim().slice(0, MAX_FINOPS_REPORT),
            windowDays: report.finops.windowDays,
            totals: report.finops.totals,
            anomalyCount: report.finops.anomalyCount,
            suggestions: finopsSuggestions,
          },
          /*
           * Ключ на прогон, а не на роль: обычная дедупликация «один pending на
           * агента» вернула бы старый отчёт, и повторный запуск выглядел бы
           * как «ничего не произошло». Каждый прогон — своё решение в очереди.
           */
          { dedupeKey: `finops:${run.id}` },
        );
      } catch (draftError) {
        console.warn(
          '[api/admin/agents/run] finops draft create failed:',
          draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
        );
      }
    }

    /**
     * AI Financial Analyst (миграция 098) — единственная роль, чей результат
     * становится документом клиента. Поэтому модель идёт не просто отчётом в
     * `agent_runs`, а черновиком `publish_financial_model` в `action_queue`, где
     * партнёр-экономист правит текст и нажимает Approve. Доставку клиенту делает
     * человек: отправки из исполнителя нет.
     *
     * Черновик создаётся, только если в ответе действительно модель: короткий
     * ответ «нужны вводные данные» — просьба, а не результат, и одобрять её
     * партнёру нечего (минимум — `MIN_FINANCIAL_REPORT`).
     */
    if (agent.slug === FINANCIAL_ANALYST_SLUG && report.text.trim().length > 0) {
      const modelText = ensureFinancialAnalystSections(report.text).slice(0, MAX_FINANCIAL_REPORT);
      if (modelText.trim().length >= MIN_FINANCIAL_REPORT) {
        const modelBrief = isFinancialAnalystBrief(brief) ? brief : null;
        try {
          draft = await draftAction(
            agent.id,
            runAttribution.accountId,
            'publish_financial_model',
            {
              kind: 'publish_financial_model',
              /*
               * Подпись карточки. Из брифа берём первую строку описания бизнеса:
               * полное описание живёт в тексте модели, а карточка должна
               * поместиться в строку. Без брифа честно пишем, что клиент не
               * выбран, а не подставляем студию.
               */
              business: modelBrief
                ? modelBrief.business.replace(/\s+/g, ' ').trim().slice(0, MAX_FINANCIAL_BUSINESS)
                : 'Клиент не указан',
              currency: modelBrief?.currency ?? 'USD',
              horizonMonths: modelBrief?.horizonMonths ?? 12,
              report: modelText,
            },
            /*
             * Ключ на прогон, а не на роль: дедупликация «один pending на агента»
             * вернула бы старую модель, и повторный запуск выглядел бы как
             * «ничего не произошло». Каждый прогон — своё решение в очереди.
             */
            { dedupeKey: `finmodel:${run.id}` },
          );
        } catch (draftError) {
          console.warn(
            '[api/admin/agents/run] financial model draft create failed:',
            draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
          );
        }
      }
    }

    await logAdminAction({
      actor,
      action: 'agent.run',
      entityType: 'agent',
      entityId: agent.id,
      details: {
        runId: run.id,
        provider: report.provider,
        // Провайдер `free_fallback` уже говорит о резерве, но флаг нужен
        // фильтрам: «деградированные прогоны за сутки» без знания id резервов.
        ...(report.degraded ? { degraded: true, source: 'free_fallback' as const } : {}),
        taskId: task?.id ?? null,
        accountId: report.targetAccountId ?? runAttribution.accountId ?? null,
        // Атрибуция 081 в журнале: по ней видно, был ли прогон платным и каким
        // тарифом. `tier = null` — внутренний запуск студии.
        productId: runAttribution.productId,
        tier: runAttribution.tier,
        source: runAttribution.source,
        draftId: draft?.id ?? null,
        valueGenerated: run.valueGenerated,
        // Аудит skill-гайдов: какие методики включились и почему. Отдельной
        // колонки в `agent_runs` нет, а `admin_actions.details` уже хранит
        // разбор запуска — миграция ради одного поля не нужна.
        skills: report.skills ?? [],
        // Что реально попало в промпт из файлов промптбука (060): без этих
        // цифр нельзя отличить «канон прочитан» от «файлов нет» — пустой
        // контекст не пишет ошибку и не меняет промпт ни на символ.
        knowledge: report.knowledge ?? null,
        // Бриф: у разведки отрасль и город не секрет, заметка может содержать
        // данные клиента — в журнал уходит только её длина. Запрос на фичу у
        // ведущего разработчика тоже может содержать данные клиента, поэтому
        // логируются только длины полей, без текста.
        brief: isLeadDeveloperBrief(brief)
          ? {
              kind: 'lead-developer',
              requestChars: brief.featureRequest.length,
              constraintsChars: brief.constraints?.length ?? 0,
            }
          : isPromptArchitectBrief(brief)
            ? {
                // Идея может содержать данные клиента, поэтому в журнал уходят
                // только длины полей — как у брифа ведущего разработчика.
                kind: 'prompt-architect',
                ideaChars: brief.idea.length,
                constraintsChars: brief.constraints?.length ?? 0,
              }
            : isAxDesignerBrief(brief)
              ? {
                  // Target — публичный адрес, но он всё равно может быть
                  // внутренним хостом клиента; пишем только длину и режим.
                  kind: 'ax-designer',
                  mode: brief.mode,
                  targetChars: brief.target.length,
                  taskChars: brief.task?.length ?? 0,
                  constraintsChars: brief.constraints?.length ?? 0,
                }
              : isRevenueScoutBrief(brief)
                ? {
                    kind: 'revenue-scout',
                    industry: brief.industry.slice(0, 80),
                    city: brief.city.slice(0, 80),
                    icpCount: brief.icpCount ?? null,
                    noteChars: brief.note?.length ?? 0,
                  }
                : null,
        // AX-пакет: какие файлы сохранены и сколько публикаций ждёт одобрения.
        // Ошибка артефактов не делает запуск неуспешным, но должна быть видна.
        // Поля добавляем только роли: остальным запускам они не адресованы и
        // засоряли бы каждый журнал пустыми массивами.
        ...(agent.slug === AX_DESIGNER_SLUG
          ? {
              artifacts: axArtifacts,
              artifactDrafts: axDraftIds,
              artifactError: axArtifactError,
              // Что тариф не разрешил: без этого нельзя отличить «модель не
              // собрала JSON-LD» от «тариф Standard его не включает».
              artifactsDropped: axDropped.map((row) => row.kind),
            }
          : {}),
        // Кредиты (088): в журнале видно резерв и факт, чтобы спор клиента
        // разбирался по цифрам, а не по переписке.
        ...(axCredit
          ? {
              credits: {
                planned: axCredit.planned,
                charged: axCreditsCharged,
                limit: axCredit.limit,
                remaining: Math.max(
                  0,
                  axCredit.limit - axCredit.reservation.used - axCreditsCharged,
                ),
              },
            }
          : {}),
      },
    });

    return NextResponse.json({
      ok: true,
      run,
      draft,
      tier: runAttribution.tier,
      source: runAttribution.source,
      ...(axArtifacts.length > 0 ? { artifacts: axArtifacts } : {}),
      ...(axDropped.length > 0 ? { artifactsDropped: axDropped } : {}),
      ...(axCredit
        ? {
            credits: {
              planned: axCredit.planned,
              charged: axCreditsCharged,
              limit: axCredit.limit,
              remaining: Math.max(
                0,
                axCredit.limit - axCredit.reservation.used - axCreditsCharged,
              ),
            },
          }
        : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить агента';
    console.error('[api/admin/agents/run]', message.slice(0, 300));

    // Обязательный возврат (088): ошибка до результата не стоит клиенту кредитов.
    if (axCredit) {
      const refunded = await refundCredits(axCredit.reservation.ledgerId, 'admin-run-failed');
      if (!refunded.ok) {
        console.warn(
          '[api/admin/agents/run] credit refund failed:',
          refunded.message.slice(0, 200),
        );
      }
    }

    /**
     * Дедлайн лестницы — это `timeout`, а не `failed`: `AgentDeadlineError`
     * называет причину прямо, а `AbortError` приходит от платформенного abort.
     * Раньше проверялся только `AbortError`, и исчерпанный дедлайн попадал в
     * статистику «провалов провайдера».
     */
    const timedOut = error instanceof AgentDeadlineError || (error instanceof Error && error.name === 'AbortError');
    /**
     * Баланс/ключи платных провайдеров кончились, а задача тяжёлая: бесплатный
     * резерв её не подменяет. Это не «сломалось» и не `timeout` — оператору
     * нужен явный `pending` с причиной, иначе он будет ретраить то, что
     * заработает только после пополнения.
     */
    const balanceExhausted = error instanceof LlmBalanceExhaustedError;
    /** Класс отказа для аудита: провайдер, HTTP-статус и охват лестницы. */
    const failure = llmFailureDetails(error);
    // Failed-run пишем best-effort: ошибка записи не должна маскировать причину.
    try {
      const failed = await store.createAgentRun({
        agentId: agent.id,
        status: timedOut ? 'timeout' : 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
        // Кредиты возвращены — фиксируем 0, а не «не считали».
        credits: 0,
        traceId,
        // Неудачная попытка тоже принадлежит тенанту: без атрибуции квота
        // считала бы только успешные запуски, и обход лимита был бы бесплатным.
        ...runAttribution,
      });
      void recordTraceEvent({
        traceId,
        runId: failed.id,
        agentSlug: agent.slug,
        accountId: runAttribution.accountId ?? null,
        name: 'end_run',
        startTime: new Date(traceStartedAt),
        endTime: new Date(),
        durationMs: Date.now() - traceStartedAt,
        status: 'error',
        attributes: { status: failed.status, error: message.slice(0, 300), ...failure },
      });
      await logAdminAction({
        actor,
        action: 'agent.run_failed',
        entityType: 'agent',
        entityId: agent.id,
        details: {
          runId: failed.id,
          taskId: task?.id ?? null,
          accountId: runAttribution.accountId,
          productId: runAttribution.productId,
          tier: runAttribution.tier,
          source: runAttribution.source,
          error: message.slice(0, 300),
          // Провайдер и класс отказа: без них Watchdog показывал «All LLM
          // providers failed» и не мог назвать виновника.
          ...failure,
          ...(axCredit ? { creditsRefunded: axCredit.planned } : {}),
        },
      });
    } catch (writeError) {
      console.warn(
        '[api/admin/agents/run] failed run write:',
        writeError instanceof Error ? writeError.message : writeError,
      );
    }

    return NextResponse.json(
      {
        ok: false,
        // Текст провайдера полезен админу («insufficient credits»), но полный
        // ответ OpenRouter бывает на килобайты — обрезаем.
        error: `Запуск не удался: ${message.slice(0, 200)}`,
        // Явная деградация, а не «упало»: тяжёлая генерация не подменяется
        // обрезком бесплатной модели и ждёт баланса/ключа. UI показывает
        // `pending`, а не красный failed без причины.
        ...(balanceExhausted
          ? { degraded: true, pending: true, reason: 'llm_balance_exhausted' as const }
          : {}),
        ...(axCredit
          ? {
              credits: {
                planned: axCredit.planned,
                charged: 0,
                refunded: axCredit.planned,
                limit: axCredit.limit,
                remaining: Math.max(0, axCredit.limit - axCredit.reservation.used),
              },
            }
          : {}),
      },
      { status: balanceExhausted ? 503 : 502 },
    );
  }
}
