import { z } from 'zod';

import {
  AX_DESIGNER_MODES,
  AX_DESIGNER_SLUG,
  CRAWLER_SLUG,
  LEAD_DEVELOPER_SLUG,
  PROMPT_ARCHITECT_SLUG,
  type AgentBrief,
  type AxDesignerBrief,
  type CrawlerBrief,
  type LeadDeveloperBrief,
  type PromptArchitectBrief,
  type RevenueScoutBrief,
} from './types';

/**
 * Брифы карточки агента: одна форма на роль, один общий `brief` в запросе.
 *
 * Почему не общая схема с необязательными полями: два брифа несовместимы
 * (отрасль/город против запроса на фичу или идеи), и «широкая» схема молча
 * пропускала бы бриф одной роли в промпт другой. Поэтому маршрут запуска
 * валидирует поле схемой конкретного slug — после того как агент прочитан из
 * стора.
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

/**
 * Бриф «Prompt Architect».
 *
 * `idea` — свободная формулировка владельца, а не техническая постановка:
 * «хочу X для Y, чтобы Z». Минимум 10 символов отсекает «кнопку» без объекта
 * приложения, 2 000 — предел, при котором текст остаётся идеей, а не ТЗ.
 * `constraints` повторяет лимит брифа ведущего разработчика (500): те же поля
 * модалки и то же правило «клиент и сервер не расходятся».
 */
export const promptArchitectBriefSchema = z.object({
  idea: z.string().trim().min(10, 'Опишите идею: минимум 10 символов').max(2000),
  constraints: z.string().trim().max(500).optional(),
});

/**
 * Бриф «AX-дизайнера».
 *
 * `target` — URL сайта для `contract`/`acceptance` или имя внутренней системы
 * для `orchestration`; `task` обязательна только в acceptance. Проверка URL
 * здесь, а не в промпте: админская форма не должна отправлять роль к «сайту»
 * без схемы, а сервер — тратить вызов модели на невалидный вход.
 *
 * `superRefine`, а не два union-объекта: форма одна, а различаются требования
 * к полям по режиму. Две схемы пришлось бы синхронизировать при каждом новом
 * режиме.
 */
export const axDesignerBriefSchema = z
  .object({
    target: z.string().trim().min(5, 'Укажите сайт или систему: минимум 5 символов').max(300),
    mode: z.enum(AX_DESIGNER_MODES),
    task: z.string().trim().max(300).optional(),
    constraints: z.string().trim().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === 'acceptance' && (value.task ?? '').length < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['task'],
        message: 'Опишите задачу агента: минимум 10 символов',
      });
    }
    if (value.mode !== 'orchestration' && !/^https?:\/\//i.test(value.target)) {
      ctx.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Укажите http(s)-адрес сайта',
      });
    }
  });

/**
 * Бриф «Краулера базы»: поисковый запрос и сколько карточек разобрать.
 *
 * Почему лимит 20, а не 200 как в CLI: одна карточка Maps занимает 7–12 секунд
 * (навигация + пауза + иногда запрос на сайт за почтой). 20 карточек — это
 * 140–240 секунд, то есть ровно бюджет дедлайна роута. Больше — гарантированный
 * обрыв на середине в вебе, где нет фонового воркера.
 *
 * `query` уходит в URL, поэтому запрещены управляющие символы и переводы строк:
 * они не нужны для поиска, но ломают лог и заголовки.
 */
export const crawlerBriefSchema = z.object({
  query: z
    .string()
    .trim()
    .min(3, 'Опишите запрос: минимум 3 символа')
    .max(120, 'Запрос слишком длинный')
    .refine((value) => !/[\u0000-\u001F\u007F]/.test(value), 'Уберите управляющие символы'),
  limit: z.coerce
    .number()
    .int('Лимит — целое число')
    .min(1, 'Минимум одна карточка')
    .max(20, 'Максимум 20 карточек за запуск'),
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

  const schema =
    slug === LEAD_DEVELOPER_SLUG
      ? leadDeveloperBriefSchema
      : slug === PROMPT_ARCHITECT_SLUG
        ? promptArchitectBriefSchema
        : slug === AX_DESIGNER_SLUG
          ? axDesignerBriefSchema
          : slug === CRAWLER_SLUG
            ? crawlerBriefSchema
            : revenueScoutBriefSchema;
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте бриф' };
  }
  return {
    ok: true,
    brief: parsed.data as
      | RevenueScoutBrief
      | LeadDeveloperBrief
      | PromptArchitectBrief
      | AxDesignerBrief
      | CrawlerBrief,
  };
}
