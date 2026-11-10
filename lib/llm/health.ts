import type { LlmFailureKind, LlmProviderId } from './failures';

/**
 * Состояние здоровья LLM-провайдеров: кто сейчас остывает и почему.
 *
 * Зачем модуль: лестница пробовала каждого провайдера в фиксированном порядке
 * при каждом вызове. Если у OpenRouter кончился баланс, каждый запуск всё равно
 * платил за попытку — а при «чёрной дыре» (провайдер не отвечает) ещё и 60
 * секунд таймаута. И наоборот: восстановление никак не замечалось, и оператор
 * узнавал о нём только по отсутствию следующих ошибок.
 *
 * Состояние живёт **в памяти процесса**. Это осознанно: приложение — один
 * Node-процесс на Render (тот же контракт, что у `trace.ts`), а durability уже
 * обеспечивает журнал `llm_error`/`llm_fallback` в Supabase. Переживать рестарт
 * состоянию не нужно: после рестарта провайдер просто получит одну пробную
 * попытку, что безопасно.
 *
 * Откат без деплоя: `LLM_HEALTH_ROUTING=0` — лестница снова пробует всех
 * подряд, ровно как до этой итерации.
 */

export const LLM_PROVIDER_KINDS = [
  'credits',
  'rate_limit',
  'auth',
  'unavailable',
  'timeout',
  'bad_response',
  'unknown',
] as const;

export interface ProviderHealthState {
  provider: LlmProviderId;
  /** До какого момента (epoch ms) провайдер пропускается; 0 — готов. */
  cooldownUntil: number;
  /** Класс последнего отказа: по нему считается cooldown. */
  lastKind: LlmFailureKind | null;
  /** Отказов подряд с последнего успеха: база экспоненциальной паузы. */
  consecutiveFailures: number;
  lastFailureAt: number | null;
  lastSuccessAt: number | null;
}

export interface ProviderHealthSnapshot extends ProviderHealthState {
  cooling: boolean;
  /** Сколько секунд осталось до конца паузы; 0 — готов. */
  cooldownSecondsLeft: number;
}

const EMPTY: Omit<ProviderHealthState, 'provider'> = {
  cooldownUntil: 0,
  lastKind: null,
  consecutiveFailures: 0,
  lastFailureAt: null,
  lastSuccessAt: null,
};

const states = new Map<LlmProviderId, ProviderHealthState>();

