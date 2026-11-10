/**
 * Pre-Flight: единый реестр полей и ролей перед запуском агента.
 *
 * Зачем отдельный модуль, а не ещё одна модалка на роль:
 *   • UI, серверная валидация и (в следующей фазе) рендер промпта должны читать
 *     одно описание поля — иначе форма и промпт разъезжаются молча;
 *   • большинство ролей не требуют ввода, но каждая должна пройти Pre-Flight:
 *     `context` — форма с обязательными полями, `confirm` — экран «что будет
 *     проверено», `blocked` — заглушка;
 *   • модуль изоморфный: здесь нет `node:*`, базы и сети, поэтому его читают
 *     и клиентский диалог, и серверные тесты.
 *
 * Схемы брифа для конкретных ролей пока живут в `lib/agents/briefs.ts`: это
 * контракт API, который уже проверен тестами. Реестр задаёт форму и клиентскую
 * валидацию; сервер остаётся источником правды. Когда серверные схемы переедут
 * сюда, менять UI не придётся — поля уже описаны один раз.
 */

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
} from './types';

export { OUTREACH_COPYWRITER_SLUG };

/**
 * AEO-аудитор в реестре. В базе слаг — `client-aeo-auditor`; короткий
 * `aeo-auditor` оставлен алиасом, потому что так роль называют в задачах.
 *
 * Карточка AEO пока запускает свой скан через `/api/aeo-agent/run`; поля ниже
 * нужны для будущего объединения и для проверки, что реестр покрывает роль.
 */
export const AEO_AUDITOR_SLUG = 'client-aeo-auditor';
export const AEO_AUDITOR_ALIAS = 'aeo-auditor';

/** Как ведёт себя запуск роли. */
export type PreflightMode = 'context' | 'confirm' | 'blocked';

/** Тип контрола. `radio` — варианты с пояснением (режим AX-дизайнера). */
export type PreflightFieldKind =
  | 'text'
  | 'textarea'
  | 'url'
  | 'number'
  | 'select'
  | 'radio'
  | 'tags';

export type PreflightFieldId =
  | 'url'
  | 'companyName'
  | 'competitorUrl'
  | 'competitors'
  | 'industry'
  | 'city'
  | 'icpCount'
  | 'note'
  | 'audience'
  | 'language'
  | 'business'
  | 'numbers'
  | 'currency'
  | 'horizonMonths'
  | 'featureRequest'
  | 'idea'
  | 'target'
  | 'mode'
  | 'task'
  | 'query'
  | 'limit'
  | 'constraints'
  | 'clientLabel';

/** Условие «поле обязательно/видно, когда другое поле равно значению». */
export interface PreflightCondition {
  field: PreflightFieldId;
  equals: string;
}

export interface PreflightField {
  id: PreflightFieldId;
  kind: PreflightFieldKind;
  /** Обязательное поле во всех случаях. */
  required?: boolean;
  /** Обязательное только при условии (например, `task` в режиме acceptance). */
  requiredWhen?: PreflightCondition;
  /** Показывать только при условии. Скрытое поле не валидируется и не уходит. */
  visibleWhen?: PreflightCondition;
  minLength?: number;
  maxLength?: number;
  /** Для `number`: границы и целочисленность. */
  min?: number;
  max?: number;
  integer?: boolean;
  rows?: number;
  /** Для `select`/`radio`: допустимые значения. */
  options?: readonly string[];
  /** Для `tags`: сколько значений принимаем. */
  maxItems?: number;
  /** Для `tags`: каждое значение обязано быть http(s)-ссылкой. */
  urlItems?: boolean;
  /** Для `url`/`target`: требовать http(s). */
  httpUrl?: boolean;
  /** Исключение из `httpUrl` по условию (target в orchestration — имя системы). */
  httpUrlUnless?: PreflightCondition;
  /** Значение по умолчанию (языко-независимое). */
  defaultValue?: string;
}

export interface PreflightSpec {
  slug: string;
  mode: PreflightMode;
  fields: readonly PreflightField[];
}

export type PreflightValues = Record<string, string>;
export type PreflightBrief = Record<string, unknown>;

/** Коды ошибок без текста: тексты живут в словаре админки. */
export type PreflightErrorCode = 'required' | 'min' | 'max' | 'number' | 'url' | 'items';

export interface PreflightValidation {
  ok: boolean;
  errors: Partial<Record<PreflightFieldId, PreflightErrorCode>>;
}

