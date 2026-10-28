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
