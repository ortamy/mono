import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createServiceClient } from '@/utils/supabase/client'
import { logSystemEvent } from '@/lib/admin/audit'
import { checkRelevance } from '@/lib/jev'
import { checkRateLimit } from '@/lib/rate-limit'
import { filterModelOutput, scanHistory, scanUserInput } from '@/lib/ai-guard'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import {
  accountByApiKey,
  appendChatLogs,
  fallbackDialogId,
  usageFor,
} from '@/lib/accounts/server'
import { isSelfServeKey } from '@/lib/accounts/types'
import { recordWidgetEventInDb } from '@/lib/widget-events'
import { recordWidgetEvent } from '@/lib/widget-metrics'
import { escapeHtml, sendTelegram } from '@/lib/telegram'
import { saveLeadIdempotent, findLeadByPayloadKey, type AdminLead } from '@/lib/leads/server'
import {
  createBookingReference,
  createIdempotencyKey,
  isBookingReference,
  normalizeIdempotencyKey,
} from '@/lib/widget-booking'
import {
  bookingOwnerKey,
  cancelBooking,
  createBooking,
  listActiveBookings,
  takenByDateFromBookings,
} from '@/lib/bookings'
import { DEFAULT_WORKING_HOURS, bookingStartEnd, upcomingSlots, type Availability } from '@/lib/booking'
import { fetchBusySlots } from '@/lib/integrations/calendar'
import { exportBookingIcs } from '@/lib/integrations/calendar'
import { deliverLeadWebhook } from '@/lib/integrations/webhook'
import { type WidgetLang, type WidgetManager, type WidgetMode } from '@/lib/widget-config'
import {
  parseChatRequest,
  parseHistory,
  type BookingActionInput,
  type ChatHistoryItem,
} from '@/lib/widget-schema'
import { buildHandoff, buildBookingCanvas, isCanvasMode, WIDGET_UI_VERSION, type UiBlock } from '@/lib/widget-ui'
import { createAppointmentPassBlock } from '@/lib/widget-pass'
import {
  appointmentFromArgs,
  bookingReply,
  classifyLlmFailure,
  customerContacts,
  detectLanguage,
  escalationReasonWithContacts,
  hitlLeadReply,
  isEscalationRequest,
  isKnowledgeGapReply,
  isLeadIntent,
  qualificationReply,
  runWidgetAgent,
  transferReplyText,
  type AgentOutcome,
  type Appointment,
  type LlmFailure,
} from '@/lib/widget-agent'
import {
  appendManagerMessage,
  attachTelegramMessage,
  isWaitingForManager,
  logNotification,
  markWaitingForManager,
  sessionByCode,
  sessionByTelegramMessage,
  sessionCode,
  singleWaitingSession,
} from '@/lib/widget-sessions'
import { type SupabaseClient } from '@supabase/supabase-js'

/**
 * Чат встраиваемого AI-виджета: Tool Calling + Human-in-the-Loop.
 *
 * Роут платный: каждый запрос уходит в платный LLM через OpenRouter и
 * списывает деньги владельца виджета. api_key лежит в HTML страницы компании и
 * публичен по определению, поэтому без проверок любой, кто скопировал ключ,
 * мог бы жечь бюджет бесконечно. Отсюда защита в пять шагов: лимит частоты,
 * активная подписка, разрешённый домен-хост, ограничение длины сообщения и
 * фильтр релевантности Jev перед платным вызовом LLM (lib/jev.ts).
 *
 * Агентная часть (tools, валидация аргументов, цикл вызова) — lib/widget-agent.ts.
 * Здесь же побочные эффекты: запись в landing_leads, Telegram и статус сессии
 * «Ожидает менеджера» (lib/widget-sessions.ts).
 *
 * См. также app/api/widget/config/route.ts: виджет живёт на чужих доменах,
 * POST с JSON вызывает preflight, поэтому нужны и заголовки, и OPTIONS.
 */

// node:fs (файл сессии и резерв заявок) недоступен в edge-рантайме.
export const runtime = 'nodejs'

const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
}

/**
 * Пределы сообщения и api_key (1000 и 200) теперь живут в lib/widget-schema.ts
 * вместе с разбором тела: раньше одни и те же числа были в роуте, в агенте и в
 * клиенте, и любая правка оставляла один из слоёв устаревшим.
 */

/** Один api_key с одного IP — не больше 10 запросов в минуту. */
const CHAT_RATE_LIMIT = { windowMs: 60 * 1000, max: 10 }

/**
 * Дополнительные ведра против обхода парного лимита:
 * - IP без ключа: перебор случайными api_key упирается в 60/мин;
 * - ключ без IP: ротация прокси с одним ключом упирается в 60/мин.
 */
const CHAT_IP_RATE_LIMIT = { windowMs: 60 * 1000, max: 60 }
const CHAT_KEY_RATE_LIMIT = { windowMs: 60 * 1000, max: 60 }

/**
 * Клиент-заглушка для сообщений, чей api_key не найден. Раньше сюда писали
 * client_id: null, но в схеме chat_logs.client_id не nullable (и, вероятно,
 * есть FK на clients.id), поэтому вставка молча падала и следы перебора
 * ключей терялись. Строка с этим id создаётся миграцией
 * supabase/migrations/002_system_client.sql.
 */
const SYSTEM_CLIENT_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Ответ демо-виджета, когда платного ключа OpenRouter нет. Показывать это
 * посетителю компании нельзя, поэтому демо-страницу показываем только после
 * настройки ключа; текст нужен, чтобы поломка была видна сразу и не выглядела
 * как «бот молчит».
 */
const demoStubReply = (name: string) =>
  `Демо-режим: ключ OpenRouter не настроен. База знаний ${name} загружена, но ответы и запись появятся после добавления ключа.`

/**
 * Ответ на сообщение, которое Jev признал офтопом.
 *
 * Раньше здесь было «Извините, я консультирую только по нашим услугам» — грубый
 * отказ, который обрывал диалог с человеком, готовым оставить заявку. Теперь
 * офтоп тоже переводится в квалификацию лида: «расскажите, что нужно, или
 * оставьте контакт». Такой ответ не зовёт LLM (фильтр продолжает экономить
 * бюджет), но перестаёт быть тупиком. Язык берём из сообщения: отказ на
 * грузинском вопросе ломал правило «язык ответа = язык вопроса».
 */
function offTopicReply(message: string): string {
  return qualificationReply(detectLanguage(message))
}

/**
 * Ответ на запрос, который гард признал инъекцией. Формулировка нейтральная:
 * не подтверждает, что сработал фильтр, и не пересказывает инструкции.
 */
const GUARD_REFUSAL_REPLY =
  'Извините, я консультирую только по услугам компании. Задайте вопрос по существу или попросите соединить с менеджером.'

/**
 * Файловый фолбэк заявки — тот же приёмник, что у /api/widget/lead. Каталог с
 * префиксом tmp- в .gitignore, поэтому телефон клиента не попадёт в репозиторий.
 */
const DEMO_LEAD_DIR = 'tmp-demo-leads'

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsJsonHeaders, ...extraHeaders },
  })
}

/**
 * Лог отказа LLM-провайдера с классом причины.
 *
 * Раньше в логе была только свободная строка ошибки: 402 «на балансе
 * закончились деньги» и 429 «слишком много запросов» выглядели одинаково, а
 * виджет получал один и тот же 502. Классификация нужна и человеку в логах, и
 * системному доктору: он группирует `admin_actions.llm_error` по kind/status.
 * Ключ провайдера, запрос и текст клиента сюда не попадают.
 */
function logLlmFailure(
  error: unknown,
  scope: '' | '[pilot]' | '[account]',
  clientName?: string | null,
): LlmFailure {
  const failure = classifyLlmFailure(error)

  console.error(`[widget/chat]${scope} LLM provider failed`, {
    provider: failure.provider,
    kind: failure.kind,
    status: failure.status ?? null,
    client: clientName ?? null,
    detail: failure.detail,
  })

  return failure
}

/**
 * Ответ виджету на отказ модели.
 *
 * Тело всегда JSON с CORS-заголовками: без него fetch на чужом домене падает
 * ещё до чтения ответа, и UI показывает «нет соединения». `code` различает
 * биллинг и лимит частоты для нового widget.js; `retryable` подсказывает,
 * имеет ли смысл кнопка «попробовать ещё раз».
 */
