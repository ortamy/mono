/**
 * Pass для подтверждённой заявки: серверная часть.
 *
 * `.ics` собирается в браузере (там есть Blob и календарь пользователя), а QR
 * генерируется здесь: `qrcode` не должен попадать в 120-килобайтный виджет.
 * QR кодирует только reference/дату/время/услугу — без имени и телефона.
 */

import QRCode from 'qrcode'

import type { WidgetLang } from './widget-config'
import {
  buildAppointmentPass,
  type AppointmentPassBlock,
  type AppointmentPassInput,
} from './widget-ui'

export interface AppointmentPassBuildInput {
  reference: string
  lang: WidgetLang
  appointment: AppointmentPassInput['appointment']
  callHref?: string
  status?: 'requested' | 'confirmed'
}

function qrAlt(lang: WidgetLang): string {
  if (lang === 'ka') return 'ჯავშნის QR'
  if (lang === 'en') return 'Booking QR'
  return 'QR-код записи'
}

/**
 * Собрать pass и, если возможно, добавить PNG-QR. Ошибка QR не отменяет pass:
 * reference всё равно напечатан, а администратор может найти заявку по коду.
 */
export async function createAppointmentPassBlock(
  input: AppointmentPassBuildInput,
): Promise<AppointmentPassBlock> {
  const appointment = input.appointment
  const [datePart, timePart] = appointment.date.split(',').map((part) => part.trim())
  const date = datePart || ''
  const time = appointment.time || timePart || ''
  const qrText = [input.reference, date, time, appointment.service]
    .filter(Boolean)
    .join('|')
    .slice(0, 160)

  let qr: AppointmentPassInput['qr']
  try {
    const dataUrl = await QRCode.toDataURL(qrText, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 96,
      color: { dark: '#0a0a0a', light: '#ffffff' },
    })
    qr = { dataUrl, alt: qrAlt(input.lang), text: qrText }
  } catch (error) {
    console.warn(
      '[widget-pass] QR generation failed:',
      error instanceof Error ? error.message : error,
    )
  }

  return buildAppointmentPass({
    reference: input.reference,
    lang: input.lang,
    status: input.status ?? 'requested',
    appointment: {
      ...appointment,
      callHref: input.callHref,
    },
    qr,
  })
}
