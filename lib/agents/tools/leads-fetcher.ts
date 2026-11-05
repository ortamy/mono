import { oneLine } from '@/lib/ai-guard';
import { listLeadsFiltered, type AdminLead } from '@/lib/leads/server';

/**
 * «Зрение» Sales-Closer: свежие заявки из базы вместо ручного ввода.
 *
 * Зачем отдельный модуль, а не запрос прямо в executive.ts:
 *   • промпт остаётся чистым — данные приходят одной готовой строкой;
 *   • схему `landing_leads` знает доменный стор `lib/leads/server.ts`, и мы
 *     переиспользуем его, а не дублируем имена колонок;
 *   • файловый fallback (`data/leads.json`) работает автоматически: в локальной
 *     разработке и тестах база не нужна.
 *
 * Безопасность: имя, контакт и текст заявки приходят из внешних форм, то есть
 * контролируются посетителем. Здесь они схлопываются в одну строку через
 * `oneLine` (заявка не может принести в промпт собственную структуру), а
 * вызывающая сторона оборачивает готовый блок в `wrapUntrusted`. Лимиты длины
 * тоже часть защиты: одна заявка не должна съесть токены отчёта.
 */

/** Заголовок блока: агенту проще отличить данные от инструкций. */
export const RECENT_LEADS_HEADER = '--- RECENT LEADS ---';

/** Ответ при пустой базе: промпт получает честную причину, а не пустоту. */
export const NO_NEW_LEADS = 'No new leads found in the database.';

/**
 * Сколько заявок показываем агенту за один запуск.
 *
 * Пять — как в постановке: достаточно, чтобы увидеть свежий поток, и мало,
 * чтобы отчёт не превратился в пересказ длинного списка.
 */
const RECENT_LEADS_LIMIT = 5;

/** Длины полей: заявка — не место для абзаца, а промпт — не свалка. */
const NAME_MAX = 120;
const CONTACT_MAX = 60;
const SOURCE_MAX = 40;
const INTEREST_MAX = 40;
const MESSAGE_MAX = 400;

/**
 * Строка одной заявки в формате постановки:
 * `1. Name: … | Contact: … | Source: … | Segment: … | Interest: … | Message: …`
 *
 * `goal` в `AdminLead` — это `landing_leads.product` (что человек хочет),
 * `notes` — заметка из админки, `service` — услуга из формы записи. Склеиваем
 * всё, что заполнено, в «сообщение»: модели нужен смысл заявки, а не конкретная
 * колонка. Пустые поля не выбрасывают строку — она остаётся пронумерованной,
 * чтобы модель не потеряла лид.
 *
 * `segment` и `agentInterest` — атрибуция 090: по ним Sales-Closer решает,
 * какой оффер уместен, не читая свободный текст.
 */
export function formatLeadLine(lead: AdminLead, index: number): string {
  const name = oneLine(lead.name || lead.clientName || '', NAME_MAX) || 'unknown';
  const contact = oneLine(lead.phone, CONTACT_MAX) || 'unknown';
  const source = oneLine(lead.source, SOURCE_MAX) || 'unknown';
  const segment = lead.segment || 'unknown';
  const interest = oneLine(lead.agentInterest ?? '', INTEREST_MAX) || 'unknown';
  const context = [lead.goal, lead.service, lead.notes]
    .filter((part): part is string => Boolean(part))
    .join(' — ');
  const message = oneLine(context, MESSAGE_MAX) || 'no message';

  return `${index}. Name: ${name} | Contact: ${contact} | Source: ${source} | Segment: ${segment} | Interest: ${interest} | Message: ${message}`;
}

/**
 * Свежие заявки (`status = 'new'`) одним текстовым блоком для промпта.
 *
 * `accountId` — тенант клиентского агента (миграция 041): «Менеджер по
 * продажам» смотрит заявки своей клиники, а не лиды студии. `null` — запуск из
 * админки без тенанта: тогда отдаём общий поток, как было до разделения.
 *
 * Никогда не бросает: падение базы превращается в строку `Failed to fetch …`,
 * по которой executive.ts понимает, что «зрение» недоступно, и отдаёт обычный
 * промпт вместо 502. Пустая таблица — не ошибка: агент честно получает
 * `No new leads found in the database.` и не выдумывает заявки.
 */
export async function fetchRecentLeads(accountId: string | null = null): Promise<string> {
  const tenant = typeof accountId === 'string' && accountId.trim().length > 0 ? accountId.trim() : null;

  try {
    const leads = await listLeadsFiltered({
      status: 'new',
      limit: RECENT_LEADS_LIMIT,
      ...(tenant ? { accountId: tenant } : {}),
    });
    if (leads.length === 0) return NO_NEW_LEADS;

    return [
      RECENT_LEADS_HEADER,
      ...leads.slice(0, RECENT_LEADS_LIMIT).map((lead, index) => formatLeadLine(lead, index + 1)),
    ].join('\n');
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'unknown error';
    console.warn('[agents/tools/leads-fetcher] leads fetch failed:', message);
    return `Failed to fetch recent leads: ${message}`;
  }
}