function llmFailureResponse(failure: LlmFailure): Response {
  const status =
    failure.kind === 'rate_limit'
      ? 429
      : failure.kind === 'credits' || failure.kind === 'auth'
        ? 503
        : 502

  return jsonResponse(
    {
      error: 'Не удалось получить ответ',
      code:
        failure.kind === 'rate_limit'
          ? 'llm_rate_limited'
          : failure.kind === 'credits'
            ? 'llm_credits_exhausted'
            : failure.kind === 'auth'
              ? 'llm_auth_error'
              : 'llm_unavailable',
      retryable: failure.kind !== 'auth',
      ...(failure.kind === 'credits' ? { reason: 'out_of_credits' } : {}),
      ...(failure.kind === 'rate_limit' ? { reason: 'rate_limited' } : {}),
    },
    status,
    failure.kind === 'rate_limit' ? { 'Retry-After': '60' } : undefined,
  )
}

/**
 * IP за прокси: сначала X-Forwarded-For (первый адрес в цепочке), затем
 * X-Real-IP. Fallback 'unknown' — тогда лимит считается на сам api_key, что
 * лучше, чем не считать вовсе.
 */
function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
}

/** Пишет сообщение в chat_logs, не роняя запрос из-за сбоя логов. */
async function logMessage(
  supabase: SupabaseClient,
  clientId: string,
  role: 'user' | 'assistant',
  message: string,
): Promise<void> {
  const { error } = await supabase.from('chat_logs').insert({
    client_id: clientId,
    role,
    message,
  })

  if (error) console.error('[widget/chat] chat_logs insert failed:', error.message)
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

/* -------------------------------------------------------------------------- */
/* Контекст диалога и побочные эффекты                                         */
/* -------------------------------------------------------------------------- */

type ChatContext = {
  /** Публичный ключ виджета — нужен для файла сессии и логов. */
  apiKey: string
  /** id диалога из виджета; одновременно id сессии для менеджера. */
  sessionId: string
  clientName: string
  /** Чат компании для заявок. Пусто — TELEGRAM_CHAT_ID из env. */
  chatId?: string
  /** id аккаунта self-serve: попадает в landing_leads.account_id. */
  accountId?: string | null
  /** Есть только у боевых клиентов из Supabase: туда пишется landing_leads. */
  supabase?: SupabaseClient
  demo?: boolean
  /**
   * Сценарий заявки: `booking` — запись, `lead` — заявка на услугу.
   * От него зависит текст уведомления («Услуга/Дата» или «Цель») и аргументы
   * инструмента, который получит модель.
   */
  mode?: WidgetMode
  /** Исходящий вебхук аккаунта: POST с заявкой. Пусто — выключен. */
  webhookUrl?: string
  /** ICS-календарь аккаунта: из него читается занятость. Пусто — выключен. */
  icsUrl?: string
  /** Контакт менеджера для карточки передачи. Пусто — нейтральный «Администратор». */
  manager?: WidgetManager
  /** false — отдавать только текст/legacy-карточки, без UI-блоков. */
  uiV2?: boolean
}

/*
 * Детерминированное подтверждение из Booking Canvas (BookingActionInput)
 * описано в lib/widget-schema.ts: схема проверяет все поля до того, как роут
 * начнёт работу, а слот повторно сверяется с серверной сеткой в
 * `handleBookingAction`.
 */

/**
 * История диалога от виджета: имя и телефон собираются по нескольким репликам.
 *
 * Проверка формы — по схеме (historyItemSchema): мусорные реплики отбрасываются,
 * а не роняют запрос. Затем история сканируется целиком: клиент может подделать
 * не только свою реплику, но и реплику `assistant`, а инструкция, разрезанная
 * между двумя репликами, не видна построчному сканированию (scanHistory).
 */
function historyFromBody(value: unknown): ChatHistoryItem[] {
  const items = parseHistory(value)
  const scan = scanHistory(items)

  if (scan.blockedIndexes.length > 0) {
    console.warn('[widget/chat] history injection filtered', {
      total: items.length,
      dropped: scan.blockedIndexes.length,
      combined: scan.combined,
      categories: scan.categories,
    })

    const blocked = new Set(scan.blockedIndexes)
    return items.filter((_, index) => !blocked.has(index))
  }

  if (scan.decision === 'flag') {
    console.info('[widget/chat] history injection flagged', { categories: scan.categories })
  }

  return items
}

function sessionIdFrom(dialogId: unknown, apiKey: string, ip: string): string {
  if (typeof dialogId === 'string' && dialogId.trim()) return dialogId.trim().slice(0, 120)
  return fallbackDialogId(apiKey, ip)
}

/**
 * Заявка не потеряется, даже если Telegram недоступен: кладём её в тот же
 * jsonl, что и /api/widget/lead. Для боевой базы это резерв на восстановление.
 */
function saveLeadToFile(payload: Record<string, unknown>): boolean {
  try {
    mkdirSync(DEMO_LEAD_DIR, { recursive: true })
    appendFileSync(
      join(DEMO_LEAD_DIR, 'leads.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), ...payload })}\n`,
      'utf8',
    )
    return true
  } catch (error) {
    console.error(
      '[widget/chat] lead file fallback failed:',
      error instanceof Error ? error.message : error,
    )
    return false
  }
}

/**
 * Заявка из инструмента агента (book_appointment или request_lead): строка в
 * landing_leads (если есть Supabase), уведомление в Telegram и файловый резерв.
 * Успех = заявка дошла хотя бы до одного канала.
 */
async function deliverAppointment(
  appointment: Appointment,
  context: ChatContext,
  meta: { idempotencyKey?: string; surface?: string; reference?: string } = {},
): Promise<{
  ok: boolean
  error?: string
  reference?: string
  created?: boolean
  bookingStatus?: 'confirmed' | 'requested'
  code?: 'slot_taken'
}> {
  const isLead = context.mode === 'lead'
  const isHotel = context.mode === 'hotel'
  const isRestaurant = context.mode === 'restaurant'
  const isBeauty = context.mode === 'beauty'
  const isAuto = context.mode === 'auto'
  const isWinery = context.mode === 'winery'
  const isTimed = isCanvasMode(context.mode ?? 'booking')

  // Отель и ресторан бронируют «на дату + гостей»: в landing_leads.product
  // пишем это же, чтобы менеджер не разбирал пустое «Услуга: 2».
  const details = isHotel || isRestaurant
    ? `${appointment.date} · гостей ${appointment.service}`.slice(0, 1000)
    : [appointment.service, appointment.date].filter(Boolean).join(' · ').slice(0, 1000)

  let reference = isBookingReference(meta.reference)
    ? meta.reference
    : createBookingReference(context.clientName)
  const idempotencyKey = normalizeIdempotencyKey(meta.idempotencyKey) || createIdempotencyKey()

  let savedLead: AdminLead | null = null
  let created = false
  let bookingStatus: 'confirmed' | 'requested' = 'requested'
  let bookingId: string | null = null

  // Повторный confirm с тем же ключом не должен создавать второй слот.
  try {
    const existingLead = await findLeadByPayloadKey('idempotency_key', idempotencyKey)
    if (existingLead) {
      const stored = existingLead.payload?.reference
      if (typeof stored === 'string' && isBookingReference(stored)) reference = stored
      return {
        ok: true,
        reference,
        created: false,
        bookingStatus: existingLead.payload?.booking_status === 'confirmed' ? 'confirmed' : 'requested',
      }
    }
  } catch (error) {
    console.warn(
      '[widget/chat] idempotency pre-check failed:',
      error instanceof Error ? error.message : error,
    )
  }

  // Слот резервируется до записи лида: два человека не получат одно время.
  if (isTimed) {
    const [datePart, timePart] = appointment.date.split(',').map((part) => part.trim())
    const interval = bookingStartEnd(datePart || '', appointment.time || timePart || '', 60)
    if (interval) {
      const booked = await createBooking({
        accountId: context.accountId ?? null,
        ownerKey: bookingOwnerKey(context),
        clientName: context.clientName,
        phone: appointment.phone,
        service: appointment.service,
        startTime: interval.startTime,
        endTime: interval.endTime,
      })

      if (!booked.ok) {
        return {
          ok: false,
          error:
            booked.error === 'slot_taken'
              ? 'Это время уже занято. Выберите другое.'
              : booked.error,
          ...(booked.error === 'slot_taken' ? { code: 'slot_taken' as const } : {}),
        }
      }

      bookingId = booked.booking.id
      bookingStatus = 'confirmed'
      try {
        await exportBookingIcs(booked.booking)
      } catch (error) {
        console.warn(
          '[widget/chat] booking ICS export failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }
  }

  try {
    savedLead = await saveLeadIdempotent(
      {
        accountId: context.accountId ?? null,
        clientName: context.clientName,
        name: appointment.name,
        phone: appointment.phone,
        ...(isLead ? { goal: appointment.service } : { service: appointment.service }),
        visitDate: appointment.date || undefined,
        source: 'widget',
        turnover: 'widget',
        payload: {
          reference,
          idempotency_key: idempotencyKey,
          dialog_id: context.sessionId,
          mode: context.mode ?? 'booking',
          surface: meta.surface || 'tool',
          booking_status: bookingStatus,
        },
      },
      idempotencyKey,
    )

    // Повторная отправка возвращает существующую заявку: reference должен
    // совпадать с тем, что уже сохранён, а не с новым случайным кодом.
    created = savedLead.created === true
    const storedReference = savedLead.payload?.reference
    if (typeof storedReference === 'string' && isBookingReference(storedReference)) {
      reference = storedReference
    }
  } catch (error) {
    if (bookingId) await cancelBooking(bookingId).catch(() => undefined)
    console.error(
      '[widget/chat] lead store save failed:',
      error instanceof Error ? error.message : error,
    )
    return { ok: false, error: 'Не удалось сохранить заявку' }
  }

  if (!created && bookingId) {
    // Гонка: лид уже был создан параллельным запросом; свою бронь освобождаем.
    await cancelBooking(bookingId).catch(() => undefined)
    bookingId = null
    bookingStatus = 'requested'
  }

  const savedToStore = Boolean(savedLead)

  const kindLabel = isLead
    ? '📝 Новая заявка'
    : isHotel
      ? '🏨 Бронирование номера'
      : isRestaurant
        ? '🍽 Бронирование столика'
        : isBeauty
          ? '💅 Запись в салон'
          : isAuto
            ? '🔧 Заявка в автосервис'
            : isWinery
              ? '🍷 Бронирование дегустации'
              : '📅 Заявка'

  const textLines = [
    `<b>${kindLabel} из AI-виджета${context.demo ? ' (демо)' : ''}</b>`,
    '',
    `Клиент: ${escapeHtml(context.clientName)}`,
    `Имя: ${escapeHtml(appointment.name || '—')}`,
    `Телефон: ${escapeHtml(appointment.phone)}`,
    `Заявка: ${escapeHtml(reference)}`,
  ]

  // У заявки вместо услуги и даты — цель. У брони отеля/ресторана — дата и
  // число гостей. Пустые строки не печатаем: менеджер должен видеть, что поля
  // просто нет, а не пропуск в разметке.
  if (isLead) {
    textLines.push(`Цель: ${escapeHtml(appointment.service)}`)
  } else if (isHotel) {
    textLines.push(`Заезд / выезд: ${escapeHtml(appointment.date)}`)
    textLines.push(`Гостей: ${escapeHtml(appointment.service)}`)
  } else if (isRestaurant) {
    textLines.push(`Дата и время: ${escapeHtml(appointment.date)}`)
    textLines.push(`Гостей: ${escapeHtml(appointment.service)}`)
  } else if (isWinery) {
    textLines.push(`Программа: ${escapeHtml(appointment.service)}`)
    if (appointment.date) textLines.push(`Дата и время: ${escapeHtml(appointment.date)}`)
  } else if (isBeauty || isAuto) {
    textLines.push(`Услуга: ${escapeHtml(appointment.service)}`)
    if (appointment.date) textLines.push(`Дата и время: ${escapeHtml(appointment.date)}`)
  } else {
    textLines.push(`Услуга: ${escapeHtml(appointment.service)}`)
    // Время обязательно с Уровня 1: без него администратору снова пришлось бы
    // звонить клиенту. Дату и время печатаем одной строкой — так же, как в
    // карточке виджета.
    textLines.push(`Дата и время: ${appointment.date ? escapeHtml(appointment.date) : '—'}`)
  }

  const text = textLines.join('\n')

  const telegram = await sendTelegram(text, context.chatId)
  logNotification('booking', text, telegram.ok, telegram.error)

  // Телефон клиента — самый важный след. Если saveLead не записал строку
  // (пилот/self-serve без Supabase или сбой), дублируем в файл, даже когда
  // Telegram сработал: по файлу заявку можно восстановить вручную.
  const needsFile = !savedToStore
  const savedToFile = needsFile ? saveLeadToFile({
    client: context.clientName,
    session_id: context.sessionId,
    ...appointment,
    reference,
    source: 'widget_tool',
  }) : false

  // Исходящий вебхук компании: тот же контракт, что в договорённости —
  // { name, phone, date, time, service }. Ошибка вебхука не отменяет заявку:
  // она уже в базе/Telegram, а клиент увидит статус в кабинете.
  const webhook = context.webhookUrl
    ? await deliverLeadWebhook(context.webhookUrl, {
        name: appointment.name,
        phone: appointment.phone,
        date: appointment.date.split(',')[0]?.trim() ?? '',
        time: appointment.time ?? '',
        service: appointment.service,
      })
    : null

  if (webhook && !webhook.ok) {
    console.warn('[widget/chat] webhook delivery failed:', webhook.error)
  }

  if (telegram.ok) {
    // Строкой, а не объектом: Next/Render печатает объект как «{}».
    console.info(
      `[widget/chat] ${context.mode ?? 'booking'} delivered to Telegram (client=${
        context.clientName
      }, details=${details})`,
    )
  } else {
    console.warn('[widget/chat] Telegram booking notification failed:', telegram.error)
  }

  if (savedToStore || telegram.ok || savedToFile || webhook?.ok) {
    return { ok: true, reference, created, bookingStatus }
  }

  return { ok: false, error: telegram.error ?? 'нет доступного канала доставки' }
}

/**
 * transfer_to_human: сессия получает статус «Ожидает менеджера», а в Telegram
 * уходит заметное уведомление. Статус ставим до отправки: даже если Telegram
 * лежит, виджет должен переключиться на опрос и не терять диалог.
 */
async function deliverHumanEscalation(reason: string, context: ChatContext, lastMessage: string): Promise<void> {
  markWaitingForManager({
    sessionId: context.sessionId,
    apiKey: context.apiKey,
    clientName: context.clientName,
    reason,
    lastUserMessage: lastMessage,
  })

  // HITL-метрика: журнал сессий — файловый и живёт на инстансе, для дашборда
  // нужна история эскалаций. Пишем в admin_actions как системное событие.
  void logSystemEvent({
    actor: 'system',
    action: 'hitl_escalation',
    entityType: 'session',
    entityId: context.sessionId,
    details: {
      client: context.clientName,
      reason: reason.slice(0, 300),
      message: lastMessage.slice(0, 300),
    },
  })

  const code = sessionCode(context.sessionId)
  const text = [
    '<b>[ЧЕЛОВЕК] Клиент просит помочь</b>',
    '',
    `Клиент: ${escapeHtml(context.clientName)}`,
    `Сессия: ${escapeHtml(context.sessionId)}`,
    `Код: #${code}`,
    `Причина: ${escapeHtml(reason)}`,
    `Сообщение: ${escapeHtml(lastMessage.slice(0, 400))}`,
    '',
    'Ответьте реплаем на это сообщение — ответ уйдёт клиенту в виджет.',
    `Если реплай недоступен, начните ответ с #${code}.`,
  ].join('\n')

  const telegram = await sendTelegram(text, context.chatId)
  logNotification('human_escalation', text, telegram.ok, telegram.error)

  // Привязка ответа к сессии: без неё менеджер, отвечающий на уведомление,
  // попадал в «последнюю ждущую» сессию (M-8).
  if (telegram.ok && typeof telegram.messageId === 'number') {
    attachTelegramMessage(context.sessionId, telegram.messageId, telegram.chatId)
  }

  if (!telegram.ok) {
    console.warn('[widget/chat] Telegram escalation notification failed:', telegram.error)
  } else {
    console.info('[widget/chat] human escalation delivered to Telegram', {
      client: context.clientName,
      session: context.sessionId,
    })
  }

  // След для проверки демо: если Telegram недоступен, заявка всё равно видна.
  saveLeadToFile({
    client: context.clientName,
    session_id: context.sessionId,
    reason,
    message: lastMessage,
    source: 'widget_human',
    telegram: telegram.ok,
  })
}

/** Пока диалог у менеджера, сообщения клиента пересылаем в Telegram. */
async function forwardWaitingMessage(message: string, context: ChatContext): Promise<void> {
  const code = sessionCode(context.sessionId)
  const text = [
    '<b>💬 Клиент ждёт менеджера</b>',
    '',
    `Клиент: ${escapeHtml(context.clientName)}`,
    `Сессия: ${escapeHtml(context.sessionId)}`,
    `Код: #${code}`,
    `Сообщение: ${escapeHtml(message.slice(0, 400))}`,
    '',
    'Ответьте реплаем на это сообщение или начните ответ с #код.',
  ].join('\n')

  const telegram = await sendTelegram(text, context.chatId)
  logNotification('client_message', text, telegram.ok, telegram.error)

  // Новое уведомление — ещё один якорь для реплая. Старые ID сохраняются,
  // поэтому ответ на первое уведомление тоже найдёт свою сессию.
  if (telegram.ok && typeof telegram.messageId === 'number') {
    attachTelegramMessage(context.sessionId, telegram.messageId, telegram.chatId)
  }
}

function waitingReplyText(message: string): string {
  const language = detectLanguage(message)
  if (language === 'грузинский') {
    return 'ადმინისტრატორი უკვე ჩაერთო დიალოგში. თქვენი შეტყობინება მას გადაეცა.'
  }
  if (language === 'английский') {
    return 'A human administrator has joined the dialog. Your message has been passed to them.'
  }
  return 'Администратор уже подключился к диалогу. Ваше сообщение передано ему.'
}

/** Ответ роута по результату агента: карточка записи, перевод или текст. */
function outcomeResponse(
  outcome: AgentOutcome,
  extra: Record<string, unknown> = {},
  ui: UiBlock[] = [],
): Response {
  const uiFields = ui.length > 0 ? { ui_version: WIDGET_UI_VERSION, ui } : {}

  if (outcome.type === 'booking_card') {
    return jsonResponse(
      {
        type: 'booking_card',
        reply: outcome.reply,
        appointment: outcome.appointment,
        ...(outcome.reference ? { reference: outcome.reference } : {}),
        ...uiFields,
        ...extra,
      },
      200,
    )
  }
  if (outcome.type === 'human_escalation') {
    return jsonResponse(
      {
        type: 'human_escalation',
        status: 'waiting_manager',
        reply: outcome.reply,
        reason: outcome.reason,
        ...uiFields,
        ...extra,
      },
      200,
    )
  }

  if (outcome.type === 'booking_form') {
    // Совместимость: старый виджет (или текстовый фолбэк без tools) ждёт форму.
    // prefill — имя и телефон, если клиент уже назвал их в чате: форма откроется
    // заполненной, и человеку останется нажать «Отправить».
    const prefill = outcome.prefill && Object.keys(outcome.prefill).length > 0 ? outcome.prefill : null
    return jsonResponse(
      {
        type: 'booking_form',
        service: outcome.service,
        reply: outcome.reply,
        ...(prefill ? { prefill } : {}),
        ...uiFields,
        ...extra,
      },
      200,
    )
  }

  // Текстовый ответ модели уходит в браузер посетителя без разметки, но может
  // содержать утёкший системный промпт или ключ (LLM05/LLM07). Фильтр дешёвый
  // и трогает только явные маркеры — иначе он «съедал» бы обычные ответы.
  const filtered = filterModelOutput(outcome.reply)
  if (filtered.leaked) {
    console.warn('[widget/chat] model output with leaked internals blocked')
  }

  return jsonResponse({ reply: filtered.text, ...uiFields, ...extra }, 200)
}

/** Язык блока: detectLanguage возвращает названия, а протокол ждёт код. */
function widgetLanguage(message: string): WidgetLang {
  const language = detectLanguage(message)
  if (language === 'грузинский') return 'ka'
  if (language === 'английский') return 'en'
  return 'ru'
}

/** Обратное к `widgetLanguage`: bookingReply ждёт название языка, не код. */
function widgetLanguageLabel(code: WidgetLang): string {
  if (code === 'ka') return 'грузинский'
  if (code === 'en') return 'английский'
  return 'русский'
}

/**
 * Категория передачи для блока. Свободный `reason` уходит в legacy-поле и
 * Telegram; в UI попадает только категория, без телефона и текста клиента.
 */
function handoffCategory(reason: string): 'requested' | 'knowledge_gap' | 'complaint' | 'unknown' {
  const text = reason.toLowerCase()
  if (/не\s+нашёл|не\s+нашел|нет\s+информации|базе\s+знаний|knowledge\s+gap|outside\s+my\s+knowledge/.test(text)) {
    return 'knowledge_gap'
  }
  if (/жалоб|complaint|недовол/.test(text)) return 'complaint'
  if (/менеджер|администратор|человек|manager|human|operator|ოპერატორ|მენეჯერ/.test(text)) {
    return 'requested'
  }
  return 'unknown'
}

/**
 * UI-блок передачи. Причина категоризируется, менеджер приходит из конфига
 * клиента; для старого виджета остаются legacy `type`/`status`/`reply`.
 */
function handoffUi(outcome: AgentOutcome, message: string, context: ChatContext): UiBlock[] {
  if (outcome.type !== 'human_escalation') return []

  return [
    buildHandoff({
      lang: widgetLanguage(message),
      reasonCategory: handoffCategory(outcome.reason),
      manager: context.manager,
      startedAt: new Date().toISOString(),
    }),
  ]
}

/** Единая точка ответа: добавляет handoff-блок к любому переводу. */
async function passUi(
  outcome: AgentOutcome,
  context: ChatContext,
  message: string,
  language?: WidgetLang,
): Promise<UiBlock[]> {
  if (outcome.type !== 'booking_card' || !outcome.reference) return []
  if (!isCanvasMode(context.mode ?? 'booking')) return []

  const appointment = outcome.appointment
  const [datePart, timePart] = appointment.date.split(',').map((part) => part.trim())
  const date = datePart || ''
  const time = appointment.time || timePart || ''
  const service = appointment.service.trim()

  // Quote-сценарий автосервиса приходит без времени; pass там не нужен.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !service) {
    return []
  }

  const phoneDigits = appointment.phone.replace(/[^\d+]/g, '')
  const callHref = phoneDigits.replace(/\D/g, '').length >= 6 ? `tel:${phoneDigits}` : undefined

  try {
    return [
      await createAppointmentPassBlock({
        reference: outcome.reference,
        lang: language || widgetLanguage(message),
        appointment: {
          date,
          time,
          service,
          phone: appointment.phone,
        },
        callHref,
        status: outcome.bookingStatus ?? 'requested',
      }),
    ]
  } catch (error) {
    // Pass — украшение поверх заявки; если он не собрался, booking_card
    // остаётся и старый виджет/текст работают.
    console.warn(
      '[widget/chat] appointment pass failed:',
      error instanceof Error ? error.message : error,
    )
    return []
  }
}

/** Единая точка ответа: добавляет handoff/pass-блоки к legacy-ответу. */
async function respond(
  outcome: AgentOutcome,
  context: ChatContext,
  message: string,
  extra: Record<string, unknown> = {},
  language?: WidgetLang,
): Promise<Response> {
  const allowUi = context.uiV2 !== false
  const ui: UiBlock[] = allowUi && outcome.type === 'reply' && outcome.ui ? outcome.ui.slice() : []
  if (allowUi) {
    ui.push(...handoffUi(outcome, message, context))
    if (outcome.type === 'human_escalation') {
      void recordWidgetEventInDb({
        clientId: context.accountId ?? null,
        eventType: 'message',
        sessionId: context.sessionId,
        metadata: {
          event: 'handoff_shown',
          reasonCategory: handoffCategory(outcome.reason),
          pilot: context.demo === true,
        },
      })
    }
    if (outcome.type === 'booking_card') {
      ui.push(...(await passUi(outcome, context, message, language)))
    }
  }
  return outcomeResponse(outcome, extra, ui)
}

/** Строка для журнала диалога: карточка и перевод должны читаться человеком. */
function logTextForOutcome(outcome: AgentOutcome): string {
  if (outcome.type === 'booking_card') {
    return `[бронь: ${outcome.appointment.service} · ${outcome.appointment.date}] ${outcome.reply}`.trim()
  }
  if (outcome.type === 'human_escalation') {
    return `[перевод на менеджера: ${outcome.reason}] ${outcome.reply}`.trim()
  }
  if (outcome.type === 'booking_form') {
    return outcome.reply || `[форма записи: ${outcome.service}]`
  }
  return outcome.reply
}

/**
 * Свободные окна для сценария записи (lib/booking.ts).
 *
 * Считаются на каждый запрос, а не кэшируются: в 17:40 сегодняшние слоты уже
 * не должны предлагаться. Если у аккаунта задан ICS-календарь, его занятость
 * вычитается из сетки — бот не предложит время, куда администратор уже
 * записал клиента руками. Ошибка календаря не блокирует запись: работаем по
 * своим слотам и пишем предупреждение в лог.
 *
 * Отель, ресторан и B2B-заявка сюда не ходят: у первых двух время — часть
 * брони, у третьей даты нет вообще. Для них возвращаем undefined, и промпт
 * остаётся прежним.
 */
async function availabilityFor(context: ChatContext): Promise<Availability | undefined> {
  // Сетка нужна всем сценариям «услуга + дата + время»; отель/ресторан/лид
  // живут по своим правилам и сюда не ходят.
  if (!isCanvasMode(context.mode ?? 'booking')) return undefined

  let takenByDate: Record<string, { start: string; end: string }[]> | undefined

  if (context.icsUrl) {
    const busy = await fetchBusySlots(context.icsUrl)
    if (busy.ok) {
      takenByDate = busy.byDate
    } else {
      console.warn('[widget/chat] calendar unavailable:', busy.error)
    }
  }

  try {
    const ownerKey = bookingOwnerKey(context)
    const nowIso = new Date().toISOString()
    const toIso = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
    const bookings = await listActiveBookings(ownerKey, nowIso, toIso)
    const bookingTaken = takenByDateFromBookings(bookings)
    const merged: Record<string, { start: string; end: string }[]> = { ...(takenByDate ?? {}) }
    for (const [date, ranges] of Object.entries(bookingTaken)) {
      merged[date] = [...(merged[date] ?? []), ...ranges]
    }
    takenByDate = merged
  } catch (error) {
    // Не показываем слоты, если хранилище броней недоступно: лучше «нет окон»,
    // чем два подтверждения одного времени.
    console.error(
      '[widget/chat] bookings availability failed:',
      error instanceof Error ? error.message : error,
    )
    return { days: [] }
  }

  return { days: upcomingSlots({ count: 10, workingHours: DEFAULT_WORKING_HOURS, takenByDate }) }
}

/**
 * Один агентный ход для любой ветки (пилот, self-serve, Supabase). Побочные
 * эффекты приходят колбэками: агент не знает, куда именно сохранять заявку.
 */
async function runAgentFor(
  context: ChatContext,
  input: {
    name: string
    knowledge: string
    knowledgeKa?: string
    message: string
    history: ChatHistoryItem[]
    allowFreeFallback?: boolean
    /** Язык интерфейса, выбранный посетителем в шапке виджета. */
    lang?: WidgetLang
  },
  openRouterKey: string,
): Promise<AgentOutcome> {
  return runWidgetAgent(
    {
      name: input.name,
      knowledge: input.knowledge,
      knowledgeKa: input.knowledgeKa,
      message: input.message,
      history: input.history,
      allowFreeFallback: input.allowFreeFallback,
      lang: input.lang,
      availability: await availabilityFor(context),
      mode: context.mode,
      onBookAppointment: (appointment) => deliverAppointment(appointment, context),
      onTransferToHuman: (reason) => deliverHumanEscalation(reason, context, input.message),
    },
    openRouterKey,
  )
}

/** Общий старт диалога: сессия и контекст. */
function contextFor(
  apiKey: string,
  sessionId: string,
  clientName: string,
  options: {
    chatId?: string
    supabase?: SupabaseClient
    demo?: boolean
    mode?: WidgetMode
    webhookUrl?: string
    icsUrl?: string
    manager?: WidgetManager
    accountId?: string | null
    uiV2?: boolean
  } = {},
): ChatContext {
  return {
    apiKey,
    sessionId,
    clientName,
    chatId: options.chatId,
    accountId: options.accountId ?? null,
    supabase: options.supabase,
    demo: options.demo,
    mode: options.mode,
    webhookUrl: options.webhookUrl,
    icsUrl: options.icsUrl,
    manager: options.manager,
    uiV2: options.uiV2,
  }
}

/** Пока сессия ждёт менеджера, бот не зовёт LLM: сообщение уходит менеджеру. */
async function handleWaitingSession(
  context: ChatContext,
  message: string,
): Promise<Response | null> {
  if (!isWaitingForManager(context.sessionId)) return null

  await forwardWaitingMessage(message, context)
  return jsonResponse(
    {
      reply: waitingReplyText(message),
      type: 'waiting_manager',
      status: 'waiting_manager',
    },
    200,
  )
}

/**
 * Подтверждение Booking Canvas: без LLM, но с повторной проверкой слота.
 * Ошибка валидации возвращает 409 и свежий canvas, чтобы человек выбрал другое
 * время; успех — booking_card + pass, как у tool-сценария.
 */
async function handleBookingAction(
  action: BookingActionInput,
  context: ChatContext,
  message: string,
): Promise<Response> {
  const mode = context.mode ?? 'booking'
  if (!isCanvasMode(mode)) {
    return jsonResponse({ error: 'Выбор времени недоступен для этого сценария' }, 409)
  }

  if (isWaitingForManager(context.sessionId)) {
    return jsonResponse(
      { type: 'handoff', error: 'Администратор уже подключился к диалогу' },
      409,
    )
  }

  // Повторный confirm после успеха: слот уже занят нами, поэтому обычная
  // проверка сетки вернула бы 409. Идемпотентный ключ важнее: отдаём ту же
  // заявку/pass, не создавая второй брони.
  const actionIdempotencyKey = normalizeIdempotencyKey(action.idempotency_key)
  if (actionIdempotencyKey) {
    try {
      const existingLead = await findLeadByPayloadKey('idempotency_key', actionIdempotencyKey)
      if (existingLead) {
        const appointment: Appointment = {
          name: action.name,
          phone: action.phone,
          date: `${action.date}, ${action.time}`,
          time: action.time,
          service: action.service,
        }
        const reference = existingLead.payload?.reference
        const outcome: AgentOutcome = {
          type: 'booking_card',
          reply: bookingReply(widgetLanguageLabel(action.lang), appointment),
          appointment,
          ...(typeof reference === 'string' && isBookingReference(reference) ? { reference } : {}),
          bookingStatus:
            existingLead.payload?.booking_status === 'confirmed' ? 'confirmed' : 'requested',
        }
        return respond(outcome, context, message, {}, action.lang)
      }
    } catch (error) {
      console.warn(
        '[widget/chat] action idempotency pre-check failed:',
        error instanceof Error ? error.message : error,
      )
    }
  }

  const availability = await availabilityFor(context)
  const parsed = appointmentFromArgs(
    {
      name: action.name,
      phone: action.phone,
      date: action.date,
      time: action.time,
      service: action.service,
    },
    availability,
  )

  if (!parsed.ok) {
    const blocks: UiBlock[] = []
    if (availability && availability.days.length > 0) {
      try {
        blocks.push(
          buildBookingCanvas({
            availability,
            mode,
            lang: action.lang,
            service: { name: action.service },
            prefill: { name: action.name, phone: action.phone },
            error: {
              code: /занят|вне рабочих|свободно/i.test(parsed.error) ? 'slot_taken' : 'invalid',
              message: parsed.error,
            },
          }),
        )
      } catch (error) {
        console.warn(
          '[widget/chat] booking canvas refresh failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    return jsonResponse(
      {
        reply: parsed.error,
        error: parsed.error,
        ...(blocks.length > 0 ? { ui_version: WIDGET_UI_VERSION, ui: blocks } : {}),
      },
      409,
    )
  }

  let saved: {
    ok: boolean
    error?: string
    reference?: string
    created?: boolean
    bookingStatus?: 'confirmed' | 'requested'
    code?: 'slot_taken'
  }
  try {
    saved = await deliverAppointment(parsed.appointment, context, {
      idempotencyKey: action.idempotency_key,
      surface: 'canvas',
    })
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : 'Не удалось сохранить заявку' },
      502,
    )
  }

  if (!saved.ok) {
    if (saved.code === 'slot_taken' && availability && availability.days.length > 0) {
      const refreshed = await availabilityFor(context)
      const nextAvailability = refreshed && refreshed.days.length > 0 ? refreshed : availability
      const blocks: UiBlock[] = []
      try {
        blocks.push(
          buildBookingCanvas({
            availability: nextAvailability,
            mode,
            lang: action.lang,
            service: { name: action.service },
            prefill: { name: action.name, phone: action.phone },
            error: {
              code: 'slot_taken',
              message: saved.error ?? 'Это время уже занято.',
            },
          }),
        )
      } catch (error) {
        console.warn(
          '[widget/chat] conflict canvas refresh failed:',
          error instanceof Error ? error.message : error,
        )
      }
      return jsonResponse(
        {
          reply: saved.error ?? 'Это время уже занято. Выберите другое.',
          error: saved.error,
          type: 'slot_taken',
          ...(blocks.length > 0 ? { ui_version: WIDGET_UI_VERSION, ui: blocks } : {}),
        },
        409,
      )
    }
    return jsonResponse({ error: saved.error ?? 'Не удалось сохранить заявку' }, 502)
  }

  if (saved.created) {
    recordWidgetEvent(context.apiKey, 'lead')
  }
  void recordWidgetEventInDb({
    clientId: context.accountId ?? null,
    eventType: 'booking',
    sessionId: context.sessionId,
    metadata: {
      event: 'canvas_completed',
      surface: 'canvas',
      mode,
      created: saved.created === true,
      pilot: context.demo === true,
    },
  })

  const outcome: AgentOutcome = {
    type: 'booking_card',
    reply: bookingReply(widgetLanguageLabel(action.lang), parsed.appointment),
    appointment: parsed.appointment,
    reference: saved.reference,
    bookingStatus: saved.bookingStatus,
  }

  return respond(outcome, context, message, {}, action.lang)
}

function escalationReason(message: string): string {
  // Контакты из текущей реплики: если клиент сразу написал «позвоните мне на
  // +995…», менеджер должен увидеть номер в уведомлении, а не искать его в чате.
  return escalationReasonWithContacts(message, undefined, `Клиент просит менеджера: ${message}`)
}

/**
 * Страховка для явной просьбы «позовите человека»: если модель ответила
 * текстом (не вызвала инструмент) или провайдер недоступен, переводим сами.
 * Без этого демо зависело бы от того, вспомнит ли модель про tools.
 */
async function ensureExplicitEscalation(
  outcome: AgentOutcome,
  message: string,
  context: ChatContext,
  wantsHuman: boolean,
): Promise<AgentOutcome> {
  if (!wantsHuman || outcome.type !== 'reply') return outcome

  const reason = escalationReason(message)
  await deliverHumanEscalation(reason, context, message)
  return { type: 'human_escalation', reply: transferReplyText(detectLanguage(message)), reason }
}

/** Ответ, когда LLM упал, но клиент явно просил человека. */
async function escalateWithoutModel(message: string, context: ChatContext): Promise<Response> {
  const reason = escalationReason(message)
  await deliverHumanEscalation(reason, context, message)
  return respond(
    {
      type: 'human_escalation',
      reply: transferReplyText(detectLanguage(message)),
      reason,
    },
    context,
    message,
  )
}

/**
 * Страховка HITL для ответа «не знаю».
 *
 * Промпт требует уточнить задачу и попросить контакт, но на живой модели отказ
 * всё равно проскакивает: «Извините, у меня нет такой информации». Показывать
 * это клиенту нельзя — он уходит к конкуренту. Поэтому любой ответ-признание
 * незнания превращаем в сценарий передачи менеджеру с просьбой оставить
 * телефон или Telegram. Если контакт уже есть, он попадает в уведомление.
 */
async function ensureKnowledgeGapHandoff(
  outcome: AgentOutcome,
  message: string,
  history: ChatHistoryItem[],
  context: ChatContext,
): Promise<AgentOutcome> {
  if (outcome.type !== 'reply' || !isKnowledgeGapReply(outcome.reply)) return outcome

  const contact = customerContacts(message, history)
  const reason = escalationReasonWithContacts(
    message,
    history,
    'Бот не нашёл ответа в базе знаний — нужен менеджер',
  )

  console.info('[widget/chat] knowledge gap — handing off to manager', {
    client: context.clientName,
    hasContact: Boolean(contact),
  })

  await deliverHumanEscalation(reason, context, message)

  return {
    type: 'human_escalation',
    reply: hitlLeadReply(detectLanguage(message), Boolean(contact)),
    reason,
  }
}

/**
 * Внешний вход роута: гарантия JSON-ответа с CORS.
 *
 * Раньше исключение вне try/catch (битый провайдерский ответ, файловый сбой,
 * неожиданная ошибка в цепочке побочных эффектов) отдавало стандартный 500
 * Next без CORS-заголовков. Для виджета на чужом домене это выглядело как
 * обрыв сети, а не как ошибка сервиса. Теперь любой такой сбой становится
 * понятным JSON 503, а traceback уходит в лог и admin_actions.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    return await handleChatRequest(request)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.error('[widget/chat] unhandled request error:', detail)

    void logSystemEvent({
      actor: 'system',
      action: 'api_error',
      entityType: 'api',
      entityId: 'widget_chat',
      details: { message: detail.slice(0, 300) },
    })

    return jsonResponse({ error: 'Сервис ответов временно недоступен', code: 'internal_error' }, 503)
  }
}

async function handleChatRequest(request: Request): Promise<Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    // Битый JSON — ошибка клиента, а не 500 с деталями реализации.
    return jsonResponse({ error: 'Некорректный JSON' }, 400)
  }

  /**
   * Тело проверяется одной схемой (lib/widget-schema.ts). Лишние ключи
   * верхнего уровня отбрасываются: виджет живёт на чужих сайтах, и старый
   * закэшированный сниппет не должен получать 400 из-за нового поля. А вот
   * api_key, сообщение и action проверяются строго — они влияют на деньги,
   * лимиты и запись. Тексты ошибок прежние: на них смотрят логи и документация.
   */
  const parsed = parseChatRequest(body)

  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error }, 400)
  }

  const {
    apiKey: api_key,
    message,
    dialogId,
    action: bookingAction,
    lang: requestedLang,
  } = parsed.request

  // Лимит считается до похода в базу и к LLM: отказ должен быть дешёвым.
  // Три ведра: пара ключ+IP (основное), IP и ключ (против обхода парного).
  const ip = ipOf(request)
  let limit = await checkRateLimit(`chat:pair:${api_key}:${ip}`, CHAT_RATE_LIMIT)
  if (!limit.limited) limit = await checkRateLimit(`chat:ip:${ip}`, CHAT_IP_RATE_LIMIT)
  if (!limit.limited) limit = await checkRateLimit(`chat:key:${api_key}`, CHAT_KEY_RATE_LIMIT)

  if (limit.limited) {
    console.warn('[widget/chat] rate limit exceeded', { ip, retryAfter: limit.retryAfter })
    return jsonResponse(
      { error: 'Слишком много сообщений. Попробуйте через минуту.' },
      429,
      {
        'Retry-After': String(limit.retryAfter),
        'X-RateLimit-Limit': String(limit.limit),
        'X-RateLimit-Remaining': '0',
      },
    )
  }

  const sessionId = sessionIdFrom(dialogId, api_key, ip)
  // История разбирается схемой и сканируется целиком — до Jev и до LLM:
  // подделанная реплика `assistant` не должна донести инструкции до модели.
  const chatHistory = historyFromBody(parsed.request.history)

  /**
   * Гард prompt injection (lib/ai-guard.ts) — дешевле Jev и уж точно дешевле
   * OpenRouter, поэтому стоит до платных вызовов. Блокируются только явные
   * атаки: подделка служебных тегов, извлечение промпта, «забудь инструкции».
   * Слабые признаки (ролевая игра, попытка вытянуть ключ) не блокируют диалог —
   * пишем их в лог и продолжаем: в консультации они встречаются как неудачная
   * шутка, а не как атака.
   *
   * Стоит после лимита намеренно: попытки инъекции тратят квоту, иначе перебор
   * приёмов шёл бы бесплатно.
   */
  if (message) {
    const guard = scanUserInput(message)
    if (guard.decision === 'block') {
      console.warn('[widget/chat] prompt injection blocked', {
        ip,
        categories: guard.categories,
        score: guard.score,
      })
      // Текст ответа не подсказывает, что именно сработало: иначе это бесплатный
      // оракул для подбора обхода.
      return jsonResponse({ reply: GUARD_REFUSAL_REPLY, guarded: true }, 200)
    }
    if (guard.decision === 'flag') {
      console.info('[widget/chat] prompt injection flagged', { ip, categories: guard.categories })
    }
  }

  // Пилотные клиенты (lib/pilot-clients.ts): ни одного запроса в Supabase.
  // Клиент и база знаний берутся из репозитория, диалог пишется в console, а
  // форма записи уходит в Telegram через /api/widget/lead. Так демо и первые
  // платящие клиенты живут без проекта Supabase, который сейчас недоступен.
  const pilot = getPilotClient(api_key)
  if (pilot) {
    // Демо-ключи публичны (они лежат в HTML демо-страниц): без суточного
    // лимита любой мог гонять наш LLM бесконечно (P1 из аудита). 300 диалогов
    // в сутки на ключ: живому демо хватает, скрипту — нет.
    if (pilot.demo) {
      const demoLimit = await checkRateLimit(`widget:pilot-day:${api_key}`, {
        windowMs: 24 * 60 * 60 * 1000,
        max: 300,
      })
      if (demoLimit.limited) {
        console.warn('[widget/chat][pilot] demo daily limit exceeded', { client: pilot.name })
        return jsonResponse(
          { error: 'Демо-лимит на сегодня исчерпан. Напишите нам в Telegram: https://t.me/mono_supporty' },
          429,
        )
      }
    }

    // Домен проверяем только у боевых пилотов: демо-ключ публичен по замыслу,
    // а локальные проверки идут с localhost.
    if (!isPilotOriginAllowed(pilot, request.headers.get('origin'), request.headers.get('referer'))) {
      console.warn('[widget/chat][pilot] domain mismatch', { client: pilot.name })
      return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
    }

    const context = contextFor(api_key, sessionId, pilot.name, {
      chatId: pilot.telegram_chat_id,
      demo: pilot.demo === true,
      // Главная mono. — сценарий заявки: агент спрашивает цель, а не дату.
      mode: pilot.mode,
      manager: pilot.manager,
      uiV2: pilot.uiV2,
    })

    // Confirm из Booking Canvas не зовёт LLM и не зависит от OpenRouter —
    // обрабатываем его до Jev и до проверки ключа провайдера.
    if (bookingAction) return handleBookingAction(bookingAction, context, message)

    // Просьба позвать человека и явный заказ обходят Jev: «Хочу к человеку» и
    // «Хочу заказать сайт» — не офтоп, но классификатор без контекста бизнеса
    // резал их как не-услугу (на проде «Хочу заказать сайт» получало отказ).
    // isLeadIntent теперь шире: «другая задача», «нужно», «проект» — тоже лид.
    const wantsHuman = isEscalationRequest(message)
    const wantsLead = isLeadIntent(message)
    if (!wantsHuman && !wantsLead && !(await checkRelevance(message))) {
      console.info('[widget/chat][pilot] message filtered by Jev', { client: pilot.name })
      return jsonResponse({ reply: offTopicReply(message) }, 200)
    }

    // Счётчик для ежедневной сводки. Считаем только сообщения, дошедшие до
    // модели: офтоп и отказы лимита — не диалог с компанией.
    recordWidgetEvent(api_key, 'message')
    void recordWidgetEventInDb({
      clientId: null,
      eventType: 'message',
      sessionId,
      metadata: { pilot: true, client: pilot.name },
    })

    const pilotKey = process.env.OPENROUTER_API_KEY
    if (!pilotKey) {
      // Без ключа демо показывает понятную заглушку, а боевой клиент получает
      // честную ошибку: показывать клиенту компании текст про «демо-режим» нельзя.
      if (pilot.demo) {
        console.warn('[widget/chat][pilot] OPENROUTER_API_KEY is not set — stub reply')
        return jsonResponse({ reply: demoStubReply(pilot.name), demo: true }, 200)
      }
      console.error('[widget/chat][pilot] OPENROUTER_API_KEY is not set')
      return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 503)
    }

    const waiting = await handleWaitingSession(context, message)
    if (waiting) return waiting

    try {
      let outcome = await runAgentFor(
        context,
        {
          name: pilot.name,
          knowledge: pilot.knowledge,
          knowledgeKa: pilot.knowledge_ka,
          message,
          history: chatHistory,
          allowFreeFallback: pilot.demo === true,
          lang: requestedLang,
        },
        pilotKey,
      )

      outcome = await ensureKnowledgeGapHandoff(outcome, message, chatHistory, context)
      outcome = await ensureExplicitEscalation(outcome, message, context, wantsHuman)

      // Диалог в лог: у пилотов нет chat_logs, но вопросы должно быть видно.
      console.info('[widget/chat][pilot]', {
        client: pilot.name,
        question: message.slice(0, 200),
        outcome: logTextForOutcome(outcome).slice(0, 200),
      })

      return respond(outcome, context, message, { demo: pilot.demo === true })
    } catch (error) {
      const failure = logLlmFailure(error, '[pilot]', pilot.name)
      if (wantsHuman) return escalateWithoutModel(message, context)
      return llmFailureResponse(failure)
    }
  }

  /**
   * Self-serve аккаунт (регистрация на сайте): ключ `sk_live_…`.
   *
   * Здесь же живёт бесплатный лимит: 200 диалогов считаются по уникальным
   * `dialog_id` в журнале аккаунта. Проверка стоит до OpenRouter — иначе
   * исчерпанный лимит продолжал бы тратить деньги на ответы, которые клиент
   * уже не оплатил.
   */
  if (isSelfServeKey(api_key)) {
    const account = await accountByApiKey(api_key)

    if (!account) {
      return jsonResponse({ error: 'Client not found' }, 404)
    }

    if (!account.widgetEnabled) {
      return jsonResponse({ error: 'Виджет выключен в настройках' }, 403)
    }

    // Административная блокировка (миграция 018): неплательщик или нарушитель.
    // Проверяется после выключателя клиента и до расхода лимита/LLM — иначе
    // заблокированный аккаунт продолжал бы тратить токены на ответы.
    if (account.blocked) {
      console.info('[widget/chat][account] blocked', { clientId: account.id })
      return jsonResponse({ error: 'Консьерж временно недоступен' }, 403)
    }

    if (account.domain && !isAllowedOrigin(request.headers.get('origin'), request.headers.get('referer'), account.domain)) {
      console.warn('[widget/chat][account] domain mismatch', { clientId: account.id })
      return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
    }

    const usage = await usageFor(account)
    if (usage.exhausted) {
      // Виджет на сайте компании: лимит закончился — консьерж вежливо замолкает.
      // Владелец видит «Подключите тариф» в кабинете, посетитель — просьбу
      // оставить телефон, чтобы запись не потерялась.
      console.info('[widget/chat][account] free limit exhausted', { clientId: account.id })
      return jsonResponse(
        {
          reply:
            'Извините, консьерж временно недоступен. Пожалуйста, оставьте телефон — мы перезвоним и ответим на вопрос.',
          limit_exhausted: true,
        },
        200,
      )
    }

    const context = contextFor(api_key, sessionId, account.clinicName || 'компании', {
      demo: false,
      accountId: account.id,
      chatId: account.telegramChatId,
      webhookUrl: account.webhookUrl,
      icsUrl: account.icsUrl,
      manager: account.widget?.manager,
      uiV2: account.widget?.uiV2,
    })

    // Подтверждение canvas — до Jev и до проверки ключа OpenRouter.
    if (bookingAction) return handleBookingAction(bookingAction, context, message)

    const wantsHuman = isEscalationRequest(message)
    const wantsLead = isLeadIntent(message)
    if (!wantsHuman && !wantsLead && !(await checkRelevance(message))) {
      return jsonResponse({ reply: offTopicReply(message) }, 200)
    }

    // Метрика диалога: считаем только сообщения, дошедшие до модели.
    recordWidgetEvent(api_key, 'message')
    void recordWidgetEventInDb({
      clientId: account.id,
      eventType: 'message',
      sessionId,
      metadata: { client: account.clinicName || null },
    })

    const openRouterKey = process.env.OPENROUTER_API_KEY
    if (!openRouterKey) {
      console.error('[widget/chat][account] OPENROUTER_API_KEY is not set')
      return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 503)
    }

    const waiting = await handleWaitingSession(context, message)
    if (waiting) return waiting

    let outcome: AgentOutcome
    try {
      outcome = await runAgentFor(
        context,
        {
          name: account.clinicName || 'компании',
          knowledge: account.knowledge || '',
          message,
          history: chatHistory,
          lang: requestedLang,
        },
        openRouterKey,
      )
      outcome = await ensureKnowledgeGapHandoff(outcome, message, chatHistory, context)
      outcome = await ensureExplicitEscalation(outcome, message, context, wantsHuman)
    } catch (error) {
      const failure = logLlmFailure(error, '[account]', account.clinicName)
      if (wantsHuman) return escalateWithoutModel(message, context)
      return llmFailureResponse(failure)
    }

    void appendChatLogs(account.id, sessionId, [
      { role: 'user', message },
      { role: 'assistant', message: logTextForOutcome(outcome) },
    ])

    return respond(outcome, context, message)
  }

  let supabase: SupabaseClient
  try {
    supabase = createServiceClient()
  } catch (error) {
    // Supabase не сконфигурирован (нет env или проект недоступен): 503 с CORS
    // понятнее виджету, чем uncaught-исключение и пустой 500.
    console.error(
      '[widget/chat] supabase client failed:',
      error instanceof Error ? error.message : error,
    )
    return jsonResponse({ error: 'Сервис временно недоступен' }, 503)
  }

  // Find client by api_key
  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('*')
    .eq('api_key', api_key)
    .single()

  if (clientError || !client) {
    // Ключ не найден — типичный признак перебора или устаревшего сниппета.
    // Пишем в лог под системным клиентом, чтобы это было видно в кабинете.
    console.warn('[widget/chat] unknown api_key', { ip, error: clientError?.message })
    await logMessage(supabase, SYSTEM_CLIENT_ID, 'user', message)
    return jsonResponse({ error: 'Client not found' }, 404)
  }

  if (!hasActiveSubscription(client)) {
    console.warn('[widget/chat] subscription inactive', { clientId: client.id, status: client.status })
    return jsonResponse({ error: 'Подписка не активна или истекла' }, 403)
  }

  // Домен проверяем после подписки, но до OpenRouter: неактивному клиенту
  // бессмысленно объяснять что-то про Origin.
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  if (!isAllowedOrigin(origin, referer, client.domain)) {
    console.warn('[widget/chat] domain mismatch', { clientId: client.id, origin, referer, domain: client.domain })
    return jsonResponse({ error: 'Домен не разрешён для этого API-ключа' }, 403)
  }

  const context = contextFor(api_key, sessionId, client.name, {
    supabase,
    demo: false,
  })

  // Подтверждение canvas — до Jev, KB и проверки ключа OpenRouter.
  if (bookingAction) return handleBookingAction(bookingAction, context, message)

  // Фильтр Jev стоит после проверок ключа, подписки и домена: тратить даже
  // дешёвые вызовы классификатора на чужие запросы незачем. Но до чтения
  // базы знаний и OpenRouter — именно здесь экономится основной бюджет.
  // Ошибки внутри checkRelevance считаются «пропустить» (fail-open).
  const wantsHuman = isEscalationRequest(message)
  // Явный заказ/запись/вопрос о цене — не офтоп; см. isLeadIntent в widget-agent.
  const wantsLead = isLeadIntent(message)
  const isRelevant = wantsHuman || wantsLead || (await checkRelevance(message))
  if (!isRelevant) {
    const reply = offTopicReply(message)
    console.info('[widget/chat] message filtered by Jev', { clientId: client.id })

    // Пишем пару в chat_logs, чтобы диалог в кабинете не выглядел оборванным
    // и было видно, какие сообщения отсеял фильтр.
    await logMessage(supabase, client.id, 'user', message)
    await logMessage(supabase, client.id, 'assistant', reply)

    return jsonResponse({ reply }, 200)
  }

  // Legacy-клиенты из таблицы clients не имеют строки в accounts, поэтому
  // событие пишем без client_id: для общей конверсии оно всё равно полезно.
  void recordWidgetEventInDb({
    clientId: null,
    eventType: 'message',
    sessionId,
    metadata: { legacy: true, client: typeof client.name === 'string' ? client.name : null },
  })

  // Fetch knowledge base for this client
  const { data: knowledgeBase, error: kbError } = await supabase
    .from('knowledge_base')
    .select('content')
    .eq('client_id', client.id)
    .maybeSingle()

  if (kbError) {
    console.error('[widget/chat] knowledge_base fetch failed:', kbError.message)
    return jsonResponse({ error: 'Failed to fetch knowledge base' }, 500)
  }

  const knowledgeBaseContent = knowledgeBase?.content || ''

  // OpenRouter: ключ общий на проект, поэтому демо и боевые клиенты идут через
  // один и тот же агент — поведение демо не расходится с продуктом.
  const openRouterKey = process.env.OPENROUTER_API_KEY
  if (!openRouterKey) {
    // Без ключа конструктор OpenAI бросил бы исключение до try/catch, и клиент
    // получил бы 500 без CORS-заголовков вместо понятного ответа.
    console.error('[widget/chat] OPENROUTER_API_KEY is not set')
    return jsonResponse({ error: 'Сервис ответов временно недоступен' }, 500)
  }

  const waiting = await handleWaitingSession(context, message)
  if (waiting) return waiting

  let outcome: AgentOutcome
  try {
    outcome = await runAgentFor(
      context,
      {
        name: client.name,
        knowledge: knowledgeBaseContent,
        message,
        history: chatHistory,
        lang: requestedLang,
      },
      openRouterKey,
    )
    outcome = await ensureKnowledgeGapHandoff(outcome, message, chatHistory, context)
    outcome = await ensureExplicitEscalation(outcome, message, context, wantsHuman)
  } catch (error) {
    // Сеть, лимиты или отозванный ключ OpenRouter: пользователю — понятный
    // отказ с кодом причины, в лог и admin_actions — класс и детали.
    const failure = logLlmFailure(error, '', typeof client.name === 'string' ? client.name : null)
    if (wantsHuman) return escalateWithoutModel(message, context)
    return llmFailureResponse(failure)
  }

  const logText = logTextForOutcome(outcome)
  await logMessage(supabase, client.id, 'user', message)
  await logMessage(supabase, client.id, 'assistant', logText)

  return respond(outcome, context, message)
}

