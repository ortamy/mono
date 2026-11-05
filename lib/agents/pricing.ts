import type { AgentTokenUsage } from './types';

/**
 * Прайс моделей для расчёта себестоимости прогона.
 *
 * Зачем отдельный модуль, а не число в `llm.ts`: цену нужно считать в трёх
 * местах (исполнитель, оркестратор, хранилище при записи строки), а менять —
 * в одном. Модуль изоморфный: ни сети, ни `node:*`, ни Supabase.
 *
 * Тарифы — **константы на 2026-11**, а не биллинг провайдера. Официальный счёт
 * может отличаться из-за скидок, кэша и округления; наша задача — видеть
 * порядок себестоимости и ловить регрессии, а не сверять копейки. При смене
 * модели/провайдера таблицу обновляет человек; неизвестная модель даёт `null`,
 * а не выдуманный ноль — иначе отчёт выглядел бы «бесплатным».
 */
export interface ModelPrice {
  /** USD за 1M входных токенов. */
  inputPerMillion: number;
  /** USD за 1M выходных токенов. */
  outputPerMillion: number;
}

/**
 * Ключи — нормализованное имя модели (нижний регистр, без провайдерского
 * префикса и суффикса `:free`). `deepseek/deepseek-chat` → `deepseek-chat`.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  /*
   * `deepseek-flash` — действующее имя модели DeepSeek (V4.1-Flash-1017).
   * Официальный прайс на 2026-11 (api-docs.deepseek.com/quick_start/pricing):
   *   • вход, cache miss: $0.15 off-peak / $0.30 peak;
   *   • вход, cache hit:  $0.003 off-peak / $0.006 peak;
   *   • выход:            $0.60 off-peak / $1.20 peak.
   * Берём **cache miss + off-peak** — единственную ставку, которая верна для
   * большинства часов (пик — 01:00–04:00 и 06:00–10:00 UTC по будням).
   * Намеренно не берём cache-hit: `usage` от провайдера не разделяет попадания
   * в кеш, поэтому «дешёвая» ставка была бы выдумкой. Следствие: в пиковые часы
   * оценка занижает счёт максимум в 2 раза, а неиспользованный cache-hit делает
   * реальный счёт ниже оценки. Ниже `deepseek-chat` — чтобы флэш оставался
   * дешевле в рекомендациях по смене модели; иначе «даунгрейд» показывал бы
   * отрицательную экономию.
   */
  'deepseek-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  /*
   * Легаси-алиас из той же документации: `deepseek-v4-flash` (и
   * `deepseek-v4-flash-vision-exp`) принимаются, но обслуживаются моделью
   * Flash и тарифицируются по её цене. Второй ключ нужен, потому что имя не
   * начинается с `deepseek-flash` и префиксным совпадением не покрывается.
   */
  'deepseek-v4-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'deepseek-chat': { inputPerMillion: 0.27, outputPerMillion: 1.1 },
  'deepseek-reasoner': { inputPerMillion: 0.55, outputPerMillion: 2.19 },
  'gpt-4o': { inputPerMillion: 2.5, outputPerMillion: 10 },
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  // Модель шлюза Vibecode: публичного прайса нет, это консервативная оценка
  // уровня GPT-4o. Нужна, чтобы фолбэк не выглядел дешевле основного пути.
  'gpt-6-sol': { inputPerMillion: 1.25, outputPerMillion: 10 },
  'gemini-3-flash-preview': { inputPerMillion: 0.3, outputPerMillion: 2.5 },
  'claude-3.5-sonnet': { inputPerMillion: 3, outputPerMillion: 15 },
  // Бесплатная демо-модель виджета/агентов: стоимость 0 — это факт, а не догадка.
  'flint-v1.0': { inputPerMillion: 0, outputPerMillion: 0 },
};

/** Сколько знаков после запятой храним в `agent_runs.cost_usd` (numeric(12,6)). */
const COST_SCALE = 1_000_000;

/**
 * Привести имя модели к ключу таблицы.
 *
 * Провайдеры отдают `openai/gpt-4o`, `deepseek/deepseek-chat`,
 * `recursive/flint-v1.0:free`; нам нужен хвост без префикса и `:free`.
 * Суффиксы версий (`-2026-01-01`) отрезаем только если точного ключа нет.
 */
export function normalizeModelName(model: string | null | undefined): string {
  if (typeof model !== 'string') return '';
  const trimmed = model.trim().toLowerCase();
  if (!trimmed) return '';
  const withoutProvider = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  return withoutProvider.split(':')[0]?.trim() ?? '';
}

/**
 * Прайс конкретной модели. `null` — модели нет в таблице: стоимость неизвестна.
 *
 * Сначала точное совпадение, потом самый длинный известный префикс: так
 * `gpt-4o-mini` не превращается в `gpt-4o`, а `deepseek-chat-v3` остаётся
 * `deepseek-chat`.
 */
export function modelPrice(model: string | null | undefined): ModelPrice | null {
  const name = normalizeModelName(model);
  if (!name) return null;
  if (MODEL_PRICES[name]) return MODEL_PRICES[name];

  const candidates = Object.keys(MODEL_PRICES)
    .filter((key) => name.startsWith(key))
    .sort((left, right) => right.length - left.length);
  return candidates.length > 0 ? MODEL_PRICES[candidates[0]] : null;
}

/**
 * Себестоимость вызова в USD.
 *
 * `null`, если нет `usage` или модель неизвестна. Ноль возвращается только
 * тогда, когда модель реально бесплатная (`flint-v1.0`), — это разные вещи.
 */
export function estimateCostUsd(
  model: string | null | undefined,
  usage: AgentTokenUsage | null | undefined,
): number | null {
  if (!usage) return null;
  const price = modelPrice(model);
  if (!price) return null;

  const promptTokens = Math.max(0, Math.trunc(usage.promptTokens));
  const completionTokens = Math.max(0, Math.trunc(usage.completionTokens));
  const raw =
    (promptTokens / 1_000_000) * price.inputPerMillion +
    (completionTokens / 1_000_000) * price.outputPerMillion;

  return Math.round(raw * COST_SCALE) / COST_SCALE;
}

/** Защитная нормализация usage из ответа провайдера. */
export function normalizeUsage(value: unknown): AgentTokenUsage | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const prompt = Number(record.promptTokens ?? record.prompt_tokens ?? record.input_tokens);
  const completion = Number(
    record.completionTokens ?? record.completion_tokens ?? record.output_tokens,
  );
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null;
  if (prompt < 0 || completion < 0) return null;
  return { promptTokens: Math.trunc(prompt), completionTokens: Math.trunc(completion) };
}

/** Компактная подпись для таймлайна: `$0.001234`. */
export function formatCostUsd(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(6)}`;
}
