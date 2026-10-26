import { checkRateLimit } from '@/lib/rate-limit'
import { recordWidgetEvent } from '@/lib/widget-metrics'
import { recordWidgetEventInDb, resolveWidgetClient } from '@/lib/widget-events'

/**
 * Событие открытия виджета.
 *
 * POST /api/widget/metrics  { "api_key": "...", "event": "open" }
 *
 * Зачем отдельный роут: сообщения и заявки уже проходят через свои роуты, и
 * считать их там бесплатно. А «открыл и закрыл, ничего не спросил» нигде не
 * видно — а это самый важный сигнал: значит, приветствие не цепляет.
 *
 * Роут намеренно максимально дешёвый: без тела ответа, без Supabase, без
 * OpenRouter. Виджет шлёт его «выстрелил и забыл», поэтому любая ошибка здесь
 * не должна ломать чат.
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

/** Один ключ с одного IP — не больше 60 открытий в час. */
const METRICS_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 60 }

export async function POST(request: Request) {
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return new Response(JSON.stringify({ ok: false }), { status: 400, headers: corsJsonHeaders })
  }

  const body = (payload ?? {}) as { api_key?: unknown; event?: unknown }
  const apiKey = typeof body.api_key === 'string' ? body.api_key.trim() : ''

  if (!apiKey) {
    return new Response(JSON.stringify({ ok: false }), { status: 200, headers: corsJsonHeaders })
  }

  // Считаем только открытия: остальное приходит из чата и формы, где ложные
  // события исключены самой логикой роутов.
  if (body.event !== 'open') {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: corsJsonHeaders })
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'

  const limit = await checkRateLimit(`metrics:${apiKey}:${ip}`, METRICS_RATE_LIMIT)
  if (limit.limited) {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: corsJsonHeaders })
  }

  // Пишем только за известные ключи: иначе любой желающий набьёт счётчик
  // мусорными строками и сводка станет нечитаемой. Раньше здесь были только
  // пилоты — self-serve открытия терялись при переходе на accounts.
  const resolved = await resolveWidgetClient(apiKey)
  if (!resolved.known) {
    return new Response(JSON.stringify({ ok: false }), { status: 200, headers: corsJsonHeaders })
  }

  try {
    recordWidgetEvent(apiKey, 'open')
  } catch (error) {
    // Статистика не стоит сломанного виджета.
    console.warn('[widget/metrics] record failed:', error instanceof Error ? error.message : error)
  }

  // Старые версии виджета (закэшированные в браузерах посетителей) ходят сюда,
  // поэтому open из legacy-роута тоже попадает в widget_events.
  await recordWidgetEventInDb({
    clientId: resolved.clientId,
    eventType: 'open',
    metadata: { pilot: resolved.pilot, legacy: true },
  })

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: corsJsonHeaders })
}
