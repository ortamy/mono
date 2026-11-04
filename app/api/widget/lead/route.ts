import { z } from 'zod'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createServiceClient } from '@/utils/supabase/client'
import { checkRateLimit } from '@/lib/rate-limit'
import { hasActiveSubscription, isAllowedOrigin } from '@/lib/widget-guard'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import { accountByApiKey } from '@/lib/accounts/server'
import { isSelfServeKey } from '@/lib/accounts/types'
import { escapeHtml, sendClientTelegram, sendTelegram } from '@/lib/telegram'
import { recordWidgetEvent } from '@/lib/widget-metrics'
import { saveLead } from '@/lib/leads/server'

/**
 * Заявка из AI-виджета (форма записи, которую возвращает /api/widget/chat).
 *
 * Роут публичный: api_key лежит в HTML страницы клиента, поэтому проверки те же,
 * что у чата — лимит частоты, активная подписка и совпадение домена-хоста.
 * Данные идут в ту же таблицу landing_leads, что и заявки с сайта, но с
 * source = 'widget': в кабинете такие лиды отличаются от лендинговых.
 *
 * У landing_leads нет отдельных колонок под услугу и дату записи, поэтому они
 * складываются в текстовое поле product («Услуга · 2026-10-25»): так заявка
 * читается в дашборде без миграции схемы.
 */

export const runtime = 'nodejs'

const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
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

const schema = z.object({
  api_key: z.string().trim().min(1).max(200),
  name: z.string().trim().min(2, 'Укажите имя').max(255),
  phone: z.string().trim().min(6, 'Укажите телефон').max(50),
  date: z
    .string()
    .trim()
    .max(40)
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Некорректная дата')
    .optional()
    .default(''),
  service: z.string().trim().max(255).optional().default(''),
  /**
   * Цель заявки для сценария «оставить заявку» (B2B-сайт, студия): «сайт»,
   * «дизайн», «ИИ-агент». Пусто — это запись, как у компаний.
   */
  goal: z.string().trim().max(300).optional().default(''),
})

/** Один api_key с одного IP — не больше 5 заявок в 10 минут. */
const LEAD_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 5 }

/**
 * Текст заявки для Telegram.
 *
 * Раньше он собирался в трёх местах (пилот, self-serve, Supabase) и разъезжался
 * при первой же правке. Заявка с `goal` — сценарий «оставить заявку»: дата и
 * услуга не нужны, зато нужно показать цель. Без `goal` — прежний запрос с
 * услугой и датой, поэтому старые клиенты видят ровно тот же формат.
 */
function leadMessage(
  clientName: string,
  data: { name: string; phone: string; service?: string; goal?: string; date?: string },
  options: { demo?: boolean } = {},
): string {
  const lines = [
    `<b>${data.goal ? '📝 Новая заявка' : '📅 Заявка'} из AI-виджета${options.demo ? ' (демо)' : ''}</b>`,
    '',
    `Клиент: ${escapeHtml(clientName)}`,
    `Имя: ${escapeHtml(data.name)}`,
    `Телефон: ${escapeHtml(data.phone)}`,
  ]

  if (data.goal) {
    lines.push(`Цель: ${escapeHtml(data.goal)}`)
  } else {
    lines.push(`Услуга: ${data.service ? escapeHtml(data.service) : '—'}`)
    lines.push(`Дата: ${data.date ? escapeHtml(data.date) : '—'}`)
  }

  return lines.join('\n')
}

/** Строка в landing_leads.product: цель для заявки, услуга+дата для записи. */
function leadDetails(data: { service?: string; goal?: string; date?: string }): string | null {
  return [data.goal || data.service, data.date].filter(Boolean).join(' · ').slice(0, 1000) || null
}

/**
 * Копия заявки владельцу студии.
 *
 * Клиент получает заявку от клиентского бота, но студия должна видеть поток:
 * без копии в админском боте новый лид можно заметить только в базе. Копию
 * отправляем первым сообщением, чтобы её падение не отменяло доставку клиенту;
 * если чат клиента совпадает с TELEGRAM_CHAT_ID, копия не нужна.
 */
