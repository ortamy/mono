import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { logAdminAction } from '@/lib/admin/audit';
import { adminRequestLogin } from '@/lib/admin/auth';
import { extractAxArtifacts, gateArtifactsByTier, type DroppedArtifact } from '@/lib/agents/artifacts';
import { parseBriefForAgent } from '@/lib/agents/briefs';
import {
  actionTypeForLifecycleAgent,
  isLifecycleAgentSlug,
  MAX_ACTION_TEXT,
  MAX_ARTIFACT_PREVIEW,
  type AgentDraft,
} from '@/lib/agents/action-types';
import { runAgentReport } from '@/lib/agents/executive';
import * as store from '@/lib/agents/store';
import { draftAction } from '@/lib/agents/tools/action-tools';
import {
  AX_DESIGNER_SLUG,
  isAxDesignerBrief,
  isLeadDeveloperBrief,
  isPromptArchitectBrief,
  isRevenueScoutBrief,
  isStubAgent,
  type AxDesignerBrief,
} from '@/lib/agents/types';
import { resolveEntitlement, resolveEntitlementBySlug } from '@/lib/marketplace/entitlements';
import { gateMarketplaceRun } from '@/lib/marketplace/run-gate';
import type { MarketplaceEntitlement, MarketplaceTier } from '@/lib/marketplace/types';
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

  if (agent.slug === AX_DESIGNER_SLUG && parsed.data.accountId) {
    const axMode = isAxDesignerBrief(brief) ? brief.mode : 'contract';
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

    const usedRuns = entitlement
      ? await store.countMarketplaceRuns({
          accountId: parsed.data.accountId,
          productId: entitlement.product.id,
          sinceISO: monthStart.toISOString(),
        })
      : 0;

    const gate = gateMarketplaceRun({ entitlement, usedRuns, mode: axMode });
    if (!gate.ok) {
      return NextResponse.json(
        { ok: false, error: gate.message, code: gate.code },
        { status: gate.status },
      );
    }

    runAttribution = {
      accountId: parsed.data.accountId,
      productId: gate.entitlement.product.id,
      tier: gate.entitlement.tier.tier,
      source: 'marketplace',
    };
    axTier = gate.entitlement.tier.tier;
  }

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
    });
    const run = await store.createAgentRun({
      agentId: agent.id,
      status: 'success',
      outputText: report.text,
      valueGenerated: report.text.trim().length > 0,
      error: null,
      // Атрибуция 081: чей прогон, каким товаром и тарифом. Для внутреннего
      // запуска это `admin`/null, для клиентского — marketplace + tier.
      ...runAttribution,
    });

    /**
     * AX-дизайнер: отчёт — история, артефакты — версионируемый пакет.
     *
     * Модель вернула три fenced-блока (jsonld/llms/capability); код извлекает
     * их, сохраняет в `agent_artifacts` и ставит публикацию в очередь. Решение
     * владельца: файл не публикуется агентом — только после одобрения
     * человеком. Ошибка сохранения не отменяет отчёт: `run` уже записан, и
     * админ должен увидеть текст и причину, почему пакет не создан.
     *
     * Ключ пакета — хост + режим (`clinic.example:contract`). Версии считаются
     * внутри ключа, поэтому повторный аудит того же сайта не смешивается с
     * другим клиентом.
     */
    type AxArtifactRef = { id: string; kind: string; path: string; version: number };
    const axArtifacts: AxArtifactRef[] = [];
    const axDrafts: AgentDraft[] = [];
    let axArtifactError: string | null = null;

    if (agent.slug === AX_DESIGNER_SLUG && isAxDesignerBrief(brief ?? null)) {
      const axBrief = brief as AxDesignerBrief;
      const extracted = extractAxArtifacts(report.text);
      if (!extracted.ok) {
        axArtifactError = extracted.issues.join('; ').slice(0, 300) || 'артефакты не найдены';
      } else {
        /**
         * Тариф режет пакет до купленного объёма: Standard не получает ни
         * JSON-LD, ни llms.txt, Mindful — только llms.txt. Запрещённые файлы не
         * сохраняются и в очередь не попадают, но отчёт остаётся целым.
         */
        const gated = gateArtifactsByTier(extracted.artifacts, axTier);
        axDropped = gated.dropped;

        if (gated.allowed.length === 0) {
          axArtifactError =
            gated.dropped.map((row) => row.reason).join('; ').slice(0, 300) ||
            'тариф не разрешает ни одного артефакта';
        } else {
          let host = 'unknown';
          if (axBrief.mode !== 'orchestration') {
            try {
              host = new URL(axBrief.target).host;
            } catch {
              // Бриф уже провалидирован роутом; сюда попадает только экзотика.
              host = 'unknown';
            }
          } else {
            host = 'ax-repo';
          }
          const artifactKey = `${host}:${axBrief.mode}`;

          try {
            const saved = await store.createAgentArtifacts(
              gated.allowed.map((artifact) => ({
                agentSlug: agent.slug,
                artifactKey,
                kind: artifact.kind,
                path: artifact.path,
                content: artifact.content,
                sourceRunId: run.id,
                accountId: runAttribution.accountId,
                productId: runAttribution.productId,
              })),
            );
            for (const artifact of saved) {
              axArtifacts.push({
                id: artifact.id,
                kind: artifact.kind,
                path: artifact.path,
                version: artifact.version,
              });
              try {
                const draft = await draftAction(
                  agent.id,
                  runAttribution.accountId,
                  'publish_artifact',
                  {
                    kind: 'publish_artifact',
                    artifactId: artifact.id,
                    artifactKind: artifact.kind,
                    artifactKey: artifact.artifactKey,
                    path: artifact.path,
                    sha256: artifact.sha256,
                    bytes: artifact.bytes,
                    preview: artifact.content.slice(0, MAX_ARTIFACT_PREVIEW),
                  },
                  // Публикация одного файла — одно одобрение; повторный прогон с
                  // тем же содержимым вернёт существующий черновик, а не второй.
                  { dedupeKey: `ax-artifact:${artifact.id}` },
                );
                axDrafts.push(draft);
              } catch (draftError) {
                console.warn(
                  '[api/admin/agents/run] artifact draft failed:',
                  draftError instanceof Error ? draftError.message.slice(0, 200) : draftError,
                );
              }
            }
          } catch (artifactError) {
            axArtifactError =
              artifactError instanceof Error
                ? artifactError.message.slice(0, 300)
                : 'не удалось сохранить артефакты';
            console.warn('[api/admin/agents/run] artifact save failed:', axArtifactError);
          }
        }
      }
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

    await logAdminAction({
      actor,
      action: 'agent.run',
      entityType: 'agent',
      entityId: agent.id,
      details: {
        runId: run.id,
        provider: report.provider,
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
              artifactDrafts: axDrafts.map((row) => row.id),
              artifactError: axArtifactError,
              // Что тариф не разрешил: без этого нельзя отличить «модель не
              // собрала JSON-LD» от «тариф Standard его не включает».
              artifactsDropped: axDropped.map((row) => row.kind),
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
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось выполнить агента';
    console.error('[api/admin/agents/run]', message.slice(0, 300));

    // Failed-run пишем best-effort: ошибка записи не должна маскировать причину.
    try {
      const failed = await store.createAgentRun({
        agentId: agent.id,
        status: 'failed',
        outputText: '',
        valueGenerated: false,
        error: message.slice(0, 2000),
        // Неудачная попытка тоже принадлежит тенанту: без атрибуции квота
        // считала бы только успешные запуски, и обход лимита был бы бесплатным.
        ...runAttribution,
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
      },
      { status: 502 },
    );
  }
}
