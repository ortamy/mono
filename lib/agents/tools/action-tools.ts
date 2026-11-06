import { createHash } from 'node:crypto';

import { listAccountsForAdmin, updateAccount } from '@/lib/accounts/server';
import { logAdminAction } from '@/lib/admin/audit';
import { reopenProspect } from '@/lib/outreach/prospects';
import { escapeHtml, sendTelegram } from '@/lib/telegram';

import {
  assertPolicyAllowsDraft,
  buildActionDiff,
  isAutoApprovableAction,
  policyForAction,
  riskForAction,
} from '../action-policy';
import {
  MAX_DEDUPE_KEY,
  MAX_KNOWLEDGE_TEXT,
  parseActionPayload,
  type ActionPayload,
  type ActionStatus,
  type ActionType,
  type AgentDraft,
  type FinancialModelActionPayload,
  type FinopsReportActionPayload,
  type KnowledgeActionPayload,
  type PublishArtifactActionPayload,
  type TelegramActionPayload,
} from '../action-types';
import { assertExternalWriteAction, isHumanActor } from '../tool-boundary';
import * as store from '../store';

/**
 * Action Layer: единственное место, где черновик агента превращается в
 * действие.
 *
 * Модель сюда не ходит. `draftAction` вызывает серверный код после ответа
 * модели, `executeAction` — только API-роут после одобрения человеком в
 * админке. Инструментов «отправь что угодно» нет: исполнитель берёт payload из
 * базы, валидирует его заново и сам решает, как отправить.
 *
 * Почему `approved` = «исполнено»: таблица `action_queue` знает три статуса
 * (`pending`, `approved`, `rejected`). Неудачная отправка оставляет `pending` и
 * пишет причину в `error`, поэтому её можно повторить или отклонить — отдельный
 * `failed` не нужен и не создаёт «застрявших» строк.
 *
 * Безопасность:
 *   • id действия — единственный вход из UI, payload из тела запроса не
 *     принимается;
 *   • Telegram получает экранированный plain-text (Markdown агента в разметку
 *     HTML не превращается — иначе `<` в тексте ломал бы sendMessage);
 *   • база знаний пишется через доменный `updateAccount`, а не прямым UPDATE;
 *   • каждый шаг — запись в `admin_actions`.
 */

/** Потолок текста ошибки в базе и ответе: длинные ответы провайдера не нужны. */
const MAX_ERROR_LENGTH = 400;

/**
 * Действия, которые исполняются прямо сейчас. Защита от двойного клика в двух
 * вкладках: второй запрос не отправит письмо ещё раз. В памяти процесса —
 * достаточно для админки, где одобряет один человек.
 */
const inFlight = new Set<string>();

export type ActionErrorCode =
  | 'NOT_FOUND'
  | 'NOT_PENDING'
  | 'INVALID_PAYLOAD'
  | 'CHANNEL_NOT_CONFIGURED'
  | 'EXECUTION_FAILED'
  /** Решение принял не человек, а агент/система: HITL запрещён. */
  | 'NOT_HUMAN'
  /** В строке авто-одобрение деструктивного действия: исполнять нельзя. */
  | 'POLICY_BLOCKED';

/**
 * Куда ушло исполненное действие.
 *
 * `demo` — черновик демо-сида: статус одобрен, но ни Telegram, ни почта не
 * вызывались. Отдельное значение, а не «telegram», чтобы в журнале и в ответе
 * было видно, что доставки не было.
 */
export type ActionExecutionChannel = 'telegram' | 'db' | 'demo';

export type ActionExecution =
  | { ok: true; action: AgentDraft; channel?: ActionExecutionChannel }
  | { ok: false; code: ActionErrorCode; error: string; action?: AgentDraft };

/**
 * Необязательное «кто» черновика: ключ идемпотентности и проспект.
 *
 * Появилось вместе с миграцией 044. Без полей поведение прежнее — черновики
 * жизненного цикла дедуплицируются по (агент, аккаунт, тип).
 */
export interface DraftActionOptions {
  /** Серверный ключ; при повторе возвращает существующий черновик. */
  dedupeKey?: string | null;
  /** Проспект аутрича (FK `action_queue.prospect_id`). */
  prospectId?: string | null;
}

