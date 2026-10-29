import { z } from 'zod';

/** Схема валидации формы бесплатного UX-аудита (/audit). */
export const auditFormSchema = z.object({
  name: z.string().min(2, 'Имя должно содержать минимум 2 символа').max(100, 'Имя слишком длинное'),
  phone: z.string()
    .min(1, 'Укажите телефон')
    .regex(/^\+?\d[\d\s\-()]{6,}$/, 'Некорректный формат телефона'),
  telegram: z.string().optional().or(z.literal('')),
  product: z.string()
    .optional()
    .or(z.literal(''))
    .refine((val) => val === undefined || val === '' || /^https?:\/\/\S+$/i.test(val), {
      message: 'Некорректная ссылка — добавьте адрес вида https://example.com',
    }),
  turnover: z.string().min(1, 'Выберите диапазон оборота'),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Нужно согласие на обработку персональных данных' },
  ),
});

export type AuditFormValues = z.input<typeof auditFormSchema>;

/** Схема валидации контактной формы (главная, /contact). */
export const contactFormSchema = z.object({
  name: z.string().min(2, 'Имя должно содержать минимум 2 символа').max(100, 'Имя слишком длинное'),
  contact: z.string()
    .min(2, 'Укажите Telegram или телефон')
    .max(100, 'Контакт слишком длинный'),
  task: z.string().min(5, 'Опишите задачу подробнее (минимум 5 символов)').max(1000, 'Задача слишком длинная'),
  budget: z.string().optional().or(z.literal('')),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Нужно согласие на обработку персональных данных' },
  ),
});

export type ContactFormValues = z.input<typeof contactFormSchema>;

/**
 * Схема формы голосового AI-администратора (/voice).
 *
 * Телефон обязателен: внедрение голосового бота обсуждают по звонку, а не по
 * email. Компания необязательна — на тесте спроса человек может оставить только
 * контакт. Тариф приходит в product и разбирается в уведомлении Telegram.
 */
export const voiceFormSchema = z.object({
  name: z.string().trim().min(2, 'Имя должно содержать минимум 2 символа').max(100, 'Имя слишком длинное'),
  phone: z.string()
    .trim()
    .min(1, 'Укажите телефон')
    .regex(/^\+?\d[\d\s\-()]{6,}$/, 'Некорректный формат телефона'),
  clinic: z.string().trim().max(160, 'Слишком длинное название').optional().default(''),
  // Тарифы B2B-лендинга /voice: пилот (тест на ограниченных минутах), внедрение
  // под ключ и подписка на поддержку/минуты. Старое значение 'all' («Всё
  // включено» за 300 GEL/мес) убрано вместе с подписочной моделью.
  plan: z.enum(['pilot', 'turnkey', 'subscription', 'discuss']),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Нужно согласие на обработку персональных данных' },
  ),
});

export type VoiceFormValues = z.input<typeof voiceFormSchema>;

/**
 * Схема модалки «Внедрение под ключ» на /concierge.
 *
 * Заказчик — бизнесмен, а не разработчик: просим только имя, телефон и
 * Telegram. Оборот, бюджет и описание проекта не спрашиваем — это барьер,
 * который снимает менеджер на 20-минутной консультации. Телефон обязателен:
 * без него заявку нельзя обработать, даже если Telegram указан.
 */
export const highTicketFormSchema = z.object({
  name: z.string().trim().min(2, 'Имя должно содержать минимум 2 символа').max(100, 'Имя слишком длинное'),
  phone: z.string()
    .trim()
    .min(1, 'Укажите телефон')
    .regex(/^\+?\d[\d\s\-()]{9,}$/, 'Некорректный формат телефона'),
  telegram: z.string().trim().max(100, 'Telegram слишком длинный').optional().default(''),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Нужно согласие на обработку персональных данных' },
  ),
});

export type HighTicketFormValues = z.input<typeof highTicketFormSchema>;

/**
 * Схема для веб-форм (/web): набор полей задаётся конфигом страницы,
 * поэтому схема собирается динамически из списка полей.
 */
export function buildWebFormSchema(fields: { id: string; type: 'text' | 'url' | 'select'; required?: boolean }[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields) {
    const required = Boolean(field.required);
    let validator: z.ZodTypeAny;
    if (field.type === 'url') {
      validator = z.string().refine(
        (val) => val === '' || /^https?:\/\/\S+$/i.test(val),
        { message: 'Некорректная ссылка — добавьте адрес вида https://example.com' },
      );
    } else if (field.type === 'select') {
      validator = z.string();
    } else {
      validator = z.string().min(1, 'Заполните поле');
    }
    shape[field.id] = required
      ? validator.refine((val: unknown) => typeof val === 'string' && val.trim() !== '', { message: 'Заполните поле' })
      : validator.optional().or(z.literal(''));
  }
  return z.object(shape);
}

export type WebFormValues = Record<string, string>;