function envSeconds(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** Выключение маршрутизации одной переменной: аварийный откат к прежнему поведению. */
export function healthRoutingEnabled(): boolean {
  return process.env.LLM_HEALTH_ROUTING !== '0';
}

/**
 * Пауза для класса отказа.
 *
 * `credits`/`auth` — не лечатся повтором: ждём, пока человек пополнит баланс
 * или сменит ключ. `rate_limit` и `unavailable` растут экспоненциально от
 * числа подряд идущих отказов, но с потолком: провайдер должен получить шанс
 * вернуться, а не остыть на сутки из-за трёх 429.
 */
export function cooldownMsFor(kind: LlmFailureKind, consecutiveFailures: number): number {
  const streak = Math.max(1, consecutiveFailures);
  const exp = Math.min(4, streak - 1);
  switch (kind) {
    case 'credits':
      return envSeconds('LLM_COOLDOWN_CREDITS_SECONDS', 45 * 60) * 1000;
    case 'auth':
      return envSeconds('LLM_COOLDOWN_AUTH_SECONDS', 24 * 60 * 60) * 1000;
    case 'rate_limit':
      return Math.min(
        envSeconds('LLM_COOLDOWN_RATE_LIMIT_SECONDS', 60) * 1000 * 2 ** exp,
        10 * 60 * 1000,
      );
    case 'unavailable':
      return Math.min(
        envSeconds('LLM_COOLDOWN_UNAVAILABLE_SECONDS', 120) * 1000 * 2 ** exp,
        30 * 60 * 1000,
      );
    case 'timeout':
      return Math.min(
        envSeconds('LLM_COOLDOWN_TIMEOUT_SECONDS', 60) * 1000 * 2 ** exp,
        30 * 60 * 1000,
      );
    case 'bad_response':
      // Ответ 200 с мусором — часто разовая проблема модели: пауза только на
      // один повтор внутри вызова, между вызовами провайдер не исключаем.
      return 0;
    default:
      return envSeconds('LLM_COOLDOWN_UNKNOWN_SECONDS', 30) * 1000;
  }
}

function stateOf(provider: LlmProviderId): ProviderHealthState {
  const existing = states.get(provider);
  if (existing) return existing;
  const created: ProviderHealthState = { provider, ...EMPTY };
  states.set(provider, created);
  return created;
}

/** Провайдер сейчас пропускается? Ноль или истёкшая пауза — готов. */
export function isProviderCooling(provider: LlmProviderId, now = Date.now()): boolean {
  if (!healthRoutingEnabled()) return false;
  return stateOf(provider).cooldownUntil > now;
}

/** Момент окончания паузы; 0 — провайдер готов. */
export function providerCooldownUntil(provider: LlmProviderId): number {
  return stateOf(provider).cooldownUntil;
}

/**
 * Записать отказ. Возвращает длительность паузы — её пишут в лог, чтобы
 * оператор видел «следующая попытка не раньше чем через N минут».
 */
export function recordProviderFailure(
  provider: LlmProviderId,
  kind: LlmFailureKind,
  now = Date.now(),
): { cooldownMs: number } {
  const state = stateOf(provider);
  state.consecutiveFailures += 1;
  state.lastKind = kind;
  state.lastFailureAt = now;
  const cooldown = cooldownMsFor(kind, state.consecutiveFailures);
  state.cooldownUntil = cooldown > 0 ? now + cooldown : 0;
  return { cooldownMs: cooldown };
}

/**
 * Записать успех. `recovered: true` — провайдер вернулся после паузы или серии
 * отказов: это событие для журнала и уведомления «снова в строю».
 */
export function recordProviderSuccess(
  provider: LlmProviderId,
  now = Date.now(),
): { recovered: boolean; failedBefore: number } {
  const state = stateOf(provider);
  const failedBefore = state.consecutiveFailures;
  const recovered = state.cooldownUntil > now || failedBefore > 0;
  state.consecutiveFailures = 0;
  state.cooldownUntil = 0;
  state.lastKind = null;
  state.lastSuccessAt = now;
  return { recovered, failedBefore };
}

/**
 * Разложить ступени лестницы на «готовые» и «остывающие».
 *
 * Если остывают все, оставляем одну — с самым ранним концом паузы: лучше
 * попробовать мёртвого провайдера, чем упасть с «ни один ключ не настроен»,
 * когда ключи есть. Остальные в этом вызове не трогаем.
 */
export function prioritizeAttempts<T extends { provider: LlmProviderId }>(
  attempts: readonly T[],
  now = Date.now(),
): { attempts: T[]; skipped: LlmProviderId[]; lastResort: boolean } {
  const ready: T[] = [];
  const cooling: T[] = [];
  for (const attempt of attempts) {
    if (isProviderCooling(attempt.provider, now)) cooling.push(attempt);
    else ready.push(attempt);
  }

  if (ready.length > 0) {
    return { attempts: ready, skipped: cooling.map((attempt) => attempt.provider), lastResort: false };
  }

  const byDeadline = [...cooling].sort(
    (left, right) => providerCooldownUntil(left.provider) - providerCooldownUntil(right.provider),
  );
  const chosen = byDeadline.slice(0, 1);
  return {
    attempts: chosen,
    skipped: byDeadline.slice(1).map((attempt) => attempt.provider),
    lastResort: chosen.length > 0,
  };
}

/** Снимок состояния: для тестов, отладки и будущего health-эндпоинта. */
export function healthSnapshot(now = Date.now()): ProviderHealthSnapshot[] {
  return Array.from(states.values()).map((state) => ({
    ...state,
    cooling: state.cooldownUntil > now,
    cooldownSecondsLeft:
      state.cooldownUntil > now ? Math.ceil((state.cooldownUntil - now) / 1000) : 0,
  }));
}

/** Сброс состояния: тесты не должны зависеть от порядка файлов. */
export function resetProviderHealth(): void {
  states.clear();
}
