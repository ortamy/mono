'use client';

/**
 * Общие классы и форматтеры вкладки «Конкуренты».
 *
 * Кнопки копируют контракт `aeo-agent-card`: те же высоты, радиусы и токены.
 * Отдельный файл, чтобы карточка, модалка и отчёт не разъехались в оттенках.
 */

import { localeTag, type Language } from '@/lib/i18n';

export const PRIMARY_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3 text-small font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

export const SECONDARY_CTA =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-not-allowed disabled:opacity-60';

export const QUIET_CTA =
  'inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-small font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60';

/** `05.11` — дата анализа в карточке; без года, если это текущий год. */
export function formatCompetitorDate(value: string | null, lang: Language): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    });
  } catch {
    return value.slice(0, 10);
  }
}

/** Дата и время отчёта: `05.11 14:22`. */
export function formatCompetitorDateTime(value: string | null, lang: Language): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value.slice(0, 16).replace('T', ' ');
  }
}

/** Impact/effort — точки: `●●○`. */
export function levelDots(level: number): string {
  const value = Math.min(3, Math.max(1, Math.round(level)));
  return '●'.repeat(value) + '○'.repeat(3 - value);
}

/** Короткий хост для подписи ссылки. */
export function shortHost(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return url;
  }
}