/* -------------------------------------------------------------------------- */
/* Telegram → виджет                                                          */
/* -------------------------------------------------------------------------- */

type TelegramUpdateLike = {
  message?: {
    text?: unknown
    message_id?: unknown
    chat?: { id?: unknown }
    reply_to_message?: { message_id?: unknown }
    from?: { is_bot?: unknown; first_name?: unknown; username?: unknown }
  }
}

/**
 * Входящее сообщение из Telegram (webhook Bot API).
 *
 * Менеджер отвечает реплаем на уведомление о клиенте — ответ уходит ровно в ту
 * сессию, к которой относится это уведомление. Если реплай недоступен, в начале
 * ответа можно указать код `#a1b2c3` из текста уведомления. Без реплая и кода
 * доставляем только при единственной ждущей сессии: выбирать «последнюю
 * ждущую» при нескольких — значит ответить не тому клиенту (M-8).
 *
 * В демо тот же путь проходит scripts/telegram-manager.mjs (getUpdates → файл).
 *
 * Возвращает { ok: false }, когда ждущей сессии нет: писать «ответ доставлен»
 * в таком случае было бы враньём. Неоднозначный ответ — { ok: true, ignored },
 * чтобы Telegram не ретраил его бесконечно; менеджеру уходит подсказка.
 */