async function notifyAdminCopy(
  clientName: string,
  data: { name: string; phone: string; service?: string; goal?: string; date?: string },
  clientChatId: string,
): Promise<void> {
  const adminChatId = (process.env.TELEGRAM_CHAT_ID || '').trim()
  if (!adminChatId || adminChatId === clientChatId) return

  const copy = await sendTelegram(
    `<b>Копия заявки клиента</b>\n\n${leadMessage(clientName, data)}`,
    adminChatId,
  )
  if (!copy.ok) {
    console.warn('[widget/lead] admin copy failed:', copy.error)
  }
}

/** Заявка клиенту: сначала копия студии, затем сообщение клиентским ботом. */
async function deliverToClient(
  clientName: string,
  data: { name: string; phone: string; service?: string; goal?: string; date?: string },
  chatId: string,
) {
  await notifyAdminCopy(clientName, data, chatId)
  return sendClientTelegram(leadMessage(clientName, data), chatId)
}

/**
 * Сохранить заявку в админский стор. Telegram — уведомление, но не база:
 * без этой записи админка не видит лидов, а клиент не может доказать, что
 * заявка была. Ошибка сохранения не должна отменять уже доставленное
 * уведомление, поэтому только логируем.
 */
async function persistLead(
  data: { name: string; phone: string; service?: string; goal?: string; date?: string },
  context: { accountId?: string | null; clientName?: string | null; source: string; payload?: Record<string, unknown> },
): Promise<void> {
  try {
    await saveLead({
      accountId: context.accountId ?? null,
      clientName: context.clientName ?? null,
      name: data.name,
      phone: data.phone,
      service: data.service,
      goal: data.goal,
      visitDate: data.date,
      source: context.source,
      payload: context.payload,
    })
  } catch (error) {
    console.error('[widget/lead] lead persist failed:', error instanceof Error ? error.message : error)
  }
}

/** Демо-ключ Dental House: заявки идут в Telegram, без записи в Supabase. */

/**
 * Резервный приёмник заявок, пока не настроен Telegram-бот (в .env.local
 * сейчас заглушка «ВСТАВЬТЕ-токен-от-botfather»). Каталог с префиксом tmp- уже
 * в .gitignore, поэтому заявки не попадут в репозиторий. Это временный канал
 * для показа; боевой — Telegram.
 */
const DEMO_LEAD_DIR = 'tmp-demo-leads'

function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
}