/* -------------------------------------------------------------------------- */
/* Спецификации ролей                                                          */
/* -------------------------------------------------------------------------- */

const REVENUE_SCOUT_SPEC: PreflightSpec = {
  slug: REVENUE_SCOUT_SLUG,
  mode: 'context',
  fields: [
    { id: 'industry', kind: 'text', required: true, minLength: 2, maxLength: 80 },
    { id: 'city', kind: 'text', required: true, minLength: 2, maxLength: 80 },
    { id: 'icpCount', kind: 'number', min: 0, max: 1_000_000, integer: true },
    { id: 'note', kind: 'textarea', maxLength: 300, rows: 2 },
  ],
};

const LEAD_DEVELOPER_SPEC: PreflightSpec = {
  slug: LEAD_DEVELOPER_SLUG,
  mode: 'context',
  fields: [
    {
      id: 'featureRequest',
      kind: 'textarea',
      required: true,
      minLength: 10,
      maxLength: 2000,
      rows: 5,
    },
    { id: 'constraints', kind: 'textarea', maxLength: 500, rows: 2 },
  ],
};

const PROMPT_ARCHITECT_SPEC: PreflightSpec = {
  slug: PROMPT_ARCHITECT_SLUG,
  mode: 'context',
  fields: [
    { id: 'idea', kind: 'textarea', required: true, minLength: 10, maxLength: 2000, rows: 6 },
    { id: 'constraints', kind: 'textarea', maxLength: 500, rows: 2 },
  ],
};

const AX_DESIGNER_SPEC: PreflightSpec = {
  slug: AX_DESIGNER_SLUG,
  mode: 'context',
  fields: [
    {
      id: 'mode',
      kind: 'radio',
      required: true,
      options: AX_DESIGNER_MODES,
      defaultValue: 'contract',
    },
    {
      id: 'target',
      kind: 'text',
      required: true,
      minLength: 5,
      maxLength: 300,
      httpUrl: true,
      httpUrlUnless: { field: 'mode', equals: 'orchestration' },
    },
    {
      id: 'task',
      kind: 'textarea',
      minLength: 10,
      maxLength: 300,
      rows: 3,
      visibleWhen: { field: 'mode', equals: 'acceptance' },
      requiredWhen: { field: 'mode', equals: 'acceptance' },
    },
    { id: 'constraints', kind: 'textarea', maxLength: 500, rows: 2 },
  ],
};

const CRAWLER_SPEC: PreflightSpec = {
  slug: CRAWLER_SLUG,
  mode: 'context',
  fields: [
    { id: 'query', kind: 'text', required: true, minLength: 3, maxLength: 120 },
    {
      id: 'limit',
      kind: 'number',
      required: true,
      min: 1,
      max: 20,
      integer: true,
      defaultValue: '10',
    },
  ],
};

/**
 * Outreach Copywriter: единственная роль, которой нужны и сайт, и компания.
 *
 * Без этих двух полей модель получает только инструкцию «напиши письмо» и
 * возвращает «дайте URL и название компании» — ровно тот отчёт, который
 * Pre-Flight должен убрать.
 *
 * `competitorUrl` — необязательное усиление Competitor Hook: пустое поле
 * валидно и уходит из брифа, заполненное обязано быть http(s)-адресом. Проверка
 * «не тот же сайт» живёт на сервере (`runCompetitorComparison`): она требует
 * нормализации URL и не должна превращать форму в головоломку.
 */
const OUTREACH_COPYWRITER_SPEC: PreflightSpec = {
  slug: OUTREACH_COPYWRITER_SLUG,
  mode: 'context',
  fields: [
    {
      id: 'url',
      kind: 'url',
      required: true,
      minLength: 3,
      maxLength: 500,
      httpUrl: true,
    },
    { id: 'companyName', kind: 'text', required: true, minLength: 1, maxLength: 120 },
    {
      id: 'competitorUrl',
      kind: 'url',
      minLength: 3,
      maxLength: 500,
      httpUrl: true,
    },
    {
      id: 'language',
      kind: 'select',
      options: ['ru', 'en'],
      defaultValue: 'ru',
    },
    { id: 'audience', kind: 'text', maxLength: 120 },
    { id: 'note', kind: 'textarea', maxLength: 500, rows: 2 },
  ],
};

