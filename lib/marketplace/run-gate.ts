/**
 * Гейт платного запуска агента: entitlement, режим, страницы, квота.
 *
 * Чистая функция, а не проверки по месту в роуте. Причина: те же правила нужны
 * админскому запуску с `accountId`, будущему кабинету клиента и тестам без
 * базы. Если бы каждое правило жило в своём `if` внутри роута, «забыть квоту»
 * стало бы вопросом времени, а тест проверял бы HTTP вместо контракта.
 *
 * Порядок проверок осмысленный: сначала «есть ли вообще доступ», затем «можно
 * ли этот режим», затем «не исчерпан ли лимит». Клиент на Standard не должен
 * получать ответ «квота кончилась», если у него просто нет этой возможности.
 *
 * Fail closed: если entitlement-сервис недоступен или счётчик прогонов не
 * прочитан, запуск не открывается. Пропустить проверку «на всякий случай» —
 * значит позволить бесплатный прогон при каждом сбое базы.
 */

import {
  canUseAgentMode,
  quotaExhausted,
  type AgentRunMode,
} from './capabilities';
import { currentMonthStartISO } from './credits';
import type { MarketplaceEntitlement } from './types';

/**
 * Начало текущего календарного месяца в UTC — окно квоты «N запусков в месяц».
 *
 * Реализация переехала в `credits.ts` (там же кредитный лимит периода), но
 * реэкспорт остаётся: роуты и тесты импортируют функцию отсюда, и ломать этот
 * путь ради переезда одного выражения незачем.
 */
export { currentMonthStartISO };

export type RunGateCode =
  | 'no-entitlement'
  | 'mode-not-allowed'
  | 'quota-exceeded'
  | 'daily-limit'
  | 'pages-not-configured'
  | 'count-unavailable';

export type RunGateResult =
  | { ok: true; entitlement: MarketplaceEntitlement }
  | { ok: false; status: 403 | 429 | 503; code: RunGateCode; message: string };

export interface RunGateInput {
  entitlement: MarketplaceEntitlement | null;
  /**
   * Сколько платных прогонов за период. `null` — счётчик не прочитан:
   * это не ноль и не «безлимит», поэтому запуск закрывается.
   */
  usedRuns: number | null;
  /**
   * Сколько попыток (включая неудачные) за текущие сутки UTC — вход
   * предохранителя `safetyRunsPerDay`. `null` — счётчик не прочитан;
   * `undefined` — вызов не проверяет сутки (старые тесты/внутренние вызовы).
   */
  usedRunsToday?: number | null;
  mode: AgentRunMode;
}

/**
 * Начало текущего календарного месяца в UTC — окно квоты «N запусков в месяц».
 *
 * Одна функция на сервер и кабинет: если бы админский и клиентский роут считали
 * окно по-разному (локальная полночь против UTC), клиент увидел бы разный
 * остаток в двух местах. Реализация — в `credits.ts` (реэкспорт выше).
 */

/**
 * Проверить право на запуск.
 *
 * `limits.maxPagesPerRun === 0` — ошибка конфигурации, а не «ноль страниц
 * допустимо»: такой тариф не сможет прочитать даже главную, и честнее
 * отказать до оплаты токенов.
 */
export function gateMarketplaceRun(input: RunGateInput): RunGateResult {
  const { entitlement, usedRuns, mode } = input;

  if (!entitlement) {
    return {
      ok: false,
      status: 403,
      code: 'no-entitlement',
      message:
        'Агент не установлен для этого аккаунта или срок доступа истёк. Оформите тариф в Agent Marketplace.',
    };
  }

  if (!canUseAgentMode(entitlement.tier.tier, mode)) {
    return {
      ok: false,
      status: 403,
      code: 'mode-not-allowed',
      message: `Режим «${mode}» не входит в тариф ${entitlement.tier.tier}. Повысьте тариф в Agent Marketplace.`,
    };
  }

  if (entitlement.limits.maxPagesPerRun === 0) {
    return {
      ok: false,
      status: 403,
      code: 'pages-not-configured',
      message: 'В тарифе не настроен лимит страниц (maxPagesPerRun = 0): запуск закрыт до исправления конфигурации.',
    };
  }

  /**
   * Суточный предохранитель (Этап 2).
   *
   * Считает **все** попытки, включая неудачные: он защищает от цикла в UI и от
   * спама запусками, а не от расходования денег. Поэтому неудачный прогон,
   * который вернул кредиты и не попал в месячную квоту, всё равно виден здесь.
   * `undefined` — вызов не проверяет сутки (совместимость со старыми тестами);
   * `null` — счётчик не прочитан, запуск закрывается (fail closed).
   */
  const dailyLimit = entitlement.limits.safetyRunsPerDay;
  if (typeof dailyLimit === 'number') {
    if (input.usedRunsToday === null) {
      return {
        ok: false,
        status: 503,
        code: 'count-unavailable',
        message: 'Не удалось посчитать попытки за сутки. Запуск временно закрыт — повторите позже.',
      };
    }
    if (typeof input.usedRunsToday === 'number' && input.usedRunsToday >= dailyLimit) {
      return {
        ok: false,
        status: 429,
        code: 'daily-limit',
        message: `Дневной предохранитель: ${input.usedRunsToday} из ${dailyLimit} попыток за сутки. Это защита от цикла, а не квота — попробуйте завтра.`,
      };
    }
  }

  if (usedRuns === null) {
    return {
      ok: false,
      status: 503,
      code: 'count-unavailable',
      message: 'Не удалось посчитать прогоны за период. Запуск временно закрыт — повторите позже.',
    };
  }

  if (quotaExhausted(entitlement.limits, usedRuns)) {
    return {
      ok: false,
      status: 429,
      code: 'quota-exceeded',
      message: `Лимит тарифа исчерпан: ${usedRuns} из ${entitlement.limits.runsPerMonth ?? '∞'} прогонов за период.`,
    };
  }

  return { ok: true, entitlement };
}