export async function POST(request: Request) {
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Некорректный JSON' }), {
      status: 400,
      headers: corsJsonHeaders,
    })
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    return new Response(JSON.stringify({ ok: false, error: first?.message ?? 'Проверьте поля формы' }), {
      status: 400,
      headers: corsJsonHeaders,
    })
  }

  const data = parsed.data
  const ip = ipOf(request)

  const limit = await checkRateLimit(`lead:${data.api_key}:${ip}`, LEAD_RATE_LIMIT)
  if (limit.limited) {
    return new Response(JSON.stringify({ ok: false, error: 'Слишком много заявок. Попробуйте позже.' }), {
      status: 429,
      headers: { ...corsJsonHeaders, 'Retry-After': String(limit.retryAfter) },
    })
  }

  // Пилотные клиенты: заявка минует Supabase и уходит в Telegram — в чат самого
  // клиента, если он задан в lib/pilot-clients.ts, иначе в наш общий чат.
  const pilot = getPilotClient(data.api_key)
  if (pilot) {
    if (!isPilotOriginAllowed(pilot, request.headers.get('origin'), request.headers.get('referer'))) {
      console.warn('[widget/lead][pilot] domain mismatch', { client: pilot.name })
      return new Response(JSON.stringify({ ok: false, error: 'Домен не разрешён для этого API-ключа' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    // Демо — админский бот в личный чат основателя: у витрины нет клиента.
    // Боевой пилот с chat_id — клиентский бот клиенту + копия в админский.
    // Пилот без chat_id (сайт самой студии) — админский бот, как раньше.
    const pilotChatId = (pilot.telegram_chat_id || '').trim()
    const telegram =
      pilot.demo === true
        ? await sendTelegram(
            leadMessage(pilot.name, data, { demo: true }),
            pilotChatId,
          )
        : pilotChatId
          ? await deliverToClient(pilot.name, data, pilotChatId)
          : await sendTelegram(leadMessage(pilot.name, data))

    let delivered: 'telegram' | 'file' = 'telegram'

    if (!telegram.ok) {
      // Telegram ещё не настроен — не теряем заявку молча, а кладём в файл и
      // пишем в лог. Для показа этого достаточно; перед боевым запуском
      // подставить настоящие TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.
      try {
        mkdirSync(DEMO_LEAD_DIR, { recursive: true })
        appendFileSync(
          join(DEMO_LEAD_DIR, 'leads.jsonl'),
          JSON.stringify({ at: new Date().toISOString(), client: pilot.name, ...data }) + '\n',
          'utf8',
        )
        console.warn('[widget/lead][pilot] telegram unavailable, lead saved to file:', telegram.error)
        delivered = 'file'
      } catch (fileError) {
        console.error(
          '[widget/lead][pilot] telegram and file fallback both failed:',
          telegram.error,
          fileError instanceof Error ? fileError.message : fileError,
        )
        return new Response(JSON.stringify({ ok: false, error: 'Не удалось отправить заявку' }), {
          status: 502,
          headers: corsJsonHeaders,
        })
      }
    } else {
      // Строкой, а не объектом: лог Next/Render печатает вложенный объект как
      // «{}», и по нему нельзя понять, чья заявка ушла и с какой целью.
      console.info(
        `[widget/lead][pilot] lead delivered to Telegram (client=${pilot.name}, goal=${
          data.goal || data.service || '—'
        })`,
      )
    }

    // Счётчик для ежедневной сводки: сколько заявок реально пришло.
    recordWidgetEvent(data.api_key, 'lead')
    await persistLead(data, {
      clientName: pilot.name,
      source: 'widget-pilot',
      payload: { demo: pilot.demo === true },
    })

    return new Response(JSON.stringify({ ok: true, demo: pilot.demo === true, delivered }), {
      status: 200,
      headers: corsJsonHeaders,
    })
  }

  /**
   * Self-serve аккаунт: заявка уходит в Telegram и, если бот не настроен, в
   * файл. Отдельной таблицы лидов у файлового стора нет — заявки клиента
   * нигде не теряются, потому что путь отказа тот же, что у пилотов.
   */
  if (isSelfServeKey(data.api_key)) {
    const account = await accountByApiKey(data.api_key)

    if (!account) {
      return new Response(JSON.stringify({ ok: false, error: 'Клиент не найден' }), {
        status: 404,
        headers: corsJsonHeaders,
      })
    }

    if (!account.widgetEnabled) {
      return new Response(JSON.stringify({ ok: false, error: 'Виджет выключен в настройках' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    // Административная блокировка (миграция 018): заявки от заблокированного
    // аккаунта не принимаем, иначе бот замолчал бы, а форма продолжала писать
    // лиды в базу неплательщика.
    if (account.blocked) {
      return new Response(JSON.stringify({ ok: false, error: 'Консьерж временно недоступен' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    if (
      account.domain &&
      !isAllowedOrigin(request.headers.get('origin'), request.headers.get('referer'), account.domain)
    ) {
      console.warn('[widget/lead][account] domain mismatch', { clientId: account.id })
      return new Response(JSON.stringify({ ok: false, error: 'Домен не разрешён для этого API-ключа' }), {
        status: 403,
        headers: corsJsonHeaders,
      })
    }

    const clinicName = account.clinicName || 'компании'

    // Заявка уходит в чат клиента клиентским ботом (миграция 077). Пусто —
    // общий чат студии: это fallback для локальной разработки, а не боевой
    // режим. Клиент, который заплатил за «заявки в Telegram», должен получать
    // их сам, от бота кабинета, а не от админского бота студии.
    const clientChatId = (account.telegramChatId || '').trim()
    if (!clientChatId) {
      console.warn(
        '[widget/lead][account] telegram_chat_id пуст — заявка уйдёт в чат студии; заполните «Интеграции» в кабинете',
        { clientId: account.id },
      )
    }
    const telegram = clientChatId
      ? await deliverToClient(clinicName, data, clientChatId)
      : await sendTelegram(leadMessage(clinicName, data))

    if (!telegram.ok) {
      try {
        mkdirSync(DEMO_LEAD_DIR, { recursive: true })
        appendFileSync(
          join(DEMO_LEAD_DIR, 'leads.jsonl'),
          JSON.stringify({ at: new Date().toISOString(), client: clinicName, accountId: account.id, ...data }) + '\n',
          'utf8',
        )
        console.warn('[widget/lead][account] telegram unavailable, lead saved to file:', telegram.error)
      } catch (fileError) {
        console.error(
          '[widget/lead][account] telegram and file fallback both failed:',
          telegram.error,
          fileError instanceof Error ? fileError.message : fileError,
        )
        return new Response(JSON.stringify({ ok: false, error: 'Не удалось отправить заявку' }), {
          status: 502,
          headers: corsJsonHeaders,
        })
      }
    }

    recordWidgetEvent(data.api_key, 'lead')
    await persistLead(data, {
      accountId: account.id,
      clientName: account.clinicName || null,
      source: 'widget-selfserve',
    })

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: corsJsonHeaders,
    })
  }

  let supabase: ReturnType<typeof createServiceClient>
  try {
    supabase = createServiceClient()
  } catch (error) {
    console.error('[widget/lead] supabase client failed:', error instanceof Error ? error.message : error)
    return new Response(JSON.stringify({ ok: false, error: 'Сервис временно недоступен' }), {
      status: 503,
      headers: corsJsonHeaders,
    })
  }

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('*')
    .eq('api_key', data.api_key)
    .single()

  if (clientError || !client) {
    console.warn('[widget/lead] unknown api_key', { ip, error: clientError?.message })
    return new Response(JSON.stringify({ ok: false, error: 'Клиент не найден' }), {
      status: 404,
      headers: corsJsonHeaders,
    })
  }

  if (!hasActiveSubscription(client)) {
    return new Response(JSON.stringify({ ok: false, error: 'Подписка не активна или истекла' }), {
      status: 403,
      headers: corsJsonHeaders,
    })
  }

  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  if (!isAllowedOrigin(origin, referer, client.domain)) {
    console.warn('[widget/lead] domain mismatch', { clientId: client.id, origin, referer })
    return new Response(JSON.stringify({ ok: false, error: 'Домен не разрешён для этого API-ключа' }), {
      status: 403,
      headers: corsJsonHeaders,
    })
  }

  // Услуга/цель и дата — в product: отдельных колонок в landing_leads нет.
  const details = leadDetails(data)

  // Legacy-клиент из Supabase: если у него есть свой чат — клиентский бот,
  // иначе админский, как раньше. Без chat_id не угадываем получателя.
  const legacyChatId =
    typeof (client as { telegram_chat_id?: unknown }).telegram_chat_id === 'string'
      ? (client as { telegram_chat_id: string }).telegram_chat_id.trim()
      : ''
  const telegramPromise = legacyChatId
    ? deliverToClient(client.name, data, legacyChatId)
    : sendTelegram(leadMessage(client.name, data))

  const [insertResult, telegram] = await Promise.all([
    supabase
      .from('landing_leads')
      .insert({
        name: data.name,
        phone: data.phone,
        email: null,
        telegram: null,
        turnover: 'widget',
        marketplaces: [],
        product: details,
        source: 'widget',
        status: 'new',
      })
      .then(({ error }) => ({ ok: !error, error: error?.message })),
    telegramPromise,
  ])

  if (!insertResult.ok) console.error('[widget/lead] landing_leads insert failed:', insertResult.error)

  // Telegram — основной канал уведомления, база — дубль. Если не сработало ни
  // то, ни другое, честно говорим клиенту, что заявка не ушла.
  if (!insertResult.ok && !telegram.ok) {
    console.error('[widget/lead] telegram failed:', telegram.error)
    return new Response(JSON.stringify({ ok: false, error: 'Не удалось отправить заявку' }), {
      status: 502,
      headers: corsJsonHeaders,
    })
  }

  recordWidgetEvent(data.api_key, 'lead')
  await persistLead(data, {
    clientName: client.name,
    source: 'widget-legacy',
    payload: { landingLead: true },
  })

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: corsJsonHeaders,
  })
}
