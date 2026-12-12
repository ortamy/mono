import { serviceClient } from '@/lib/store/supabase';
import { CANONICAL_HOST } from '@/lib/site';

/**
 * Независимые пробы доступности платного x402-контура.
 *
 * Зачем отдельно от журнала платежей: успешный платёж — это одновременно спрос
 * и доступность. Если считать uptime по платежам, падение спроса маскируется
 * под «нормальный аптайм», а падение API — под «агенты не приходят». Проба
 * отвечает ровно на один вопрос: роут и его зависимости отвечают или нет.
 *
 * Пробы дешёвые и без денег: GET-discovery отдаёт 402 (это здоровый ответ),
 * openapi/402index/health — обычные 200. Никаких секретов и платежей.
 */

export const SERVICE_CHECK_TARGETS = [
  'paid_api',
  'health',
  'openapi',
  '402index_file',
] as const;

export type ServiceCheckTarget = (typeof SERVICE_CHECK_TARGETS)[number];

export interface ServiceCheckRow {
  target: ServiceCheckTarget;
  ok: boolean;
  status_code: number | null;
  latency_ms: number | null;
  error: string | null;
  checked_at: string;
}

export interface ServiceCheckSpec {
  target: ServiceCheckTarget;
  url: string;
  /** Какой статус считается здоровым. Для paid_api это 402, не 200. */
  expectedStatus: number;
}

export function serviceCheckSpecs(): ServiceCheckSpec[] {
  const base = CANONICAL_HOST.replace(/\/+$/, '');
  return [
    {
      target: 'paid_api',
      url: `${base}/api/ai-search/audit/paid/`,
      expectedStatus: 402,
    },
    { target: 'health', url: `${base}/api/health`, expectedStatus: 200 },
    { target: 'openapi', url: `${base}/openapi.json`, expectedStatus: 200 },
    {
      target: '402index_file',
      url: `${base}/.well-known/402index-verify.txt`,
      expectedStatus: 200,
    },
  ];
}

export interface RunServiceChecksDeps {
  /** Только для тестов: без подмены тест ходил бы в сеть. */
  fetchImpl?: typeof fetch;
  now?: Date;
  timeoutMs?: number;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  return 'probe failed';
}

/**
 * Прогнать все пробы параллельно. Никогда не бросает: упавшая проба — это
 * строка `ok:false`, а не 500 у крона.
 */
export async function runServiceChecks(
  deps: RunServiceChecksDeps = {},
): Promise<ServiceCheckRow[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 8_000;
  const checkedAt = (deps.now ?? new Date()).toISOString();

  return Promise.all(
    serviceCheckSpecs().map(async (spec) => {
      const startedAt = Date.now();
      try {
        const response = await fetchImpl(spec.url, {
          method: 'GET',
          redirect: 'follow',
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'user-agent': 'mono-service-check/1.0' },
        });
        return {
          target: spec.target,
          ok: response.status === spec.expectedStatus,
          status_code: response.status,
          latency_ms: Date.now() - startedAt,
          error:
            response.status === spec.expectedStatus
              ? null
              : `expected ${spec.expectedStatus}, got ${response.status}`,
          checked_at: checkedAt,
        };
      } catch (error) {
        return {
          target: spec.target,
          ok: false,
          status_code: null,
          latency_ms: Date.now() - startedAt,
          error: messageOf(error),
          checked_at: checkedAt,
        };
      }
    }),
  );
}

/**
 * Записать пробы. Без таблицы (миграция 128 не применена) честно возвращает
 * `stored:false`: крон не должен падать, но и притворяться, что записал, нельзя.
 */
export async function storeServiceChecks(
  rows: readonly ServiceCheckRow[],
): Promise<{ stored: boolean; error: string | null }> {
  if (rows.length === 0) return { stored: true, error: null };
  const client = serviceClient();
  if (!client) return { stored: false, error: 'Supabase не настроен' };

  const { error } = await client.from('service_checks').insert(rows);
  if (error) {
    const hint = /does not exist|schema cache|Could not find the table/i.test(error.message)
      ? 'Примените миграцию 128_x402_observability.sql'
      : error.message;
    return { stored: false, error: hint };
  }
  return { stored: true, error: null };
}

export interface ServiceCheckSummary {
  /** Успешные пробы paid_api / все пробы paid_api за окно. `null` — проб не было. */
  availabilityPct: number | null;
  lastProbeAt: string | null;
  /** Последняя проба каждого таргета: для чек-листа Bazaar/402index. */
  latest: Partial<Record<ServiceCheckTarget, ServiceCheckRow>>;
}

