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
/* Battle Card (аутрич)                                                       */
/* -------------------------------------------------------------------------- */

/**
 * «Battle Card» — карточка боевого контекста для администратора.
 *
 * Зачем. Черновик аутрича раньше был одной строкой текста: клиника, боль и
 * канал жили только внутри «Ready to send to …». Оператор не видел, почему
 * сообщение написано именно так, и не мог скопировать тело без служебного
 * заголовка. Карточка разделяет три вещи: кто получатель (ссылки), зачем ему
 * писать (боль и угол), что именно отправлять (тело).
 *
 * Границы доверия:
 *   • `painPoint`, `revenueLoss`, `angle` и `loyaltyImpact` пишет модель по
 *     фактам с сайта — это заметки для оператора, проспект их никогда не видит;
 *   • `revenueLoss` — единственная заметка, где разрешена цифра: это ОЦЕНКА
 *     недельной потери в деньгах, а не факт о клинике (см.
 *     `validateBattleNotes` в `lib/outreach/prompt.ts`). UI помечает её чипом
 *     «оценка», чтобы оператор не принял диапазон за измерение;
 *   • `clinicName`, `city`, `recommendedChannel`, `targetSocials` собирает
 *     сервер из базы (`lib/outreach/battle-card.ts`), потому что модель по
 *     контракту не знает контактов и не может выдумать чужую ссылку;
 *   • поле необязательное и «мягкое»: битая карточка отбрасывается, но не
 *     блокирует отправку черновика.
 */
export const OUTREACH_CHANNELS = ['telegram', 'instagram', 'email', 'phone', 'website'] as const;
export type OutreachChannel = (typeof OUTREACH_CHANNELS)[number];

export const MAX_BATTLE_CLINIC = 200;
export const MAX_BATTLE_CITY = 80;
/** «Проблема»: качественный разрыв, без цифр и денег. */
export const MAX_BATTLE_PAIN = 120;
/** «Потеря выручки»: единственная заметка, где разрешена оценка в деньгах. */
export const MAX_BATTLE_REVENUE = 140;
/** «Наше решение»: что именно делает mono. */
export const MAX_BATTLE_ANGLE = 160;
/** «Влияние на лояльность»: вторая, тихая потеря — пациент не возвращается. */
export const MAX_BATTLE_LOYALTY = 160;
export const MAX_BATTLE_SOCIALS = 6;
export const MAX_BATTLE_LABEL = 80;
export const MAX_BATTLE_HREF = 500;
/**
 * Потолок тела черновика в карточке. Промпт просит ≤500 символов, здесь запас:
 * карточка — слой отображения, обрезать по нему сообщение нельзя.
 */
export const MAX_BATTLE_DRAFT = 1000;

/** Куда можно написать: ссылка либо ярлык без ссылки (href = null). */
export interface OutreachSocialLink {
  kind: OutreachChannel;
  label: string;
  /**
   * `https://…`, `tel:…` или `mailto:…`. `null` — значение есть, но ссылкой не
   * становится: UI покажет чип без перехода.
   */
  href: string | null;
}

export interface OutreachBattleCard {
  clinicName: string;
  city: string;
  /** «Проблема»: конкретный разрыв, замеченный на сайте. */
  painPoint: string;
  /**
   * «Потеря выручки»: недельная оценка в деньгах (единственная заметка с
   * цифрами). Необязательное поле, потому что карточки, созданные до этой
   * версии, лежат в `action_queue.payload` без него — обязательность
   * `battleCardSchema` отбросила бы такие строки целиком (`.catch(undefined)`).
   */
  revenueLoss?: string;
  /** «Наше решение»: как mono. закрывает эту проблему. */
  angle: string;
  /** «Влияние на лояльность»: почему пациент не возвращается. */
  loyaltyImpact?: string;
  recommendedChannel: OutreachChannel;
  targetSocials: OutreachSocialLink[];
  /** Тело сообщения без служебного заголовка — то, что копирует оператор. */
  draftBody: string;
}

/* -------------------------------------------------------------------------- */
/* Payload                                                                    */
/* -------------------------------------------------------------------------- */

export interface TelegramActionPayload {
  kind: 'send_telegram';
  text: string;
  /** Чат получателя. Пусто — TELEGRAM_CHAT_ID студии (Phase 0). */
  chatId?: string;
  /**
   * Контекст для админки. Исполнитель его не читает: наружу уходит только
   * `text`. Поле необязательное — черновики жизненного цикла и строки,
   * созданные до этой версии, остаются валидными.
   */
  battleCard?: OutreachBattleCard;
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

const outreachChannelSchema = z.enum(OUTREACH_CHANNELS);

/**
 * Ссылка карточки. Схема разрешает только безопасные схемы: `javascript:` в
 * поле, которое UI рендерит как `href`, — это XSS в админке.
 */
const socialLinkSchema = z.object({
  kind: outreachChannelSchema,
  label: z.string().trim().min(1).max(MAX_BATTLE_LABEL),
  href: z
    .string()
    .trim()
    .max(MAX_BATTLE_HREF)
    .regex(/^(https?:\/\/|tel:|mailto:)/i, 'недопустимая схема ссылки')
    .nullable(),
});

/**
 * `battleCard` намеренно «мягкий»: `.catch(undefined)` отбрасывает битую
 * карточку, а не весь payload. Иначе опечатка в заметке модели заблокировала бы
 * одобрение сообщения, которое само по себе корректно.
 */
const battleCardSchema = z.object({
  clinicName: z.string().trim().min(1).max(MAX_BATTLE_CLINIC),
  city: z.string().trim().max(MAX_BATTLE_CITY),
  painPoint: z.string().trim().min(1).max(MAX_BATTLE_PAIN),
  revenueLoss: z.string().trim().max(MAX_BATTLE_REVENUE).optional(),
  angle: z.string().trim().min(1).max(MAX_BATTLE_ANGLE),
  loyaltyImpact: z.string().trim().max(MAX_BATTLE_LOYALTY).optional(),
  recommendedChannel: outreachChannelSchema,
  targetSocials: z.array(socialLinkSchema).max(MAX_BATTLE_SOCIALS),
  draftBody: z.string().trim().min(1).max(MAX_BATTLE_DRAFT),
});

const telegramPayloadSchema = z.object({
  kind: z.literal('send_telegram'),
  text: z.string().trim().min(1).max(MAX_ACTION_TEXT),
  chatId: z.string().trim().min(1).max(MAX_CHAT_ID).optional(),
  battleCard: battleCardSchema.optional().catch(undefined),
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
 *
 * `revenue-guardian` вышел из списка в Phase 2: CRO больше не отправляет
 * сообщение одному клиенту, его ответ — ежедневный план выручки
 * (`lib/agents/cro.ts`), а не черновик в Action Queue.
 */
export const LIFECYCLE_AGENT_SLUGS = ['client-onboarder', 'support-concierge'] as const;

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
    case 'support-concierge':
      return 'send_telegram';
  }
}
