import { z } from 'zod';

import {
  LEAD_DEVELOPER_SLUG,
  type AgentBrief,
  type LeadDeveloperBrief,
  type RevenueScoutBrief,
} from './types';

/**
 * Брифы карточки агента: одна форма на роль, один общий `brief` в запросе.
 *
 * Почему не общая схема с необязательными полями: два брифа несовместимы
 * (отрасль/город против запроса на фичу), и «широкая» схема молча пропускала
 * бы бриф одной роли в промпт другой. Поэтому маршрут запуска валидирует поле
 * схемой конкретного slug — после того как агент прочитан из стора.
 *
 * Модуль зависит только от zod: его читают и серверный роут, и (в будущем)
 * тесты без Next. Серверных импортов здесь нет.
 */

/** Бриф «Разведчика выручки»: ровно та форма, что была в роуте до этого. */
export const revenueScoutBriefSchema = z.object({
  industry: z.string().trim().min(2, 'Укажите отрасль').max(80),
  city: z.string().trim().min(2, 'Укажите город').max(80),
  icpCount: z.number().int().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(300).optional(),
});

/**
 * Бриф «Ведущего разработчика».
 *
 * Лимиты совпадают с полями модалки (`maxLength` 2000/500): клиент и сервер не
 * должны расходиться в том, что считается валидным. Минимум 10 символов —
 * «добавь кнопку» без объекта приложения даёт мусорное ТЗ; 2 000 — предел, при
 * котором запрос ещё остаётся запросом, а не документом.
 */
export const leadDeveloperBriefSchema = z.object({
  featureRequest: z.string().trim().min(10, 'Опишите фичу: минимум 10 символов').max(2000),
  constraints: z.string().trim().max(500).optional(),
});

export type BriefParseResult =
  | { ok: true; brief: AgentBrief | null }
  | { ok: false; error: string };

/**
 * Разобрать `brief` под конкретного агента.
 *
 * `null`/`undefined` — брифа нет: роль сама решает, брать запрос из инструкции
 * задачи или честно сказать «нужен бриф». Для незнакомого slug сохраняется
 * прежнее поведение (схема разведки): другие роли бриф игнорируют, а ломать
 * запуск из-за лишнего поля было бы регрессией.
 */
export function parseBriefForAgent(slug: string, value: unknown): BriefParseResult {
  if (value === undefined || value === null) return { ok: true, brief: null };

  const schema = slug === LEAD_DEVELOPER_SLUG ? leadDeveloperBriefSchema : revenueScoutBriefSchema;
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте бриф' };
  }
  return { ok: true, brief: parsed.data as RevenueScoutBrief | LeadDeveloperBrief };
}
