'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, TriangleAlert, UserPlus } from 'lucide-react';

import { sessionToken } from '@/lib/accounts/browser';
import { Card } from './ui';
import { useDashboardI18n } from './i18n';
import { LoadingState } from '@/components/ui/loading-state';

/**
 * Реальные заявки клиента (P0-03, вторая часть).
 *
 * Источник — GET /api/account/leads: сервер фильтрует landing_leads по
 * account_id, поэтому клиент видит только свои заявки. Мок Dental House с
 * «Анной Ковалёвой» и +995 595 12 34 56 здесь больше не рендерится.
 */

interface LeadDto {
  id: string;
  name: string;
  phone: string;
  goal: string | null;
  source: string;
  status: string;
  createdAt: string;
}

const COPY = {
  ru: {
    kicker: 'Заявки',
    total: (n: number) => `Всего: ${n}`,
    loading: 'Загружаем заявки…',
    error: 'Не удалось загрузить заявки.',
    retry: 'Повторить',
    emptyTitle: 'Заявок пока нет',
    emptyText:
      'Заявка появится здесь, когда посетитель оставит контакт в виджете на сайте. Пока их нет — расскажите о проекте сами, чтобы не терять время.',
    emptyCta: 'Обсудить проект',
    goal: 'Цель',
    source: 'Источник',
    status: 'Статус',
    statuses: { new: 'новая', contacted: 'связались', booked: 'записан', won: 'успех', lost: 'отказ' } as Record<string, string>,
  },
  en: {
    kicker: 'Leads',
    total: (n: number) => `Total: ${n}`,
    loading: 'Loading leads…',
    error: 'Could not load leads.',
    retry: 'Retry',
    emptyTitle: 'No leads yet',
    emptyText:
      'A lead appears here when a visitor leaves a contact in the website widget. Nothing yet — tell us about your project so no time is lost.',
    emptyCta: 'Discuss a project',
    goal: 'Goal',
    source: 'Source',
    status: 'Status',
    statuses: { new: 'new', contacted: 'contacted', booked: 'booked', won: 'won', lost: 'lost' } as Record<string, string>,
  },
} as const;

function formatDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function RealLeadsPanel() {
  const { lang } = useDashboardI18n();
  const copy = COPY[lang];
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [leads, setLeads] = useState<LeadDto[]>([]);

  const load = useCallback(async () => {
    const token = sessionToken();
    if (!token) {
      setStatus('error');
      return;
    }

    setStatus('loading');
    try {
      const response = await fetch('/api/account/leads/', {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const payload: unknown = await response.json().catch(() => null);
      const data =
        payload && typeof payload === 'object' ? (payload as { ok?: boolean; leads?: LeadDto[] }) : null;
      if (!response.ok || data?.ok !== true) throw new Error('leads failed');

      setLeads(Array.isArray(data.leads) ? data.leads : []);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-5 py-3.5 sm:px-6">
        <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{copy.kicker}</span>
        <span className="text-[11px] tabular-nums text-agentos-subtle">{copy.total(leads.length)}</span>
      </div>

      {status === 'loading' ? (
        <div className="space-y-3 px-5 py-5 sm:px-6" aria-busy="true">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-14 animate-pulse rounded-[8px] bg-agentos-soft" aria-hidden="true" />
          ))}
          <p className="text-[12px] text-agentos-subtle"><LoadingState label={copy.loading} /></p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="flex flex-wrap items-center gap-3 px-5 py-6 sm:px-6">
          <p className="flex items-center gap-2 text-[13px] text-agentos-graphite">
            <TriangleAlert size={15} strokeWidth={1.7} className="shrink-0 text-agentos-down" aria-hidden="true" />
            {copy.error}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
            {copy.retry}
          </button>
        </div>
      ) : null}

      {status === 'ready' && leads.length === 0 ? (
        <div className="px-5 py-10 text-center sm:px-6">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-agentos-muted">
            <UserPlus size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.2px] text-agentos-ink">{copy.emptyTitle}</h3>
          <p className="mx-auto mt-2 max-w-[460px] text-[13px] leading-[1.6] text-agentos-muted">{copy.emptyText}</p>
          <a
            href="/contact"
            className="mt-4 inline-flex h-9 items-center rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            {copy.emptyCta}
          </a>
        </div>
      ) : null}

      {status === 'ready' && leads.length > 0 ? (
        <ul className="divide-y divide-agentos-line">
          {leads.map((lead) => (
            <li key={lead.id} className="px-5 py-3.5 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium text-agentos-ink">{lead.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-agentos-graphite">
                    <a href={`tel:${lead.phone}`} className="underline underline-offset-4">
                      {lead.phone}
                    </a>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-agentos-line px-2 py-0.5 text-[11px] text-agentos-graphite">
                    {copy.statuses[lead.status] ?? lead.status}
                  </span>
                  <span className="text-[11px] tabular-nums text-agentos-subtle">{formatDate(lead.createdAt, locale)}</span>
                </div>
              </div>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-agentos-muted">
                {lead.goal ? (
                  <div className="flex gap-1.5">
                    <dt className="text-agentos-subtle">{copy.goal}:</dt>
                    <dd className="line-clamp-1">{lead.goal}</dd>
                  </div>
                ) : null}
                <div className="flex gap-1.5">
                  <dt className="text-agentos-subtle">{copy.source}:</dt>
                  <dd>{lead.source}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
