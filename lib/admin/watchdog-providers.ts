import { listAdminActions } from '@/lib/admin/audit';
import * as store from '@/lib/agents/store';
import {
  LLM_PROVIDER_IDS,
  LLM_PROVIDER_LABELS,
  type LlmFailureKind,
  type LlmProviderId,
} from '@/lib/llm/failures';
import { openAiCompatibleTargets } from '@/lib/llm/openai-compatible';
import { freeFallbackAvailable } from '@/lib/llm/free-fallback';
import { isSupabaseReady } from '@/lib/store/supabase';

/**
 * Здоровье LLM-провайдеров для Watchdog.
 *
 * Зачем отдельный модуль: у Watchdog не было измерения «провайдер», только
 * подсчёт ошибок. Из-за этого «DeepSeek лежит сутки» и «сеть моргнула»
 * выглядели одинаково, а агент, молча ушедший на резерв, не давал повода для
 * алерта. Здесь — только факты и чистое правило; текст и Telegram собирает
 * вызывающая сторона.
 *
 * Источники (ни одного нового запроса в чужие API):
 *   • `admin_actions.llm_error` — провайдер, класс, HTTP-статус, время;
 *   • `agent_runs` — успешные прогоны с `provider` (092): время последнего успеха.
 *
 * Журнал системных событий пишется только в Supabase, поэтому в файловом
 * режиме модуль честно возвращает `unknown` и предупреждение, а не «всё чисто».
 */

export const PROVIDER_IDS = LLM_PROVIDER_IDS;
export type ProviderId = LlmProviderId;
export const PROVIDER_LABELS = LLM_PROVIDER_LABELS;

/** Провал провайдера: `down` — без успехов после ошибки, `degraded` — есть успехи. */
export type ProviderState = 'ok' | 'degraded' | 'down' | 'unknown' | 'unconfigured';

/** Окно, в котором ошибка считается актуальной. */
export const PROVIDER_ERROR_WINDOW_HOURS = 24;
/** Сколько последних действий журнала читаем под ошибки провайдеров. */
const ACTION_READ_LIMIT = 1000;
/** Сколько прогонов читаем под «последний успех». */
const RUN_READ_LIMIT = 200;

/**
 * URL кабинета: только `http(s)`. Опечатка в env не должна ронять весь алерт —
 * Telegram отклоняет сообщение с невалидной кнопкой целиком.
 */
function envUrl(name: string, fallback: string): string | null {
  const value = process.env[name]?.trim() || fallback.trim();
  return /^https?:\/\//i.test(value) ? value : null;
}

/**
 * Куда вести оператора из алерта. Ссылки — данные конфига, а не шаблон:
 * у провайдеров меняются кабинеты, а WATCHDOG_* менять без деплоя нельзя.
 * Для Local кабинета нет — кнопки не будет.
 */
export const PROVIDER_BILLING_URLS: Record<ProviderId, string | null> = {
  openrouter: envUrl('OPENROUTER_BILLING_URL', 'https://openrouter.ai/settings/credits'),
  deepseek: envUrl('DEEPSEEK_BILLING_URL', 'https://platform.deepseek.com/top_up'),
  openai: envUrl(
    'OPENAI_BILLING_URL',
    'https://platform.openai.com/settings/organization/billing/overview',
  ),
  local: null,
  vibecode: envUrl('VIBECODE_BILLING_URL', ''),
  // Бесплатный резерв не пополняют: у него квота, а не баланс. Кнопка
  // «пополнить» вела бы оператора не туда; причина видна по `state`.
  free_fallback: null,
};

/** Какие провайдеры вообще настроены: без ключа проверять нечего. */
export function configuredProviders(): Record<ProviderId, boolean> {
  const targets = openAiCompatibleTargets();
  return {
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
    openai: targets.some((target) => target.provider === 'openai'),
    local: targets.some((target) => target.provider === 'local'),
    vibecode: Boolean(process.env.VIBECODE_API_KEY),
    // Резерв «настроен», когда есть ключ поддерживаемого бесплатного
    // провайдера и флаг не выключен. Watchdog показывает его отдельно: успех
    // резерва не считается успехом платного ключа (см. комментарий в
    // `lib/llm/failures.ts` про отдельный provider id).
    free_fallback: freeFallbackAvailable(),
  };
}

export interface ProviderFacts {
  provider: ProviderId;
  configured: boolean;
  /** Время последнего успешного прогона на этом провайдере. */
  lastOkAt: string | null;
  lastErrorAt: string | null;
  lastKind: LlmFailureKind | null;
  /** Ошибок подряд после последнего успеха. */
  consecutiveFailures: number;
  /** Ошибок за окно. */
  errors24h: number;
}

export interface ProviderHealth extends ProviderFacts {
  label: string;
  state: ProviderState;
  /** Часы с последнего успеха: null — успехов не было. */
  hoursSinceOk: number | null;
  /** Кабинет пополнения: null — у провайдера его нет или он не настроен. */
  billingUrl: string | null;
}

