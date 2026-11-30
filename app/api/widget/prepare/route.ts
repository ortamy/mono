import { z } from 'zod'

import { bookingOwnerKey } from '@/lib/bookings'
import { getPilotClient, isPilotOriginAllowed } from '@/lib/pilot-clients'
import { checkRateLimit } from '@/lib/rate-limit'
import { widgetAvailability } from '@/lib/widget-availability'
import type { WidgetLang } from '@/lib/widget-config'
import { normalizeWidgetMode } from '@/lib/widget-config'
import { isCanvasMode, WIDGET_UI_VERSION } from '@/lib/widget-ui'
import {
  buildPreparePayload,
  compactPrepareOutput,
  prepareArgsSchema,
} from '@/lib/webmcp/booking-tool'

/**
 * Подготовка записи для WebMCP-инструмента `mono_prepare_booking`.
 *
 * Что делает: считает свободные окна и отдаёт тот же `booking_canvas`, который
 * рисует чат, — с предзаполненными услугой, именем, телефоном и выбранным
 * слотом. Что НЕ делает: не создаёт бронь, заявку или pass. Запись остаётся на
 * существующем deterministic-пути `booking_confirm` → `handleBookingAction`,
 * который инициирует человек кликом в панели.
 *
 * Почему отдельный роут, а не действие в `/api/widget/chat`. Чат-контракт
 * (`message`, история, LLM, Jev) инструменту не нужен: он бы тянул за собой
 * вопросы «а не офтоп ли это», «а не пора ли звать менеджера» и стоил бы
 * токенов на пустом месте. Здесь один вход и один выход, без модели.
 *
 * Почему только пилотные клиенты. Self-serve аккаунты живут в Supabase и
 * требуют отдельного периметра (подписка, домен, лимиты аккаунта). Пилот
 * Dental House — то, на чём проверяется гипотеза; расширение на аккаунты
 * описано в .arch-notes/2026-11-21-webmcp-preflight.md как шаг после неё.
 *
 * Почему `tool_output` формируется здесь. Инструмент регистрирует vanilla
 * `public/widget.js`, куда TS-модуль не импортируется. Если бы строку для
 * агента собирал скрипт, появилась бы вторая копия контракта — ровно то, от
 * чего мы уходили в остальных местах. Сервер отдаёт готовый текст, виджет
 * возвращает его как есть.
 */

export const runtime = 'nodejs'

/** Тот же CORS, что у config/chat: виджет живёт на чужом домене. */
const corsJsonHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsJsonHeaders, 'Cache-Control': 'no-store', ...headers },
  })
}

/**
 * Envelope + аргументы инструмента одной схемой.
 *
 * `.extend()` у strict-объекта сохраняет strict: лишнее поле в теле запроса —
 * ошибка, а не тихо отброшенное значение. Поля аргументов не дублируются:
 * они приходят из контракта инструмента.
 */
const requestSchema = prepareArgsSchema.extend({
  api_key: z.string().trim().min(1).max(200),
  /** Язык панели: тот же, что у виджета на странице. */
  lang: z.enum(['ru', 'ka', 'en']).catch('ru'),
})

/** Лимит на подготовку: панель можно открывать часто, но не бесконечно. */
const PREPARE_RATE_LIMIT = { windowMs: 10 * 60_000, max: 30 }

/** IP за прокси Render/Fly: первый адрес в X-Forwarded-For. */
function ipOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown'
  return request.headers.get('x-real-ip') ?? 'unknown'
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

export async function POST(request: Request): Promise<Response> {
  // Тело крошечное: услуга, дата, имя. Всё, что больше, — не наш клиент.
  if (Number(request.headers.get('content-length') ?? 0) > 4_000) {
    return json({ ok: false, error: 'Слишком большой запрос.' }, 413)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ ok: false, error: 'Некорректный JSON' }, 400)
  }

  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Некорректный запрос.' },
      400,
    )
  }

  const { api_key, lang, ...args } = parsed.data

  const pilot = getPilotClient(api_key)
  // 404, а не 403: не сообщаем, что ключ существует, если инструмент у него
  // не включён. Включение — поле `webmcp` в конфиге клиента.
  if (!pilot || pilot.webmcp !== true) {
    return json({ ok: false, error: 'Инструмент недоступен для этого ключа.' }, 404)
  }

  // Та же проверка домена, что в config и chat: публичный ключ клиента не
  // должен открывать панель записи с чужого сайта.
  if (!isPilotOriginAllowed(pilot, request.headers.get('origin'), request.headers.get('referer'))) {
    console.warn('[widget/prepare][pilot] domain mismatch', { client: pilot.name })
    return json({ ok: false, error: 'Домен не разрешён для этого API-ключа.' }, 403)
  }

  const ip = ipOf(request)
  const limit = await checkRateLimit(`widget-prepare:${api_key}:${ip}`, PREPARE_RATE_LIMIT)
  if (limit.limited) {
    console.warn('[widget/prepare] rate limit exceeded', { ip, retryAfter: limit.retryAfter })
    return json(
      { ok: false, error: 'Слишком много запросов. Попробуйте через несколько минут.' },
      429,
      { 'Retry-After': String(limit.retryAfter) },
    )
  }

  const mode = normalizeWidgetMode(pilot.mode)
  if (!isCanvasMode(mode)) {
    return json({ ok: false, error: 'Выбор времени недоступен для этого сценария.' }, 409)
  }

  const availability = await widgetAvailability({
    mode,
    ownerKey: bookingOwnerKey({ apiKey: api_key }),
  })

  // undefined — сценарий без сетки (отель/ресторан/лид). Пустая сетка — окон
  // нет: это не ошибка, человеку показываем просьбу оставить телефон.
  if (!availability) {
    return json({ ok: false, error: 'Выбор времени недоступен для этого сценария.' }, 409)
  }

  const payload = buildPreparePayload({ availability, mode, lang: lang as WidgetLang, args })

  return json({
    ok: true,
    ui_version: WIDGET_UI_VERSION,
    ui: payload.ui,
    slots: payload.slots,
    reply: payload.reply,
    // Готовая строка для агента: контракт вывода собирает сервер, а не скрипт.
    tool_output: compactPrepareOutput({ args, payload }),
  })
}
