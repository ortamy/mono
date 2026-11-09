import { z } from 'zod';

import { normalizeCompetitorUrl } from '@/lib/competitor/url';

import {
  AX_DESIGNER_MODES,
  AX_DESIGNER_SLUG,
  CRAWLER_SLUG,
  FINANCIAL_ANALYST_CURRENCIES,
  FINANCIAL_ANALYST_MAX_HORIZON_MONTHS,
  FINANCIAL_ANALYST_MIN_HORIZON_MONTHS,
  FINANCIAL_ANALYST_SLUG,
  LEAD_DEVELOPER_SLUG,
  OUTREACH_COPYWRITER_SLUG,
  PROMPT_ARCHITECT_SLUG,
  REVENUE_SCOUT_SLUG,
  type AgentBrief,
  type AxDesignerBrief,
  type CrawlerBrief,
  type FinancialAnalystBrief,
  type LeadDeveloperBrief,
  type OutreachCopywriterBrief,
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
 * Модуль зависит только от zod и чистого нормализатора URL конкурента: его
 * читают и серверный роут, и (в будущем) тесты без Next. Серверных импортов
 * здесь нет — `lib/competitor/url.ts` не тянет ни сети, ни базы.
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

/**
 * Бриф «AI Financial Analyst».
 *
 * Клиент присылает описание бизнеса и цифры свободным текстом, а не полями
 * формы: выгрузка из бухгалтерии, письмо, строки «MRR 12k, burn 8k, CAC 300».
 * Поэтому `numbers` — строка, а не таблица чисел: структурировать её значит
 * отвергать половину реальных входов. Границы — от `config.instruction` (1000)
 * и размера контекста промпта: 4 000 на описание бизнеса и 8 000 на цифры
 * хватает на месячную выгрузку, а больше уже не влезает в бюджет ответа модели.
 *
 * `currency` и `horizonMonths` ограничены списком и диапазоном: они попадают в
 * шапку таблиц модели, и произвольная строка сломала бы её.
 */
export const financialAnalystBriefSchema = z.object({
  business: z
    .string()
    .trim()
    .min(20, 'Опишите бизнес: минимум 20 символов')
    .max(4000, 'Описание бизнеса — не длиннее 4000 символов'),
  numbers: z
    .string()
    .trim()
    .min(10, 'Укажите текущие цифры: минимум 10 символов')
    .max(8000, 'Цифры — не длиннее 8000 символов'),
  currency: z.enum(FINANCIAL_ANALYST_CURRENCIES).optional(),
  horizonMonths: z
    .number()
    .int('Горизонт — целое число месяцев')
    .min(FINANCIAL_ANALYST_MIN_HORIZON_MONTHS, 'Минимум 3 месяца')
    .max(FINANCIAL_ANALYST_MAX_HORIZON_MONTHS, 'Максимум 24 месяца')
    .optional(),
  note: z.string().trim().max(500, 'Заметка — не длиннее 500 символов').optional(),
});

/**
 * Бриф Outreach Copywriter: сайт и компания, без которых модель просит данные.
 *
 * `url` принимает и «clinic.ge»: Pre-Flight нормализует адрес, а серверная
 * схема остаётся терпимой к короткой форме — ровно как форма генерации письма
 * в `/api/admin/outreach/generate-email`.
 *
 * `competitorUrl` необязателен, но не «что угодно»: пустая строка допустима
 * (поле не заполнили), а заполненное значение обязано приводиться к публичному
 * http(s)-сайту тем же нормализатором, что и конкурентный апселл. Сравнение
 * «сайт сам с собой» отсекает уже серверная ветка, а не схема.
 */
export const outreachCopywriterBriefSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
  companyName: z.string().trim().min(1, 'Укажите название компании').max(120),
  competitorUrl: z
    .string()
    .trim()
    .max(500, 'Адрес конкурента слишком длинный')
    .refine(
      (value) => value === '' || normalizeCompetitorUrl(value) !== null,
      'Укажите адрес сайта конкурента: https://example.com',
    )
    .optional(),
  language: z.enum(['ru', 'en']).optional(),
  audience: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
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
            : slug === FINANCIAL_ANALYST_SLUG
              ? financialAnalystBriefSchema
              : slug === OUTREACH_COPYWRITER_SLUG
                ? outreachCopywriterBriefSchema
                : slug === REVENUE_SCOUT_SLUG
                  ? revenueScoutBriefSchema
                  : /*
                   * Незнакомый slug получает пустую схему, а не бриф разведки:
                   * иначе `{url, companyName}` другой роли падал бы с 400, а
                   * чужая форма молча уезжала бы в промпт не той роли. Пустой
                   * объект безопасен: роль без Pre-Flight просто не получает
                   * вход и работает по своей инструкции.
                   */
                  z.object({});
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте бриф' };
  }
  const data = parsed.data as Record<string, unknown>;
  return {
    ok: true,
    brief:
      Object.keys(data).length === 0
        ? null
        : (data as unknown as
            | RevenueScoutBrief
            | LeadDeveloperBrief
            | PromptArchitectBrief
            | AxDesignerBrief
            | CrawlerBrief
            | FinancialAnalystBrief
            | OutreachCopywriterBrief),
  };
}