/**
 * Свод по пробам paid_api. Окно задаёт вызывающая сторона; функция чистая.
 */
export function summarizeServiceChecks(
  rows: readonly ServiceCheckRow[],
  target: ServiceCheckTarget = 'paid_api',
): ServiceCheckSummary {
  const relevant = rows
    .filter((row) => row.target === target)
    .slice()
    .sort((left, right) => right.checked_at.localeCompare(left.checked_at));

  const latest: Partial<Record<ServiceCheckTarget, ServiceCheckRow>> = {};
  for (const row of rows) {
    if (!latest[row.target] || latest[row.target]!.checked_at < row.checked_at) {
      latest[row.target] = row;
    }
  }

  if (relevant.length === 0) {
    return { availabilityPct: null, lastProbeAt: null, latest };
  }

  const ok = relevant.filter((row) => row.ok).length;
  return {
    availabilityPct: Math.round((ok / relevant.length) * 1000) / 10,
    lastProbeAt: relevant[0]?.checked_at ?? null,
    latest,
  };
}

/**
 * Прочитать пробы за окно. `null` — таблицы нет (128 не применена) или чтение
 * упало; это «нет данных», а не «всё хорошо».
 */
export async function listServiceChecks(options: {
  days?: number;
  limit?: number;
} = {}): Promise<ServiceCheckRow[] | null> {  const client = serviceClient();
  if (!client) return null;

  const days = Math.max(1, Math.floor(options.days ?? 1));
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 5000), 1), 5000);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await client
    .from('service_checks')
    .select('target, ok, status_code, latency_ms, error, checked_at')
    .gte('checked_at', since)
    .order('checked_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (/does not exist|schema cache|Could not find the table|42P01/i.test(error.message)) {
      return null;
    }
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as Array<Record<string, unknown>>).flatMap((row) => {
    const target = row.target;
    if (!SERVICE_CHECK_TARGETS.includes(target as ServiceCheckTarget)) return [];
    return [{
      target: target as ServiceCheckTarget,
      ok: row.ok === true,
      status_code: typeof row.status_code === 'number' ? row.status_code : null,
      latency_ms: typeof row.latency_ms === 'number' ? row.latency_ms : null,
      error: typeof row.error === 'string' ? row.error : null,
      checked_at: String(row.checked_at ?? ''),
    }];
  });
}

/* -------------------------------------------------------------------------- */
/* Свежесть проб                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Через сколько часов молчания проб считаем, что контур не проверяется.
 *
 * Пробы идут каждые 15 минут (внутрипроцессный тикер + резервный GitHub cron).
 * Два часа — восемь пропущенных тиков: это уже не «сеть моргнула», а «никто не
 * проверяет», и оператор должен увидеть это в том же чате, что и Watchdog.
 */
export const SERVICE_CHECKS_STALE_HOURS = 2;

/**
 * Предупреждение о застоявшихся пробах. Чистая функция: тест не читает базу.
 *
 * `null` (данных нет вовсе) молчит: свежая установка не должна выглядеть
 * поломкой, а «нет таблицы» — это отдельный, уже видимый в health сигнал.
 */
export function serviceChecksStaleWarning(hours: number | null): string | null {
  if (hours === null) return null;
  if (!Number.isFinite(hours) || hours < SERVICE_CHECKS_STALE_HOURS) return null;
  const rounded = Math.round(hours);
  return `пробы x402 не обновлялись ${rounded} ч — проверьте cron service-checks`;
}

/**
 * Сколько часов прошло с последней пробы. `null` — проб нет или чтение упало.
 *
 * Ошибку не пробрасываем: пропавшая таблица не должна ронять весь дайджест,
 * но и притворяться, что пробы свежие, нельзя — вызывающая сторона получит
 * `null` и промолчит только там, где действительно нечего сказать.
 */
export async function hoursSinceLastServiceCheck(now = new Date()): Promise<number | null> {
  const client = serviceClient();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('service_checks')
      .select('checked_at')
      .order('checked_at', { ascending: false })
      .limit(1);

    if (error) return null;
    const last = Array.isArray(data) && data[0] ? String(data[0].checked_at ?? '') : '';
    const parsed = Date.parse(last);
    if (!Number.isFinite(parsed)) return null;
    return Math.max(0, (now.getTime() - parsed) / 3_600_000);
  } catch {
    return null;
  }
}
