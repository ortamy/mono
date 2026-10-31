import { listPayments } from '@/lib/admin/payments';
import { oneLine } from '@/lib/ai-guard';
import { countNewLeads, listLeads, listLeadsFiltered } from '@/lib/leads/server';

import { listTasks } from '../store';

/**
 * «Зрение» executive-агентов: живые цифры бизнеса вместо общих рассуждений.
 *
 * Зачем отдельный модуль, а не запросы прямо в executive.ts:
 *   • промпт остаётся чистым — данные приходят одной готовой строкой;
 *   • схему таблиц знают доменные сторы (`landing_leads`, `payments`, `tasks`),
 *     и мы переиспользуем их, а не дублируем имена колонок;
 *   • файловый fallback работает автоматически: в локальной разработке и тестах
 *     те же функции читают data/leads.json и data/payments.json.
 *
 * Типы метрик намеренно грубые: агенту нужен срез «сколько и что происходит
 * сейчас», а не аналитика за квартал. Если база недоступна, функция не бросает
 * исключение, а отдаёт `No metrics available.` — агент честно скажет, что
 * данных нет, вместо того чтобы упасть с 502.
 *
 * Значения `source` и `status` приходят из внешних форм и админки, поэтому
 * перед вставкой в промпт они схлопываются в одну строку через `oneLine`.
 * Мусор в этих полях не должен ломать структуру промпта.
 */

/** Рамка блока: агенту проще отличить цифры от инструкций. */
export const METRICS_HEADER = '--- LIVE BUSINESS METRICS ---';
export const METRICS_FOOTER = '-----------------------------';
/** Ответ при недоступной базе: промпт получает понятную причину, а не пустоту. */
export const METRICS_UNAVAILABLE = 'No metrics available.';

/** Окно для свежих лидов и платежей — те же периоды, что в задаче агента. */
const LEADS_WINDOW_DAYS = 7;
const PAYMENTS_WINDOW_DAYS = 30;

/**
 * Сколько последних заявок показываем агенту.
 *
 * Три — предел пользы: больше строк модель всё равно перескажет списком, а
 * длинный список съест токены отчёта.
 */
const RECENT_LEADS_LIMIT = 3;

/**
 * `payments` ограничен кэпом `listPayments` (1000 строк). Для счётчика «сколько
 * оплат за 30 дней» этого достаточно с большим запасом, а тянуть всю книгу
 * платежей в промпт не нужно.
 */
const PAYMENTS_LIMIT = 1000;

/** `created_at` из БД — ISO; показываем только дату, без времени и часового пояса. */
function formatDate(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value.slice(0, 10) : parsed.toISOString().slice(0, 10);
}

/**
 * Снимок бизнес-метрик в виде текста для системного/пользовательского промпта.
 *
 * Что считаем:
 *   1. новые заявки с сайта за 7 дней (`landing_leads.created_at`);
 *   2. активные задачи — в таблице `tasks` нет колонки статуса, «открытая»
 *      задача означает `enabled = true` (выключенную админ не ждёт);
 *   3. три последние заявки: источник, дата, статус;
 *   4. количество оплат за 30 дней — по `paid_at`, то есть по дате перевода.
 *
 * `accountId` — тенант клиентского агента (миграция 041): считаем заявки и
 * оплаты конкретного клиента и не выводим «Open Tasks», потому что таблица
 * `tasks` принадлежит студии. `null` — внутренний агент, прежнее поведение.
 *
 * Никогда не бросает: любая ошибка чтения (нет таблицы, миграция не выполнена,
 * база лежит) превращается в `No metrics available.`. Пустая таблица — это не
 * ошибка: счётчики честно вернут 0, а список — пометку об отсутствии заявок.
 */
export async function fetchBusinessMetrics(accountId: string | null = null): Promise<string> {
  const tenant = typeof accountId === 'string' && accountId.trim().length > 0 ? accountId.trim() : null;

  try {
    const [newLeads, recentLeads, payments] = await Promise.all([
      countNewLeads(LEADS_WINDOW_DAYS * 24, tenant),
      tenant
        ? listLeadsFiltered({ accountId: tenant, limit: RECENT_LEADS_LIMIT })
        : listLeads(RECENT_LEADS_LIMIT),
      listPayments({
        days: PAYMENTS_WINDOW_DAYS,
        limit: PAYMENTS_LIMIT,
        ...(tenant ? { accountId: tenant } : {}),
      }),
    ]);

    // `tasks` — таблица студии: у клиентского аккаунта своих задач нет, и
    // подставлять клинике «открытые задачи mono.» было бы чужими цифрами.
    const openTasks = tenant ? null : (await listTasks()).filter((task) => task.enabled).length;
    const recentLines = recentLeads.slice(0, RECENT_LEADS_LIMIT).map((lead) => {
      const source = oneLine(lead.source, 40) || 'unknown';
      const status = oneLine(lead.status, 40) || 'unknown';
      return `  - ${source} (${formatDate(lead.createdAt)}, ${status})`;
    });

    return [
      METRICS_HEADER,
      ...(tenant ? [`Account: ${tenant}`] : []),
      `New Leads (last ${LEADS_WINDOW_DAYS} days): ${newLeads}`,
      ...(openTasks === null ? [] : [`Open Tasks: ${openTasks}`]),
      'Recent Leads:',
      ...(recentLines.length > 0 ? recentLines : ['  (no recent leads)']),
      `Payments (last ${PAYMENTS_WINDOW_DAYS} days): ${payments.totals.count}`,
      METRICS_FOOTER,
    ].join('\n');
  } catch (error) {
    console.warn(
      '[agents/tools/business-fetcher] metrics fetch failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return METRICS_UNAVAILABLE;
  }
}