const FINANCIAL_ANALYST_SPEC: PreflightSpec = {
  slug: FINANCIAL_ANALYST_SLUG,
  mode: 'context',
  fields: [
    { id: 'business', kind: 'textarea', required: true, minLength: 20, maxLength: 4000, rows: 5 },
    { id: 'numbers', kind: 'textarea', required: true, minLength: 10, maxLength: 8000, rows: 5 },
    {
      id: 'currency',
      kind: 'select',
      options: FINANCIAL_ANALYST_CURRENCIES,
      defaultValue: 'USD',
    },
    {
      id: 'horizonMonths',
      kind: 'number',
      min: FINANCIAL_ANALYST_MIN_HORIZON_MONTHS,
      max: FINANCIAL_ANALYST_MAX_HORIZON_MONTHS,
      integer: true,
      defaultValue: '12',
    },
    { id: 'note', kind: 'textarea', maxLength: 500, rows: 2 },
  ],
};

const AEO_AUDITOR_SPEC: PreflightSpec = {
  slug: AEO_AUDITOR_SLUG,
  mode: 'context',
  fields: [
    { id: 'url', kind: 'url', required: true, minLength: 3, maxLength: 500, httpUrl: true },
    {
      id: 'competitors',
      kind: 'tags',
      maxItems: 3,
      urlItems: true,
    },
    { id: 'clientLabel', kind: 'text', maxLength: 120 },
  ],
};

/**
 * Поля «экрана подтверждения» для ролей без обязательного ввода.
 * Поля «экрана подтверждения» для ролей без обязательного ввода.
 *
 * Намеренно пусто: заметка, которая не уходит в промпт, — обманка. Если роли
 * понадобится вход, он описывается явной спецификацией, а не необязательным
 * полем «для галочки».
 */
const CONFIRM_FIELDS: readonly PreflightField[] = [];

const ROLE_SPECS: Record<string, PreflightSpec> = {
  [REVENUE_SCOUT_SLUG]: REVENUE_SCOUT_SPEC,
  [LEAD_DEVELOPER_SLUG]: LEAD_DEVELOPER_SPEC,
  [PROMPT_ARCHITECT_SLUG]: PROMPT_ARCHITECT_SPEC,
  [AX_DESIGNER_SLUG]: AX_DESIGNER_SPEC,
  [CRAWLER_SLUG]: CRAWLER_SPEC,
  [OUTREACH_COPYWRITER_SLUG]: OUTREACH_COPYWRITER_SPEC,
  [FINANCIAL_ANALYST_SLUG]: FINANCIAL_ANALYST_SPEC,
  /*
   * AEO-аудитор: реальный слаг из базы — `client-aeo-auditor`. Регистрация по
   * нему обязательна: `preflightSpecFor(agent.slug)` вызывается с настоящим
   * слагом, и запись только по алиасу отдавала бы пустой `confirm` — то есть
   * запуск роли без сайта и конкурентов, но общим роутом (другой продукт).
   * Короткий алиас остаётся для старых задач и внешних вызовов.
   */
  [AEO_AUDITOR_SLUG]: AEO_AUDITOR_SPEC,
  [AEO_AUDITOR_ALIAS]: AEO_AUDITOR_SPEC,
};

/**
 * Спецификация роли. Незнакомый слаг не получает «запуск одним кликом»:
 * возвращается `confirm` с необязательной заметкой — это дешевле, чем ещё один
 * отчёт-вопрос и новая ветка в UI на каждую роль.
 */
export function preflightSpecFor(slug: string): PreflightSpec {
  return ROLE_SPECS[slug] ?? { slug, mode: 'confirm', fields: CONFIRM_FIELDS };
}

/** Список слагов, для которых описан явный контекст (для тестов и аудита). */
export const PREFLIGHT_SLUGS: readonly string[] = Object.keys(ROLE_SPECS);

/** Есть ли у роли обязательные поля (карточка может показать «нужен контекст»). */
export function hasRequiredPreflightFields(spec: PreflightSpec): boolean {
  return spec.fields.some((field) => field.required === true || field.requiredWhen !== undefined);
}

/* -------------------------------------------------------------------------- */
/* Условия, видимость, обязательность                                           */
/* -------------------------------------------------------------------------- */

function conditionMatches(condition: PreflightCondition, values: PreflightValues): boolean {
  return (values[condition.field] ?? '') === condition.equals;
}

