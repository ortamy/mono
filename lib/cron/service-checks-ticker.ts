import {
  runServiceChecks,
  storeServiceChecks,
  type ServiceCheckRow,
} from '@/lib/admin/service-checks';

/**
 * Внутрипроцессный тикер независимых проб контура.
 *
 * Зачем не только GitHub Actions: расписание раз в 15 минут там выполнялось раз в
 * 15+ часов (в проде между записями `service_checks` — 17 часов), и «тихий»
 * пропуск проб выглядел как «всё хорошо». Машина Fly работает постоянно
 * (`min_machines_running = 1`), поэтому таймер в процессе сервера даёт
 * настоящий 15-минутный ритм. GitHub-workflow остаётся как внешний, независимый
 * взгляд со стороны: дубли строк дешевле, чем пропущенная авария.
 *
 * Ограничения осознанные:
 *   • таймер один на процесс (флаг в `globalThis`), рестарт машины просто
 *     перезапускает ритм — история в Supabase не теряется;
 *   • тик не бросает и не блокирует `register()`: первая проба уходит через
 *     START_DELAY_MS, чтобы не спорить с прогревом сервера;
 *   • если предыдущий тик ещё идёт, следующий пропускается (медленная сеть не
 *     должна накапливать очередь).
 */

/** Ритм проб по умолчанию: те же 15 минут, что в workflow. */
export const SERVICE_CHECKS_DEFAULT_MINUTES = 15;

/** Первая проба после старта: даём серверу подняться и пройти health-check. */
const START_DELAY_MS = 20_000;

type Env = Record<string, string | undefined>;

/**
 * Включён ли тикер.
 *
 * Явное `1/true/on` включает в любом окружении (нужно для проверки на стенде),
 * явное `0/false/no/off` выключает. Без значения — только в продакшене:
 * локальный `next dev` не должен долбить боевые URL каждые 15 минут.
 */
export function tickerEnabled(env: Env = process.env): boolean {
  const raw = env.SERVICE_CHECKS_TICKER?.trim().toLowerCase();
  if (raw) return ['1', 'true', 'yes', 'on'].includes(raw);
  return env.NODE_ENV === 'production';
}

/** Период в миллисекундах. Меньше минуты не опускаем: пробы — сеть. */
export function tickerIntervalMs(env: Env = process.env): number {
  const parsed = Number(env.SERVICE_CHECKS_INTERVAL_MINUTES);
  const minutes =
    Number.isFinite(parsed) && parsed >= 1
      ? Math.min(Math.trunc(parsed), 60 * 24)
      : SERVICE_CHECKS_DEFAULT_MINUTES;
  return minutes * 60_000;
}

/** Итог тика: что сохранили и какие пробы упали. Для лога и тестов. */
export interface ServiceCheckTickResult {
  rows: ServiceCheckRow[];
  failed: ServiceCheckRow[];
  stored: boolean;
  storeError: string | null;
}

/** Один тик: прогнать пробы и записать историю. Никогда не бросает. */
export async function runServiceCheckTick(): Promise<ServiceCheckTickResult | null> {
  try {
    const rows = await runServiceChecks();
    const stored = await storeServiceChecks(rows);
    const failed = rows.filter((row) => !row.ok);
    if (failed.length > 0) {
      console.warn(
        '[service-checks] failed probes:',
        failed.map((row) => `${row.target}(${row.status_code ?? 'нет ответа'})`).join(', '),
      );
    }
    if (!stored.stored) {
      console.warn('[service-checks] history not stored:', stored.error);
    }
    return { rows, failed, stored: stored.stored, storeError: stored.error };
  } catch (error) {
    console.warn(
      '[service-checks] tick failed:',
      error instanceof Error ? error.message.slice(0, 240) : error,
    );
    return null;
  }
}

/**
 * Запустить ритм. Идемпотентно: повторный вызов (dev-HMR, двойная
 * инициализация) не создаёт второй таймер.
 */
export function startServiceChecksTicker(env: Env = process.env): boolean {
  if (!tickerEnabled(env)) return false;

  const store = globalThis as typeof globalThis & {
    __monoServiceChecksTicker?: NodeJS.Timeout;
  };
  if (store.__monoServiceChecksTicker) return false;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runServiceCheckTick();
    } finally {
      running = false;
    }
  };

  const intervalMs = tickerIntervalMs(env);
  const timer = setInterval(() => void tick(), intervalMs);
  // Таймер не должен удерживать процесс при штатной остановке сервера.
  timer.unref?.();
  setTimeout(() => void tick(), START_DELAY_MS).unref?.();

  store.__monoServiceChecksTicker = timer;
  console.log(
    `[service-checks] ticker started: every ${Math.round(intervalMs / 60_000)} min`,
  );
  return true;
}
