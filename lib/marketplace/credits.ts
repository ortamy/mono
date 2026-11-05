import type { AgentRunMode } from './capabilities';
import type { MarketplaceLimits } from './types';

/**
 * Кредиты — единица счёта маркетплейса (миграция 088).
 *
 * Почему не «вызов инструмента» (как у Adspirer): число вызовов выбирает модель,
 * поэтому счёт был бы непредсказуемым, а агент, сэкономивший вызовы, давал бы
 * худший результат. Наш атомарный факт — прогон: один бриф → один результат.
 * Вес прогона детерминирован и считается сервером, а не моделью:
 *
 *   base 1
 *   + (страниц − 1)
 *   + каждый артефакт, прошедший валидацию
 *   + 2 за режим acceptance (сценарий end-to-end)
 *
 * Вызовы инструментов внутри прогона не биллингуются — они ограничены
 * `maxToolCallsPerRun` как cost guard. Это же делает кредит понятным клиенту:
 * «этот аудит стоит 4 задачи», а не «модель сделала 11 вызовов».
 */

/** Потолок на прогон, если тариф его не задал. Дороже одного прогона не бывает. */
export const DEFAULT_MAX_CREDITS_PER_RUN = 8;

/** Бюджет инструментов на прогон по умолчанию (cost guard, не биллинг). */
export const DEFAULT_MAX_TOOL_CALLS_PER_RUN = 6;

/** Минимум за любой прогон: даже «пустой» отчёт стоит один кредит. */
const MIN_CREDITS = 1;

/** Надбавка за приёмку: прогон сценария и проверка дороже анализа. */
const ACCEPTANCE_BONUS = 2;

/**
 * Кредитный лимит периода.
 *
 * Порядок: явные `creditsPerMonth` → `runsPerMonth` → 0. Ноль — закрытый запуск,
 * а не «безлимит»: кредиты — это деньги, и отсутствие настройки не должно
 * раздавать бесплатные прогоны. Именно эта ветка закрывает старый баг
 * mindful/super-smart, где `runsPerMonth = null` при цене 0.
 */
export function creditLimit(limits: MarketplaceLimits | null | undefined): number {
  if (!limits) return 0;

  const explicit = limits.creditsPerMonth;
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    return Math.max(0, Math.round(explicit));
  }

  const runs = limits.runsPerMonth;
  if (typeof runs === 'number' && Number.isFinite(runs)) {
    return Math.max(0, Math.round(runs));
  }

  return 0;
}

/** Потолок кредитов на один прогон: из тарифа либо безопасный дефолт. */
export function maxCreditsPerRun(limits: MarketplaceLimits | null | undefined): number {
  const cap = limits?.maxCreditsPerRun;
  if (typeof cap === 'number' && Number.isFinite(cap) && cap >= MIN_CREDITS) {
    // 50 — защита от опечатки в JSONB: один прогон не должен стоить как подписка.
    return Math.min(Math.round(cap), 50);
  }
  return DEFAULT_MAX_CREDITS_PER_RUN;
}

/** Бюджет вызовов инструментов на прогон. Не биллинг: только предохранитель. */
export function maxToolCallsPerRun(limits: MarketplaceLimits | null | undefined): number {
  const configured = limits?.maxToolCallsPerRun;
  if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 0) {
    return Math.min(Math.round(configured), 64);
  }
  return DEFAULT_MAX_TOOL_CALLS_PER_RUN;
}

function bonusFor(mode: AgentRunMode): number {
  return mode === 'acceptance' ? ACCEPTANCE_BONUS : 0;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(Math.round(value), max));
}

/**
 * Верхняя граница стоимости прогона — списывается резервом **до** вызова модели.
 *
 * Если `maxPagesPerRun = null` (старый «безлимит»), планируем до потолка кредитов:
 * иначе settle обрезал бы факт по резерву и мы бы недосчитали за страницы.
 */
