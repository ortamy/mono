/**
 * Форматирование полей экспортируемого отчёта аудита.
 *
 * Общий модуль для `components/lead-gen/audit-report.tsx` и
 * `audit-result-modal.tsx`: домен в шапке результата и дата в документе должны
 * выглядеть одинаково. Здесь нет DOM и сети — функции безопасны на сервере.
 */

import { localeTag } from '@/lib/i18n';
import type { AuditLang } from '@/data/ai-audit';

/**
 * Короткий домен: без протокола, пути, query и хвостового слэша.
 *
 * В отчёте нужен адрес сайта, а не страницы; невалидную строку чистим
 * регулярками, чтобы человек увидел хоть что-то осмысленное.
 */
export function shortDomain(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withScheme).hostname.replace(/\/$/, '');
  } catch {
    return trimmed
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .replace(/[?#].*$/, '')
      .replace(/\/.*$/, '')
      .replace(/\/$/, '');
  }
}

/** ISO-дата в человеческом формате; битую строку показываем как есть. */
export function formatReportDate(value: string, lang: AuditLang): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);

  return date.toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
