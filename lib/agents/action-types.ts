import { z } from 'zod';

/**
 * Контракты Action Layer: типы действий, payload и черновика агента.
 *
 * Модуль изоморфный (только zod, без `fs` и Supabase): его импортируют и
 * серверные инструменты (`lib/agents/tools/action-tools.ts`), и клиентская
 * очередь в админке (`components/admin/action-queue.tsx`).
 *
 * Ключевая идея: модель никогда не исполняет действие. Она (или серверный
 * код после её ответа) создаёт `AgentDraft` со статусом `pending`, а отправляет
 * только детерминированный исполнитель после одобрения человеком. Поэтому
 * `ActionPayload` — данные, а не команда: исполнитель сам решает, что с ними
 * делать, и валидирует их ещё раз перед отправкой.
 */

/** Виды действий, которые поддерживает очередь. */
export const ACTION_TYPES = ['send_telegram', 'send_email', 'save_knowledge'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

/** Статусы черновика. `approved` означает «исполнено», а не «разрешено». */
export const ACTION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

/** Потолок текста сообщения: Telegram режет на 4096, письмо — на разумном. */
export const MAX_ACTION_TEXT = 4000;
/** Потолок базы знаний: тот же лимит, что у /api/dashboard/knowledge. */
export const MAX_KNOWLEDGE_TEXT = 200_000;
/** Потолок темы письма. */
export const MAX_ACTION_SUBJECT = 200;
/** Потолок адреса получателя. */
export const MAX_ACTION_EMAIL = 254;
/** Потолок chat_id Telegram (в реальности — до 20 символов). */
export const MAX_CHAT_ID = 64;
/**
 * Потолок ключа идемпотентности. Ключ строит сервер (см. `lib/outreach`), а не
 * модель: `outreach:<campaign>:<prospectId>:step1` укладывается в 200 символов
 * с большим запасом, а более длинный ключ — уже ошибка вызывающей стороны.
 */
export const MAX_DEDUPE_KEY = 200;

/* -------------------------------------------------------------------------- */
/* Payload                                                                    */
/* -------------------------------------------------------------------------- */

export interface TelegramActionPayload {
  kind: 'send_telegram';
  text: string;
  /** Чат получателя. Пусто — TELEGRAM_CHAT_ID студии (Phase 0). */
  chatId?: string;
}

export interface EmailActionPayload {
  kind: 'send_email';
  to: string;
  subject: string;
  text: string;
}

export interface KnowledgeActionPayload {
  kind: 'save_knowledge';
  text: string;
}

export type ActionPayload = TelegramActionPayload | EmailActionPayload | KnowledgeActionPayload;

const telegramPayloadSchema = z.object({
  kind: z.literal('send_telegram'),
  text: z.string().trim().min(1).max(MAX_ACTION_TEXT),
  chatId: z.string().trim().min(1).max(MAX_CHAT_ID).optional(),
});

const emailPayloadSchema = z.object({
  kind: z.literal('send_email'),
  to: z.string().trim().email().max(MAX_ACTION_EMAIL),
  subject: z.string().trim().min(1).max(MAX_ACTION_SUBJECT),
  text: z.string().trim().min(1).max(MAX_ACTION_TEXT),
});

const knowledgePayloadSchema = z.object({
  kind: z.literal('save_knowledge'),
  text: z.string().trim().min(10).max(MAX_KNOWLEDGE_TEXT),
});

const PAYLOAD_SCHEMAS = {
  send_telegram: telegramPayloadSchema,
  send_email: emailPayloadSchema,
  save_knowledge: knowledgePayloadSchema,
} as const;

export type ParseActionPayloadResult =
  | { ok: true; payload: ActionPayload }
  | { ok: false; error: string };

/**
 * Разобрать payload по виду действия.
 *
 * Проверка обязательна на двух границах: при создании черновика (агент мог
 * вернуть пустой текст) и перед исполнением (JSONB в базе могли поправить
 * руками или он устарел после смены схемы).
 */
export function parseActionPayload(actionType: ActionType, payload: unknown): ParseActionPayloadResult {
  const schema = PAYLOAD_SCHEMAS[actionType];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join('.') || 'payload';
    return { ok: false, error: `${where}: ${issue?.message ?? 'некорректные данные'}` };
  }
  return { ok: true, payload: parsed.data as ActionPayload };
}

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && (ACTION_TYPES as readonly string[]).includes(value);
}

export function isActionStatus(value: unknown): value is ActionStatus {
  return typeof value === 'string' && (ACTION_STATUSES as readonly string[]).includes(value);
}

/* -------------------------------------------------------------------------- */
/* Черновик                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Черновик действия — то, что видит администратор в очереди.
 *
 * `agentName`, `agentSlug` и `accountName` — проекция для UI: в базе лежат
 * только id, имена подставляются при чтении. Пустая строка означает «не
 * удалось разрешить», а не ошибку: очередь должна открываться, даже если
 * аккаунт уже удалён.
 */
export interface AgentDraft {
  id: string;
  agentId: string;
  agentName: string;
  agentSlug: string;
  accountId: string | null;
  accountName: string | null;
  actionType: ActionType;
  payload: ActionPayload;
  status: ActionStatus;
  /**
   * Ключ идемпотентности, вычисленный сервером. `null` — старая строка или
   * действие, которому ключ не нужен (черновики жизненного цикла).
   */
  dedupeKey: string | null;
  /**
   * Проспект, которому адресован аутрич-черновик. `null` — внутреннее действие
   * или сообщение клиенту (`accountId`).
   */
  prospectId: string | null;
  /** Причина последней неудачной попытки исполнения. */
  error: string | null;
  executedAt: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Агенты жизненного цикла                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Роли, которые пишут черновики сообщений клиенту (Phase 0).
 *
 * Список живёт здесь, а не в executive.ts: по нему принимают решение три
 * стороны — построение промпта, роут запуска (создавать ли черновик) и
 * тесты/сид. Ошибка в одной строке иначе разъехалась бы между ними.
 */
export const LIFECYCLE_AGENT_SLUGS = [
  'client-onboarder',
  'revenue-guardian',
  'support-concierge',
] as const;

export type LifecycleAgentSlug = (typeof LIFECYCLE_AGENT_SLUGS)[number];

export function isLifecycleAgentSlug(value: string): value is LifecycleAgentSlug {
  return (LIFECYCLE_AGENT_SLUGS as readonly string[]).includes(value);
}

/**
 * Какое действие по умолчанию предлагает роль.
 *
 * Пока все три пишут сообщение в Telegram: это единственный настроенный канал.
 * `save_knowledge` появится у онбордера позже, когда у базы знаний будет
 * безопасный предпросмотр в кабинете; `send_email` — после подключения
 * провайдера почты.
 */
export function actionTypeForLifecycleAgent(slug: LifecycleAgentSlug): ActionType {
  switch (slug) {
    case 'client-onboarder':
      return 'send_telegram';
    case 'revenue-guardian':
      return 'send_telegram';
    case 'support-concierge':
      return 'send_telegram';
  }
}