export function plannedCredits(input: {
  limits: MarketplaceLimits;
  mode: AgentRunMode;
}): number {
  const { limits, mode } = input;
  const cap = maxCreditsPerRun(limits);

  const pages =
    limits.maxPagesPerRun === null
      ? cap
      : Math.max(1, Math.min(Math.round(limits.maxPagesPerRun), cap));
  const artifacts = Math.min(limits.artifacts?.length ?? 0, cap);

  return clamp(MIN_CREDITS + (pages - 1) + artifacts + bonusFor(mode), MIN_CREDITS, cap);
}

/**
 * Фактическая стоимость завершённого прогона.
 *
 * `pages` — сколько страниц реально прочитано (AX-дизайнер читает одну),
 * `artifacts` — сколько файлов прошло гейт тарифа и сохранилось. Невалидные
 * артефакты не считаются: их нет в `agent_artifacts`.
 */
export function actualCredits(input: {
  limits: MarketplaceLimits;
  mode: AgentRunMode;
  pages?: number;
  artifacts?: number;
}): number {
  const { limits, mode } = input;
  const cap = maxCreditsPerRun(limits);
  const pages = clamp(input.pages ?? 1, 1, cap);
  const artifacts = clamp(input.artifacts ?? 0, 0, cap);

  return clamp(MIN_CREDITS + (pages - 1) + artifacts + bonusFor(mode), MIN_CREDITS, cap);
}

/**
 * Разница между резервом и фактом: отрицательная — возврат клиенту.
 * Одна формула на сервер, тест и будущий UI чека, чтобы не разошлись.
 */
export function settleDelta(planned: number, actual: number): number {
  return clamp(actual, 0, Math.max(0, planned)) - planned;
}

/**
 * Начало текущего календарного месяца в UTC.
 *
 * Одна функция на сервер и кабинет: локальная полночь против UTC дала бы
 * клиенту разный остаток в двух местах. Переехала из `run-gate.ts`, который
 * реэкспортирует её для старых импортов.
 */
export function currentMonthStartISO(now: number = Date.now()): string {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

/** Та же дата в форме `YYYY-MM-DD` — параметр `date` для RPC. */
export function currentPeriodDate(now: number = Date.now()): string {
  return currentMonthStartISO(now).slice(0, 10);
}

/**
 * Начало текущих суток в UTC — окно предохранителя `safetyRunsPerDay`.
 *
 * Сутки, а не «скользящие 24 часа»: предохранитель защищает от цикла в UI, и
 * сброс в полночь UTC даёт клиенту предсказуемое «завтра попробуйте снова».
 * Месячная квота при этом считается по успешным прогонам, а суточная — по всем
 * попыткам (включая неудачные): она про спам, а не про деньги.
 */
export function currentDayStartISO(now: number = Date.now()): string {
  const date = new Date(now);
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  ).toISOString();
}

/**
 * Тариф без цены — «по запросу».
 *
 * Такой тариф нельзя запускать из кабинета: иначе ручная выдача Mindful/Super
 * (цена 0) превращалась бы в бесплатный безлимит. Админский запуск студии
 * проверку обходит осознанно — это тестовый контур, а не продажа.
 */
export function isUnpaidTier(priceUsd: number | null | undefined): boolean {
  return !(typeof priceUsd === 'number' && Number.isFinite(priceUsd) && priceUsd > 0);
}

/**
 * Доступ выдан человеком вручную, а не куплен self-serve.
 *
 * Нужен для Super Smart (Custom / Contact Sales): цена 0, поэтому кабинет сам
 * её не откроет. Если админ явно выдал установку (`manual_grant`/`admin`),
 * клиент получает доступ в пределах конечных кредитов; без выдачи — 403.
 * `purchase` и `trial` сюда не входят: купить «ноль» нельзя, а trial — не сделка.
 */
export function isSalesLedInstall(source: string | null | undefined): boolean {
  return source === 'manual_grant' || source === 'admin';
}
