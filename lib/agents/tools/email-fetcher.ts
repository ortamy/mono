/**
 * «Зрение» Email Hunter: сайты проспектов, у которых ещё нет email.
 *
 * Логика нарочно узкая:
 *   • берём только пул outreach-проспектов (а не поиск по всему интернету);
 *   • только сайты, где `email` пуст, — уже найденные контакты не перепроверяем;
 *   • до пяти сайтов за запуск, каждый через SSRF-гард `fetchSiteFacts`
 *     (тот же, что у Hunter, чтобы не завести второй вход в приватную сеть);
 *   • никогда не бросаем: пустой пул и упавший сайт — это данные для отчёта,
 *     а не повод уронить запуск роли.
 *
 * Роль не сохраняет адреса в проспекты: импорт в Hunter — действие человека
 * (или отдельного пайплайна), а не побочный эффект отчёта.
 */

import { fetchSiteFacts } from '@/lib/outreach/enrich';
import { listProspects } from '@/lib/outreach/prospects';

/** Пять сайтов — как у Hunter-пакета: больше не влезает в отчёт осмысленно. */
export const EMAIL_HUNTER_MAX_SITES = 5;

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export interface EmailHunterRow {
  company: string;
  city: string;
  website: string;
  emails: string[];
  title: string;
}

function cleanEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,\s;]+/)) {
    const email = part.trim().replace(/^mailto:/i, '').toLowerCase();
    if (!EMAIL_RE.test(email)) continue;
    if (seen.has(email)) continue;
    seen.add(email);
    result.push(email);
    if (result.length >= 3) break;
  }
  return result;
}

/** `|` в названии компании сломал бы Markdown-таблицу отчёта. */
function cell(value: string): string {
  return value.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

export async function fetchEmailHunterData(): Promise<string> {
  try {
    const prospects = await listProspects({ limit: 200 });
    const withoutEmail = prospects.filter(
      (prospect) => !prospect.email.trim() && prospect.website.trim(),
    );
    const pending = withoutEmail.slice(0, EMAIL_HUNTER_MAX_SITES);

    const header = [
      `Пул проспектов: ${prospects.length}.`,
      `Без email, но с сайтом: ${withoutEmail.length}.`,
      `Проверено сайтов в этом запуске: ${pending.length}.`,
    ].join('\n');

    if (pending.length === 0) {
      return `${header}\n\nПроспектов для проверки нет: либо пул пуст, либо у всех уже есть email или сайт.`;
    }

    const rows: EmailHunterRow[] = [];
    for (const prospect of pending) {
      const facts = await fetchSiteFacts(prospect.website);
      rows.push({
        company: prospect.companyName,
        city: prospect.city,
        website: prospect.website,
        emails: cleanEmails(facts.email),
        title: facts.title,
      });
    }

    const found = rows.filter((row) => row.emails.length > 0);
    const table = [
      '| Компания | Город | Сайт | Найденные email | Заголовок сайта |',
      '|---|---|---|---|---|',
      ...rows.map(
        (row) =>
          `| ${cell(row.company)} | ${cell(row.city)} | ${cell(row.website)} | ${
            row.emails.length > 0 ? row.emails.join(', ') : '—'
          } | ${cell(row.title) || '—'} |`,
      ),
    ].join('\n');

    return [
      header,
      '',
      table,
      '',
      `Найдено адресов: ${found.length} из ${rows.length}.`,
      found.length < rows.length
        ? `Без адреса остались: ${rows
            .filter((row) => row.emails.length === 0)
            .map((row) => row.company)
            .join(', ')}.`
        : 'Адрес найден на каждом проверенном сайте.',
      '',
      'Источник — только открытые страницы сайта. SMTP-проверки и согласия на рассылку у роли нет.',
    ].join('\n');
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[agents/email-hunter] prospect pool read failed:', message);
    return `Пул проспектов недоступен: ${message}. Проверь хранилище outreach и повтори запуск.`;
  }
}
