import { z } from 'zod';

/**
 * Схема английской формы заявки (/en/contact, /en/web, /en/concierge).
 *
 * Отдельный файл, а не общая lib/validation.ts: русские формы показывают
 * сообщения по-русски, и смешивать словари в одной схеме значит либо
 * подставлять английские тексты в русскую форму, либо наоборот. Набор полей
 * тот же, что у contactFormSchema — имя, контакт, задача, бюджет, согласие.
 *
 * consent хранится строкой 'true' | 'false', как в русской схеме: чекбокс
 * остаётся контролируемым, а сравнение не зависит от приведения типов.
 */
export const enContactFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your name (at least 2 characters)')
    .max(100, 'That name looks too long'),
  contact: z
    .string()
    .trim()
    .min(2, 'Add an email, Telegram handle or phone number')
    .max(100, 'That contact looks too long'),
  task: z
    .string()
    .trim()
    .min(5, 'Describe the task in a few words (at least 5 characters)')
    .max(1000, 'That description looks too long'),
  budget: z.string().optional().or(z.literal('')),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Please accept the privacy policy to send the request' },
  ),
});

export type EnContactFormValues = z.input<typeof enContactFormSchema>;
export type EnContactFormData = z.output<typeof enContactFormSchema>;

/**
 * Схема английской модалки «Turnkey implementation» (/en/concierge).
 *
 * Набор полей совпадает с highTicketFormSchema (lib/validation.ts): имя,
 * телефон, Telegram и согласие. Отдельный объект нужен ради сообщений об
 * ошибках — русские тексты в английской модалке смотрелись бы как баг, а
 * подставлять английские в русскую форму ещё хуже. Телефон обязателен: без
 * него заявку не обработать, даже если Telegram указан.
 */
export const highTicketFormSchemaEn = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your name (at least 2 characters)')
    .max(100, 'That name looks too long'),
  phone: z
    .string()
    .trim()
    .min(1, 'Add a phone number')
    .regex(/^\+?\d[\d\s\-()]{9,}$/, 'That phone number looks off — include the country code'),
  telegram: z.string().trim().max(100, 'That Telegram handle looks too long').optional().default(''),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Please accept the privacy policy to send the request' },
  ),
});

export type HighTicketFormValuesEn = z.input<typeof highTicketFormSchemaEn>;

/**
 * Схема английской формы голосового AI-администратора (/en/voice).
 *
 * Набор полей и значения тарифа те же, что у voiceFormSchema (lib/validation.ts), —
 * иначе сервер получил бы неизвестный plan. Отдельный объект нужен ради
 * английских сообщений об ошибках: русские тексты в EN-форме выглядели бы как баг.
 */
export const voiceFormSchemaEn = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your name (at least 2 characters)')
    .max(100, 'That name looks too long'),
  phone: z
    .string()
    .trim()
    .min(1, 'Add a phone number')
    .regex(/^\+?\d[\d\s\-()]{6,}$/, 'That phone number looks off — include the country code'),
  clinic: z.string().trim().max(160, 'That company name looks too long').optional().default(''),
  plan: z.enum(['pilot', 'turnkey', 'subscription', 'discuss']),
  consent: z.union([z.literal('true'), z.literal('false')]).refine(
    (val) => val === 'true',
    { message: 'Please accept the privacy policy to send the request' },
  ),
});

export type VoiceFormValuesEn = z.input<typeof voiceFormSchemaEn>;
