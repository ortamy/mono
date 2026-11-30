import {
  DEFAULT_WORKING_HOURS,
  upcomingSlots,
  type Availability,
  type TimeRange,
} from './booking'
import { listActiveBookings, takenByDateFromBookings } from './bookings'
import { fetchBusySlots } from './integrations/calendar'
import type { WidgetMode } from './widget-config'
import { isCanvasMode } from './widget-ui'

/**
 * Свободные окна для сценария записи — одно место на весь продукт.
 *
 * Раньше эта логика жила приватной функцией в `app/api/widget/chat/route.ts`.
 * Шаг Б добавил второго потребителя — детерминированный prepare-роут для
 * WebMCP-инструмента, — и копировать сюда 40 строк с календарём и бронями было
 * нельзя: расхождение в занятости означало бы «виджет предлагает время, которое
 * сам же и занял».
 *
 * Правила:
 *   • сетка считается на каждый запрос, а не кэшируется: в 17:40 сегодняшние
 *     слоты уже не должны предлагаться;
 *   • занятость ICS-календаря аккаунта вычитается из сетки — бот не предложит
 *     время, куда администратор записал клиента руками;
 *   • ошибка календаря не блокирует запись: работаем по своим слотам;
 *   • ошибка хранилища броней, наоборот, закрывает окна (`days: []`): лучше
 *     «нет окон», чем два подтверждения одного времени.
 *
 * Отель, ресторан и B2B-заявка сюда не ходят: у первых двух время — часть
 * брони, у третьей дат нет вовсе. Для них возвращается `undefined`, и вызывающий
 * оставляет свой сценарий.
 */
export async function widgetAvailability(input: {
  mode?: WidgetMode
  /** ICS-календарь аккаунта: занятость, заведённая вне виджета. */
  icsUrl?: string
  /** Ключ владельца из `bookingOwnerKey` — считает вызывающий. */
  ownerKey: string
}): Promise<Availability | undefined> {
  if (!isCanvasMode(input.mode ?? 'booking')) return undefined

  let takenByDate: Record<string, TimeRange[]> | undefined

  if (input.icsUrl) {
    const busy = await fetchBusySlots(input.icsUrl)
    if (busy.ok) {
      takenByDate = busy.byDate
    } else {
      console.warn('[widget-availability] calendar unavailable:', busy.error)
    }
  }

  try {
    const nowIso = new Date().toISOString()
    const toIso = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString()
    const bookings = await listActiveBookings(input.ownerKey, nowIso, toIso)
    const bookingTaken = takenByDateFromBookings(bookings)
    const merged: Record<string, TimeRange[]> = { ...(takenByDate ?? {}) }
    for (const [date, ranges] of Object.entries(bookingTaken)) {
      merged[date] = [...(merged[date] ?? []), ...ranges]
    }
    takenByDate = merged
  } catch (error) {
    // Не показываем слоты, если хранилище броней недоступно: лучше «нет окон»,
    // чем два подтверждения одного времени.
    console.error(
      '[widget-availability] bookings availability failed:',
      error instanceof Error ? error.message : error,
    )
    return { days: [] }
  }

  return { days: upcomingSlots({ count: 10, workingHours: DEFAULT_WORKING_HOURS, takenByDate }) }
}