function ms(iso: string | null): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Правило состояния. Чистая функция: тест не читает ни базы, ни сети.
 *
 * `down` — провайдер отказал по деньгам/ключу И после этого не было успеха:
 * именно этот случай оператор должен увидеть до того, как кончится резерв.
 * `degraded` — ошибки есть, но провайдер отвечает: это шум или частичный отказ.
 * `unknown` — ключ есть, вызовов не было: не врём «всё хорошо».
 */
export function providerStateOf(facts: ProviderFacts, now: Date): ProviderState {
  if (!facts.configured) return 'unconfigured';

  const nowMs = now.getTime();
  const lastErrorMs = ms(facts.lastErrorAt);
  const lastOkMs = ms(facts.lastOkAt);

  const errorIsRecent =
    lastErrorMs !== null && nowMs - lastErrorMs <= PROVIDER_ERROR_WINDOW_HOURS * 3_600_000;
  const errorAfterOk = lastErrorMs !== null && (lastOkMs === null || lastErrorMs > lastOkMs);

  if (errorIsRecent && errorAfterOk) {
    if (facts.lastKind === 'credits' || facts.lastKind === 'auth') return 'down';
    if (facts.consecutiveFailures >= 3) return 'down';
    return 'degraded';
  }

  if (lastOkMs !== null && nowMs - lastOkMs <= PROVIDER_ERROR_WINDOW_HOURS * 3_600_000) return 'ok';
  return 'unknown';
}

export function deriveProviderHealth(
  facts: readonly ProviderFacts[],
  now: Date,
): ProviderHealth[] {
  const nowMs = now.getTime();
  return facts.map((entry) => {
    const lastOkMs = ms(entry.lastOkAt);
    return {
      ...entry,
      label: PROVIDER_LABELS[entry.provider],
      state: providerStateOf(entry, now),
      hoursSinceOk:
        lastOkMs === null ? null : Math.max(0, Math.round(((nowMs - lastOkMs) / 3_600_000) * 10) / 10),
      billingUrl: PROVIDER_BILLING_URLS[entry.provider],
    };
  });
}

/** Ошибка журнала для одного провайдера: класс, статус и время. */
interface ProviderErrorEvent {
  provider: ProviderId;
  kind: LlmFailureKind | null;
  at: string;
}

function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value);
}

function errorKindOf(value: unknown): LlmFailureKind | null {
  return typeof value === 'string' ? (value as LlmFailureKind) : null;
}

/**
 * Собрать факты для всех провайдеров.
 *
 * Никогда не бросает: недоступный источник — строка в `warnings`, остальные
 * провайдеры всё равно получат состояние.
 */
export async function loadProviderHealth(now = new Date()): Promise<{
  providers: ProviderHealth[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const configured = configuredProviders();
  const sinceMs = now.getTime() - PROVIDER_ERROR_WINDOW_HOURS * 3_600_000;

  let events: ProviderErrorEvent[] = [];
  if (await isSupabaseReady()) {
    try {
      const actions = await listAdminActions(ACTION_READ_LIMIT);
      for (const action of actions) {
        if (action.action !== 'llm_error') continue;
        const at = Date.parse(action.createdAt);
        if (!Number.isFinite(at) || at < sinceMs) continue;
        const provider = action.details?.provider ?? action.entityId;
        if (!isProviderId(provider)) continue;
        events.push({
          provider,
          kind: errorKindOf(action.details?.kind),
          at: action.createdAt,
        });
      }
    } catch (error) {
      warnings.push(
        `журнал ошибок LLM не прочитан: ${error instanceof Error ? error.message.slice(0, 120) : 'ошибка'}`,
      );
    }
  } else {
    // logSystemEvent в файловый лог не пишет — это не «ошибок нет».
    warnings.push('журнал ошибок LLM пишется только в Supabase');
  }

  let runs: Awaited<ReturnType<typeof store.listAgentRunHeaders>> = [];
  try {
    runs = await store.listAgentRunHeaders(RUN_READ_LIMIT);
  } catch (error) {
    warnings.push(
      `прогоны агентов не прочитаны: ${error instanceof Error ? error.message.slice(0, 120) : 'ошибка'}`,
    );
  }

  const facts: ProviderFacts[] = PROVIDER_IDS.map((provider) => {
    const providerEvents = events
      .filter((event) => event.provider === provider)
      .sort((left, right) => right.at.localeCompare(left.at));
    const lastEvent = providerEvents[0] ?? null;

    // Успех — последний прогон с этим провайдером в статусе success.
    const lastOk = runs
      .filter((run) => run.provider === provider && run.status === 'success')
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];

    const lastOkMs = lastOk ? ms(lastOk.createdAt) : null;
    const consecutiveFailures = providerEvents.filter((event) => {
      const at = ms(event.at);
      return at !== null && (lastOkMs === null || at > lastOkMs);
    }).length;

    return {
      provider,
      configured: configured[provider],
      lastOkAt: lastOk?.createdAt ?? null,
      lastErrorAt: lastEvent?.at ?? null,
      lastKind: lastEvent?.kind ?? null,
      consecutiveFailures,
      errors24h: providerEvents.length,
    };
  });

  return {
    providers: deriveProviderHealth(facts, now),
    warnings: Array.from(new Set(warnings)).slice(0, 3),
  };
}