/** Пустой ключ — «не передан»; слишком длинный — ошибка вызывающей стороны. */
function normalizeDedupeKey(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_DEDUPE_KEY) {
    throw new Error(`Ключ идемпотентности длиннее ${MAX_DEDUPE_KEY} символов`);
  }
  return trimmed;
}

/**
 * Гонка двух запусков: оба не нашли черновик и оба вставили.
 * Уникальный партиальный индекс в базе отдаёт 23505 — второй запрос должен не
 * падать, а вернуть уже созданную строку.
 */
function isDuplicateKeyError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /duplicate key|23505|unique constraint|uniq/i.test(message);
}

/**
 * Создать черновик действия.
 *
 * Повторный запуск агента для того же клиента возвращает уже ждущий черновик:
 * очередь не должна превращаться в спам из одинаковых писем. Разные клиенты и
 * разные виды действий не конфликтуют.
 *
 * Для аутрича (миграция 044) дедупликация идёт по `dedupeKey`: у проспектов нет
 * `account_id`, и старая проверка (агент, аккаунт, тип) схлопнула бы все
 * пятьдесят черновиков в один. Семантика ключа:
 *   • pending  — вернуть существующий (идемпотентный повтор);
 *   • approved — вернуть существующий (сообщение уже доставлено, не дублируем);
 *   • rejected — создать новый (промпт поправили, пробуем снова).
 */
