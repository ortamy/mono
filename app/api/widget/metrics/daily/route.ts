import { PILOT_CLIENTS } from '@/lib/pilot-clients'
import { sendTelegram } from '@/lib/telegram'
import {
  markSummarySent,
  summaryAlreadySent,
  summaryText,
  tbilisiDateKey,
  widgetTotals,
} from '@/lib/widget-metrics'

/**
 * Ежедневная сводка активности виджета в Telegram.
 *
 * GET /api/widget/metrics/daily/
 *
 * Вызывается из GitHub Actions (см. .github/workflows/keep-alive.yml). Тот же
 * workflow пингует главную, чтобы бесплатный инстанс Render не засыпал, — так
 * один cron закрывает две задачи.
 *
 * Защита от спама — не секрет в URL, а идемпотентность: за один день сводка
 * уходит максимум один раз (файл-маркер tmp-metrics/summary-<дата>.sent).
 * Поэтому эндпоинт можно безопасно оставить публичным: худшее, что сделает
 * случайный запрос, — отправит сводку чуть раньше расписания, и только один раз.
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
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  })
}

export async function GET() {
  const dateKey = tbilisiDateKey()
  const names = Object.fromEntries(PILOT_CLIENTS.map((client) => [client.api_key, client.name]))

  if (summaryAlreadySent(dateKey)) {
    return new Response(JSON.stringify({ ok: true, skipped: 'already-sent', date: dateKey }), {
      status: 200,
      headers: corsJsonHeaders,
    })
  }

  const totals = widgetTotals()
  const empty = totals.open === 0 && totals.message === 0 && totals.lead === 0

  // Пустой день не засоряем чатом: сводку «активности не было» владелец
  // прочитает как шум. Помечаем день отправленным, чтобы не пытаться снова.
  if (empty) {
    markSummarySent(dateKey)
    return new Response(JSON.stringify({ ok: true, skipped: 'no-activity', date: dateKey }), {
      status: 200,
      headers: corsJsonHeaders,
    })
  }

  const result = await sendTelegram(summaryText(dateKey, names))

  if (!result.ok) {
    // Маркер не ставим: следующий запуск попробует отправить снова.
    console.warn('[widget/metrics] daily summary failed:', result.error)
    return new Response(JSON.stringify({ ok: false, error: result.error ?? 'telegram failed' }), {
      status: 502,
      headers: corsJsonHeaders,
    })
  }

  markSummarySent(dateKey)

  return new Response(JSON.stringify({ ok: true, date: dateKey, totals }), {
    status: 200,
    headers: corsJsonHeaders,
  })
}