export function isFieldVisible(field: PreflightField, values: PreflightValues): boolean {
  return field.visibleWhen ? conditionMatches(field.visibleWhen, values) : true;
}

export function isFieldRequired(field: PreflightField, values: PreflightValues): boolean {
  if (field.required) return true;
  return field.requiredWhen ? conditionMatches(field.requiredWhen, values) : false;
}

export function visibleFields(spec: PreflightSpec, values: PreflightValues): PreflightField[] {
  return spec.fields.filter((field) => isFieldVisible(field, values));
}

/** Все обязательные поля, которые ещё пусты. Нужны для disabled-состояния CTA. */
export function missingRequiredFields(
  spec: PreflightSpec,
  values: PreflightValues,
): PreflightField[] {
  return visibleFields(spec, values).filter(
    (field) => isFieldRequired(field, values) && !(values[field.id] ?? '').trim(),
  );
}

/** Значения по умолчанию из спецификации. Копийные дефолты добавляет диалог. */
export function defaultPreflightValues(spec: PreflightSpec): PreflightValues {
  const values: PreflightValues = {};
  for (const field of spec.fields) {
    if (field.defaultValue !== undefined) values[field.id] = field.defaultValue;
  }
  return values;
}

/* -------------------------------------------------------------------------- */
/* Валидация и приведение                                                      */
/* -------------------------------------------------------------------------- */

function splitTags(value: string): string[] {
  return value
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function looksLikeHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return looksLikeHttpUrl(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Проверка формы. Ошибки — коды, а не тексты: один и тот же код переводится
 * в RU/EN в диалоге, и модуль остаётся изоморфным.
 */
export function validatePreflight(
  spec: PreflightSpec,
  values: PreflightValues,
): PreflightValidation {
  const errors: Partial<Record<PreflightFieldId, PreflightErrorCode>> = {};

  for (const field of visibleFields(spec, values)) {
    const raw = (values[field.id] ?? '').trim();
    if (!raw) {
      if (isFieldRequired(field, values)) errors[field.id] = 'required';
      continue;
    }

    if (field.minLength !== undefined && raw.length < field.minLength) {
      errors[field.id] = 'min';
      continue;
    }
    if (field.maxLength !== undefined && raw.length > field.maxLength) {
      errors[field.id] = 'max';
      continue;
    }

    if (field.kind === 'number') {
      const number = Number(raw);
      if (
        !Number.isFinite(number) ||
        (field.integer === true && !Number.isInteger(number)) ||
        (field.min !== undefined && number < field.min) ||
        (field.max !== undefined && number > field.max)
      ) {
        errors[field.id] = 'number';
        continue;
      }
    }

    const skipHttpCheck = field.httpUrlUnless ? conditionMatches(field.httpUrlUnless, values) : false;
    if (field.httpUrl === true && !skipHttpCheck && !looksLikeHttpUrl(raw)) {
      errors[field.id] = 'url';
      continue;
    }

    if (field.kind === 'tags' && field.maxItems !== undefined) {
      const tags = splitTags(raw);
      if (tags.length > field.maxItems) {
        errors[field.id] = 'items';
        continue;
      }
      if (field.urlItems === true && tags.some((tag) => !looksLikeHttpUrl(tag))) {
        errors[field.id] = 'url';
      }
    }
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

/**
 * Привести строки формы к JSON-брифу: числа — числами, теги — массивом,
 * URL — с http(s), пустые необязательные поля — не отправлять.
 */
export function toPreflightBrief(spec: PreflightSpec, values: PreflightValues): PreflightBrief {
  const brief: PreflightBrief = {};

  for (const field of visibleFields(spec, values)) {
    const raw = (values[field.id] ?? '').trim();
    if (!raw) continue;

    if (field.kind === 'number') {
      brief[field.id] = Number(raw);
      continue;
    }

    if (field.kind === 'tags') {
      const tags = splitTags(raw);
      const skipHttpCheck = field.httpUrlUnless
        ? conditionMatches(field.httpUrlUnless, values)
        : false;
      brief[field.id] =
        field.urlItems === true && !skipHttpCheck ? tags.map(normalizeUrl) : tags;
      continue;
    }

    if (field.kind === 'url' || (field.httpUrl === true && !field.httpUrlUnless)) {
      brief[field.id] = normalizeUrl(raw);
      continue;
    }

    brief[field.id] = raw;
  }

  return brief;
}