export async function draftAction(
  agentId: string,
  accountId: string | null,
  actionType: ActionType,
  payload: ActionPayload,
  options: DraftActionOptions = {},
): Promise<AgentDraft> {
  const parsed = parseActionPayload(actionType, payload);
  if (!parsed.ok) throw new Error(`Некорректный payload действия: ${parsed.error}`);

  /**
   * Tool Boundary Gate (Этап 2).
   *
   * Черновик создаётся только для действия, зарегистрированного как
   * `external_write`; политика — `approval_required`; деструктивный вид нельзя
   * авто-одобрить. Модель не может «попросить» отправить: она может только
   * предложить, и это предложение проверит код.
   */
  assertExternalWriteAction(actionType);
  const policy = policyForAction(actionType);
  assertPolicyAllowsDraft(actionType, policy);
  const risk = riskForAction(actionType);
  const diff = buildActionDiff(actionType, parsed.payload);

  const dedupeKey = normalizeDedupeKey(options.dedupeKey);
  const prospectId = options.prospectId ?? null;
  /**
   * Ключ идемпотентности (089): явный dedupeKey, иначе стабильный хеш
   * «агент + аккаунт + вид + payload». Одинаковый повтор не создаёт второй
   * pending; после reject можно предложить то же действие заново.
   */
  const idempotencyKey =
    dedupeKey ?? autoIdempotencyKey({ agentId, accountId, actionType, payload: parsed.payload });

  if (dedupeKey) {
    const existing = await store.findActionDraftByDedupe(dedupeKey);
    if (existing && existing.status !== 'rejected') return existing;
  } else {
    const existing = await store.findPendingActionDraftByIdempotencyKey(idempotencyKey);
    if (existing) return existing;
    const pending = await store.findPendingActionDraft({ agentId, accountId, actionType });
    if (pending) return pending;
  }

  let draft: AgentDraft;
  try {
    draft = await store.createActionDraft({
      agentId,
      accountId,
      actionType,
      payload: parsed.payload,
      dedupeKey: dedupeKey ?? undefined,
      prospectId: prospectId ?? undefined,
      risk,
      diff,
      idempotencyKey,
      policy,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // Гонка двух запусков: второй вставил бы тот же pending — возвращаем его.
      const existing = dedupeKey
        ? await store.findActionDraftByDedupe(dedupeKey)
        : await store.findPendingActionDraftByIdempotencyKey(idempotencyKey);
      if (existing) return existing;
    }
    throw error;
  }

  await logAdminAction({
    actor: `agent:${agentId}`,
    action: 'action.draft',
    entityType: accountId ? 'account' : 'agent',
    entityId: accountId ?? agentId,
    details: {
      draftId: draft.id,
      actionType,
      dedupeKey,
      idempotencyKey,
      risk,
      policy,
      prospectId,
    },
  });

  return draft;
}

/**
 * Стабильный ключ для действий без явного dedupeKey.
 *
 * Хеш, а не случайный uuid: повторный запуск той же роли с тем же payload — это
 * тот же черновик. `sha256` обрезан до 32 hex: ключ остаётся коротким и
 * укладывается в потолок `MAX_DEDUPE_KEY`.
 */
function autoIdempotencyKey(input: {
  agentId: string;
  accountId: string | null;
  actionType: ActionType;
  payload: ActionPayload;
}): string {
  const digest = createHash('sha256')
    .update(
      JSON.stringify([
        input.agentId,
        input.accountId,
        input.actionType,
        input.payload,
      ]),
    )
    .digest('hex')
    .slice(0, 32);
  return `auto:${digest}`;
}

/**
 * Очередь для админки: черновики + имена агента и клиента.
 *
 * Имена подставляются здесь, а не в сторе: файловый режим и Supabase должны
 * отдавать одинаковую проекцию, а `join` в PostgREST не гарантирован для
 * старых строк без FK.
 */
export async function listActionQueue(status?: ActionStatus): Promise<AgentDraft[]> {
  const drafts = await store.listActionDrafts({ status });
  if (drafts.length === 0) return [];

  const [agents, accounts] = await Promise.all([
    store.listAgents().catch(() => []),
    listAccountsForAdmin().catch(() => []),
  ]);
  const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
  const accountsById = new Map(accounts.map((account) => [account.id, account]));

  return drafts.map((draft) => {
    const agent = agentsById.get(draft.agentId);
    const account = draft.accountId ? accountsById.get(draft.accountId) : undefined;
    return {
      ...draft,
      agentName: agent?.name ?? '',
      agentSlug: agent?.slug ?? '',
      accountName: account?.clinicName || account?.email || null,
    };
  });
}

/** Пометить черновик исполненным и записать аудит. */
async function markApproved(
  draft: AgentDraft,
  actor: string,
  details: Record<string, unknown>,
  channel: ActionExecutionChannel,
): Promise<ActionExecution> {
  const updated = await store.updateActionDraft(draft.id, {
    status: 'approved',
    error: null,
    executedAt: new Date().toISOString(),
  });
  if (!updated) {
    return {
      ok: false,
      code: 'EXECUTION_FAILED',
      error: 'Действие выполнено, но статус черновика не сохранился',
    };
  }

  await logAdminAction({
    actor,
    action: 'action.execute',
    entityType: draft.accountId ? 'account' : 'agent',
    entityId: draft.accountId ?? draft.agentId,
    details: { draftId: draft.id, actionType: draft.actionType, channel, ...details },
  });

  return { ok: true, action: updated, channel };
}

/** Оставить черновик в очереди и показать человеку причину. */
async function markFailure(
  draft: AgentDraft,
  actor: string,
  code: ActionErrorCode,
  error: string,
): Promise<ActionExecution> {
  const reason = error.slice(0, MAX_ERROR_LENGTH);
  const updated = await store.updateActionDraft(draft.id, { error: reason }).catch(() => null);

  await logAdminAction({
    actor,
    action: 'action.execute_failed',
    entityType: draft.accountId ? 'account' : 'agent',
    entityId: draft.accountId ?? draft.agentId,
    details: { draftId: draft.id, actionType: draft.actionType, code, error: reason },
  });

  return {
    ok: false,
    code,
    error: reason,
    action: updated ? { ...updated, error: reason } : { ...draft, error: reason },
  };
}

/**
 * Plain-text для Telegram.
 *
 * `sendTelegram` включает parse_mode: HTML, поэтому Markdown агента нужно
 * снять до экранирования: иначе `**` и `##` уедут клиенту как есть, а `<` в
 * тексте сломает разметку. Обрезаем до экранирования, чтобы не разрезать
 * HTML-сущность (`&lt;`) на полуслове.
 */
export function telegramDraftText(markdown: string): string {
  const plain = markdown
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return escapeHtml(plain.slice(0, 4000));
}

/**
 * Исполнить одобренный черновик.
 *
 * Детерминированный код, без модели: заново валидирует payload, проверяет
 * статус и только потом делает побочный эффект. Освобождает черновик после
 * ошибки — человек может одобрить его снова, когда причина устранена.
 */
export async function executeAction(actionId: string, actor = 'admin'): Promise<ActionExecution> {
  /**
   * Human-in-the-loop — это не только «есть кнопка». Решение должно прийти от
   * человека: агент/система/MCP-клиент не имеют права одобрить собственный
   * черновик, иначе очередь превращается в формальность. Проверка стоит до
   * чтения БД: машинный актор не должен даже узнать, существует ли действие.
   */
  if (!isHumanActor(actor)) {
    return {
      ok: false,
      code: 'NOT_HUMAN',
      error: 'Одобрять действия может только человек (админ или клиент), не агент.',
    };
  }

  if (inFlight.has(actionId)) {
    return { ok: false, code: 'NOT_PENDING', error: 'Действие уже выполняется' };
  }
  inFlight.add(actionId);

  try {
    const draft = await store.getActionDraft(actionId);
    if (!draft) return { ok: false, code: 'NOT_FOUND', error: 'Черновик не найден' };
    if (draft.status !== 'pending') {
      return { ok: false, code: 'NOT_PENDING', error: 'Действие уже обработано', action: draft };
    }

    /**
     * Инвариант 089 на стороне исполнения: строка с авто-одобрением вида, который
     * требует человека, могла попасть в базу до миграции или правкой руками.
     * Констрейнт БД её не пропустит, но исполнитель обязан отказать и сам.
     * Проверка `!isAutoApprovableAction`, а не только «деструктивно»: с миграции
     * 098 к списку добавились виды с обязательной подписью (финансовая модель).
     */
    if (draft.policy === 'auto_approved' && !isAutoApprovableAction(draft.actionType)) {
      return markFailure(
        draft,
        actor,
        'POLICY_BLOCKED',
        'Это действие нельзя авто-одобрить: нужно решение человека.',
      );
    }

    const parsed = parseActionPayload(draft.actionType, draft.payload);
    if (!parsed.ok) {
      return markFailure(draft, actor, 'INVALID_PAYLOAD', `Некорректные данные: ${parsed.error}`);
    }

    /**
     * Демо-сид: одобряем, но ничего не отправляем.
     *
     * Проверка стоит до ветвлений по каналу, поэтому покрывает и Telegram, и
     * почту, и базу знаний: витрина показывает настоящий текст, но одобрение
     * не уходит реальному адресату и не портит данные. Нет поля — поведение
     * прежнее.
     */
    if (parsed.payload.seed === 'demo') {
      return markApproved(draft, actor, { demo: true }, 'demo');
    }

    /**
     * Публикация артефакта AX-дизайнера.
     *
     * Файл уже лежит в `agent_artifacts` со статусом `draft`; одобрение
     * переводит его в `approved` и НЕ выкладывает на сайт клиента — публикацию
     * выполняет человек или выбранная им CMS. Поэтому в аудите `published:
     * false`, а не «опубликовано»: обещать деплой, которого не было, нельзя.
     *
     * Хеш сверяется ещё раз: очередь могла одобрить файл, который с тех пор
     * перезаписали (руками или повторным прогоном с другой версией).
     */
    if (draft.actionType === 'publish_artifact') {
      const payload = parsed.payload as PublishArtifactActionPayload;
      const artifact = await store.getAgentArtifact(payload.artifactId).catch(() => null);
      if (!artifact) {
        return markFailure(
          draft,
          actor,
          'NOT_FOUND',
          'Артефакт не найден: возможно, он удалён или ещё не сохранён.',
        );
      }
      if (artifact.sha256 !== payload.sha256) {
        return markFailure(
          draft,
          actor,
          'INVALID_PAYLOAD',
          'Хеш артефакта изменился с момента постановки в очередь. Перезапустите роль и одобрите новую версию.',
        );
      }

      const approved = await store.updateAgentArtifactStatus(artifact.id, 'approved').catch(() => null);
      if (!approved) {
        return markFailure(
          draft,
          actor,
          'EXECUTION_FAILED',
          'Не удалось перевести артефакт в статус approved.',
        );
      }

      return markApproved(
        draft,
        actor,
        {
          artifactId: approved.id,
          artifactKind: approved.kind,
          path: approved.path,
          version: approved.version,
          sha256: approved.sha256,
          bytes: approved.bytes,
          published: false,
        },
        'db',
      );
    }

    if (draft.actionType === 'send_telegram') {
      const payload = parsed.payload as TelegramActionPayload;
      const sent = await sendTelegram(telegramDraftText(payload.text), payload.chatId);
      if (!sent.ok) {
        return markFailure(
          draft,
          actor,
          'EXECUTION_FAILED',
          `Telegram не принял сообщение: ${sent.error ?? 'неизвестная ошибка'}. Проверьте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.`,
        );
      }
      return markApproved(
        draft,
        actor,
        {
          messageId: sent.messageId ?? null,
          chatId: sent.chatId ?? null,
        },
        'telegram',
      );
    }

    if (draft.actionType === 'send_email') {
      // Честная заглушка, а не тихий успех: провайдера почты в окружении нет
      // (см. .env.example), и делать вид, что письмо ушло, нельзя.
      return markFailure(
        draft,
        actor,
        'CHANNEL_NOT_CONFIGURED',
        'Канал email в Phase 0 не подключён: нужен провайдер почты и подтверждение домена. Черновик остаётся в очереди.',
      );
    }

    if (draft.actionType === 'save_knowledge') {
      if (!draft.accountId) {
        return markFailure(draft, actor, 'INVALID_PAYLOAD', 'Нельзя сохранить базу знаний без привязки к аккаунту');
      }
      const payload = parsed.payload as KnowledgeActionPayload;
      if (payload.text.length > MAX_KNOWLEDGE_TEXT) {
        return markFailure(draft, actor, 'INVALID_PAYLOAD', 'База знаний превышает допустимый размер');
      }

      try {
        await updateAccount(draft.accountId, { knowledge: payload.text });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'не удалось обновить аккаунт';
        return markFailure(draft, actor, 'EXECUTION_FAILED', `База знаний не сохранена: ${message}`);
      }

      return markApproved(draft, actor, { knowledgeChars: payload.text.length }, 'db');
    }

    /**
     * FinOps-отчёт (`token-optimizer`, миграция 094).
     *
     * Агент ничего не меняет: одобрение означает «человек принял отчёт и
     * план». Детерминированный исполнитель фиксирует снимок цифр и текст в
     * `admin_actions` — по нему панель FinOps показывает последний принятый
     * отчёт, а журнал отвечает, что именно одобрили и когда. Никаких правок
     * кода, промптов или моделей здесь нет и быть не может.
     */
    if (draft.actionType === 'publish_finops_report') {
      const payload = parsed.payload as FinopsReportActionPayload;
      await logAdminAction({
        actor,
        action: 'finops.report.approved',
        entityType: 'agent',
        entityId: draft.agentId,
        details: {
          draftId: draft.id,
          windowDays: payload.windowDays,
          totalUsd: payload.totals.totalUsd,
          runs: payload.totals.runs,
          pricedRuns: payload.totals.pricedRuns,
          promptTokens: payload.totals.promptTokens,
          completionTokens: payload.totals.completionTokens,
          anomalyCount: payload.anomalyCount,
          suggestions: payload.suggestions.map((suggestion) => ({
            id: suggestion.id,
            title: suggestion.title,
            risk: suggestion.risk,
            estimatedSavingsUsdPerMonth: suggestion.estimatedSavingsUsdPerMonth,
          })),
          reportChars: payload.report.length,
          // Текст отчёта храним в журнале: очередь — журнал решений, и через
          // месяц должно быть видно, что именно одобрили, даже если черновик
          // удалён из `action_queue`. 12 000 символов — потолок payload.
          report: payload.report,
        },
      });

      return markApproved(
        draft,
        actor,
        {
          windowDays: payload.windowDays,
          totalUsd: payload.totals.totalUsd,
          anomalies: payload.anomalyCount,
          suggestions: payload.suggestions.length,
        },
        'db',
      );
    }

    /**
     * Черновик финансовой модели (`ai-financial-analyst`, миграция 098).
     *
     * Одобрение НЕ отправляет модель клиенту: у вида действия нет канала и нет
     * адресата. Исполнитель фиксирует подпись партнёра — снимок параметров и
     * текст в `admin_actions` — и переводит черновик в `approved`. Документ
     * уходит клиенту руками человека, после правок; авто-отправки здесь нет по
     * построению, а не «по договорённости».
     *
     * Текст храним в журнале: через месяц должно быть видно, что именно
     * подписали, даже если черновик удалён из `action_queue`. 20 000 символов —
     * потолок payload, а не карточки.
     */
    if (draft.actionType === 'publish_financial_model') {
      const payload = parsed.payload as FinancialModelActionPayload;
      await logAdminAction({
        actor,
        action: 'financial.model.approved',
        entityType: 'agent',
        entityId: draft.agentId,
        details: {
          draftId: draft.id,
          business: payload.business,
          currency: payload.currency,
          horizonMonths: payload.horizonMonths,
          reportChars: payload.report.length,
          // Подпись, а не отправка: доставку клиенту выполняет человек.
          delivered: false,
          report: payload.report,
        },
      });

      return markApproved(
        draft,
        actor,
        {
          business: payload.business,
          currency: payload.currency,
          horizonMonths: payload.horizonMonths,
          reportChars: payload.report.length,
          delivered: false,
        },
        'db',
      );
    }

    return markFailure(draft, actor, 'INVALID_PAYLOAD', 'Неизвестный вид действия');
  } finally {
    inFlight.delete(actionId);
  }
}

/** Отклонить черновик. Причина уходит только в аудит, клиенту — ничего. */
export async function rejectAction(
  actionId: string,
  actor: string,
  reason?: string,
): Promise<ActionExecution> {
  // Отклонить тоже может только человек: машинный актор не должен управлять
  // судьбой черновика (иначе он «отклоняет» неудобные действия или
  // пересоздаёт их бесконечно).
  if (!isHumanActor(actor)) {
    return {
      ok: false,
      code: 'NOT_HUMAN',
      error: 'Отклонять действия может только человек (админ или клиент), не агент.',
    };
  }

  const draft = await store.getActionDraft(actionId);
  if (!draft) return { ok: false, code: 'NOT_FOUND', error: 'Черновик не найден' };
  if (draft.status !== 'pending') {
    return { ok: false, code: 'NOT_PENDING', error: 'Действие уже обработано', action: draft };
  }

  const updated = await store.updateActionDraft(actionId, { status: 'rejected', error: null });
  if (!updated) {
    return { ok: false, code: 'EXECUTION_FAILED', error: 'Не удалось отклонить действие' };
  }

  /**
   * Публикация артефакта: отклонение переводит файл в `rejected`, чтобы он не
   * остался «черновиком» и не был одобрен повторно без нового прогона. Ошибка
   * смены статуса не отменяет само отклонение — только пишем в лог.
   */
  let artifactRejected = false;
  if (draft.actionType === 'publish_artifact' && draft.payload.kind === 'publish_artifact') {
    try {
      artifactRejected = Boolean(
        await store.updateAgentArtifactStatus(draft.payload.artifactId, 'rejected'),
      );
    } catch (error) {
      console.warn(
        '[agents/action-tools] artifact reject update failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

  /**
   * Аутрич-черновик при создании помечает проспекта `drafted`. Если черновик
   * отклонили, без отката проспект никогда не попадёт в следующий `new`-пакет.
   * Ошибка отката не должна отменять само отклонение — только пишем в лог.
   */
  let prospectReopened = false;
  if (draft.prospectId) {
    try {
      const reopened = await reopenProspect(draft.prospectId);
      prospectReopened = reopened?.status === 'new';
    } catch (error) {
      console.warn(
        '[agents/action-tools] prospect reopen failed:',
        error instanceof Error ? error.message.slice(0, 200) : error,
      );
    }
  }

  await logAdminAction({
    actor,
    action: 'action.reject',
    entityType: draft.accountId ? 'account' : 'agent',
    entityId: draft.accountId ?? draft.agentId,
    details: {
      draftId: draft.id,
      actionType: draft.actionType,
      reason: reason ? reason.slice(0, 500) : null,
      prospectId: draft.prospectId,
      prospectReopened,
      artifactRejected,
    },
  });

  return { ok: true, action: updated };
}