export async function handleTelegramUpdate(
  update: unknown,
): Promise<{ ok: boolean; session_id?: string; error?: string; ignored?: string }> {
  const payload = (update ?? {}) as TelegramUpdateLike
  const telegramMessage = payload.message

  // Редактирования, служебные update'ы и сообщения других ботов игнорируем.
  if (!telegramMessage || telegramMessage.from?.is_bot) return { ok: true }

  const text = typeof telegramMessage.text === 'string' ? telegramMessage.text.trim() : ''
  // Команды (/start, /help) — не ответ клиенту. Слэш-команды не пересылаем.
  if (!text || text.startsWith('/')) return { ok: true }

  const rawChatId = telegramMessage.chat?.id
  const chatId =
    typeof rawChatId === 'number' || typeof rawChatId === 'string' ? String(rawChatId) : undefined
  const replyToId = Number(telegramMessage.reply_to_message?.message_id)
  const codeMatch = /^#([a-f0-9]{6})(?:\s+|$)/i.exec(text)
  const code = codeMatch?.[1]

  let target =
    (Number.isFinite(replyToId) ? sessionByTelegramMessage(replyToId, chatId) : null) ??
    (code ? sessionByCode(code) : null)

  // Старые уведомления без message_id: безопасно только при одной ждущей.
  if (!target && !Number.isFinite(replyToId) && !code) {
    target = singleWaitingSession()
  }

  if (!target) {
    console.warn('[widget/chat][telegram] cannot resolve session for manager reply', {
      replyToId: Number.isFinite(replyToId) ? replyToId : null,
      code: code ?? null,
      chatId: chatId ?? null,
    })
    // Подсказка менеджеру: без неё ответ молча теряется.
    await sendTelegram(
      'Не удалось определить диалог. Ответьте реплаем на уведомление о клиенте ' +
        'или начните ответ с кода вида #a1b2c3.',
      chatId,
    )
    return { ok: true, ignored: 'ambiguous' }
  }

  const cleanText = codeMatch ? text.slice(codeMatch[0].length).trim() : text
  if (!cleanText) return { ok: true, ignored: 'empty' }

  const from =
    typeof telegramMessage.from?.first_name === 'string'
      ? telegramMessage.from.first_name
      : typeof telegramMessage.from?.username === 'string'
        ? telegramMessage.from.username
        : undefined

  const firstManagerReply = target.messages.length === 0
  const appended = appendManagerMessage(cleanText, { sessionId: target.sessionId, from })
  if (!appended) {
    return { ok: false, error: 'Диалог уже не ждёт менеджера' }
  }

  if (firstManagerReply) {
    const started = Date.parse(target.createdAt)
    void recordWidgetEventInDb({
      clientId: null,
      eventType: 'message',
      sessionId: appended.session.sessionId,
      metadata: {
        event: 'handoff_first_reply',
        wait_ms: Number.isFinite(started) ? Math.max(0, Date.now() - started) : 0,
      },
    })
  }

  console.info('[widget/chat][telegram] manager reply stored', {
    session: appended.session.sessionId,
    client: appended.session.clientName,
    via: Number.isFinite(replyToId) ? 'reply' : code ? 'code' : 'single-waiting',
  })

  return { ok: true, session_id: appended.session.sessionId }
}
