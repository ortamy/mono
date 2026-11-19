import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { canonicalPageUrl } from '@/lib/site';
import {
  loadAgentOpsStatus,
  type AgentOpsStatusDto,
  type StatusComponent,
  type StatusLevel,
} from '@/lib/status/agentops-status';

/**
 * `/status/[slug]` — публичная страница статуса AgentOps.
 *
 * Два режима:
 *   • `mono` — живые данные: uptime из независимых проб, трафик и платежи из
 *     агрегатов `agentops_events`;
 *   • `demo` — синтетическая витрина для продаж: `noindex`, баннер и CTA.
 *
 * Наружу отдаются только агрегаты (см. `lib/status/agentops-status.ts`).
 * Страница серверная: ни одного клиентского запроса, поэтому открывается даже
 * при выключенном JS и быстро индексируется.
 */

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  if (slug === 'demo') {
    return {
      title: 'Demo · Status',
      description: 'Демонстрация публичной страницы статуса AgentOps.',
      robots: { index: false, follow: false, nocache: true },
    };
  }

  return {
    title: 'mono. Status — доступность API и агентские платежи',
    description:
      'Доступность API mono., задержки и агентские платежи. Агрегаты без персональных данных.',
    alternates: { canonical: canonicalPageUrl('/status/mono') },
  };
}

const LEVEL_LABEL: Record<StatusLevel, string> = {
  operational: 'Работает',
  degraded: 'Замедления',
  partial_outage: 'Частичный сбой',
  major_outage: 'Сбой',
  unknown: 'Нет данных',
};

const LEVEL_DOT: Record<StatusLevel, string> = {
  operational: 'bg-agentos-up',
  degraded: 'bg-agentos-warn',
  partial_outage: 'bg-agentos-warn',
  major_outage: 'bg-agentos-down',
  unknown: 'bg-agentos-faint',
};

const LEVEL_TEXT: Record<StatusLevel, string> = {
  operational: 'text-agentos-upText',
  degraded: 'text-agentos-warn',
  partial_outage: 'text-agentos-warn',
  major_outage: 'text-agentos-down',
  unknown: 'text-agentos-subtle',
};

function num(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function usd(value: number): string {
  return `$${value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function timeRu(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function dayRu(dateKey: string): string {
  const ms = Date.parse(`${dateKey}T12:00:00`);
  if (!Number.isFinite(ms)) return dateKey;
  return new Date(ms).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
}

function StatusPill({ level }: { level: StatusLevel }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] font-medium">
      <span className={`h-1.5 w-1.5 rounded-full ${LEVEL_DOT[level]}`} aria-hidden="true" />
      <span className={LEVEL_TEXT[level]}>{LEVEL_LABEL[level]}</span>
    </span>
  );
}

function ComponentRow({ component }: { component: StatusComponent }) {
  return (
    <li className="flex items-center justify-between gap-3 border-t border-agentos-line py-2.5 first:border-t-0 first:pt-0">
      <span className="flex min-w-0 items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${LEVEL_DOT[component.level]}`} aria-hidden="true" />
        <span className="truncate text-[12.5px] font-medium text-agentos-ink">{component.name}</span>
      </span>
      <span className="flex shrink-0 items-center gap-3 text-[11px] tabular-nums text-agentos-subtle">
        <span>
          {component.uptimePct === null ? '—' : `${num(component.uptimePct, 2)}%`}
          <span className="ml-1 text-agentos-faint">90 дн.</span>
        </span>
        <span className={LEVEL_TEXT[component.level]}>{LEVEL_LABEL[component.level]}</span>
      </span>
    </li>
  );
}

function TrafficChart({ status }: { status: AgentOpsStatusDto }) {
  const max = Math.max(1, ...status.series.calls);
  const days = status.series.days;
  if (days.length === 0) return null;

  return (
    <div>
      <div className="flex items-end gap-[2px]" style={{ height: 120 }} aria-hidden="true">
        {days.map((day, index) => {
          const calls = status.series.calls[index] ?? 0;
          const errors = status.series.errors[index] ?? 0;
          const heightPct = Math.max(2, (calls / max) * 100);
          const errorPct = calls > 0 ? (errors / calls) * 100 : 0;
          return (
            <div
              key={day}
              className="flex min-w-0 flex-1 flex-col justify-end"
              title={`${day}: ${calls} вызовов, ${errors} ошибок`}
            >
              <div className="overflow-hidden rounded-[1px] bg-agentos-soft" style={{ height: `${heightPct}%` }}>
                <div className="w-full bg-agentos-down/60" style={{ height: `${errorPct}%` }} />
                <div className="w-full bg-agentos-ink/75" style={{ height: `${100 - errorPct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-agentos-faint">
        <span>{dayRu(days[0])}</span>
        <span>{dayRu(days[days.length - 1])}</span>
      </div>
    </div>
  );
}

export default async function StatusPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const status = await loadAgentOpsStatus(slug);
  if (!status) notFound();

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content" className="mx-auto w-full max-w-[900px] px-5 pb-16 pt-10 sm:px-6">
        {status.demo ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-agentos border border-agentos-warn/30 bg-agentos-warn/5 px-3 py-2 text-[11px] text-agentos-warn">
            <span>Demo: данные синтетические, страница закрыта от индексации.</span>
            <Link href="/contact" className="font-medium underline underline-offset-2">
              Подключить API
            </Link>
          </div>
        ) : null}

        <header>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10.5px] uppercase tracking-[0.16em] text-agentos-faint">Status</p>
              <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.6px] text-agentos-ink">
                {status.title}
              </h1>
              <p className="mt-1.5 max-w-[560px] text-[12.5px] leading-[1.6] text-agentos-muted">
                {status.description}
              </p>
            </div>
            <StatusPill level={status.overall} />
          </div>
          <p className="mt-2 text-[10.5px] text-agentos-faint">
            Обновлено {timeRu(status.meta.freshness ?? status.generatedAt)} · окно 90 дней
          </p>
        </header>

        <section className="mt-6 rounded-agentos border border-agentos-line bg-agentos-card p-4">
          <h2 className="text-[12.5px] font-semibold text-agentos-ink">Компоненты</h2>
          <ul className="mt-2">
            {status.components.map((component) => (
              <ComponentRow key={component.key} component={component} />
            ))}
          </ul>
        </section>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3">
            <div className="text-[9.5px] uppercase tracking-[0.07em] text-agentos-subtle">Вызовы, 90 дн.</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums">{num(status.summary.calls90d)}</div>
          </div>
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3">
            <div className="text-[9.5px] uppercase tracking-[0.07em] text-agentos-subtle">Успешные</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums">
              {status.summary.successRatePct === null ? '—' : `${num(status.summary.successRatePct, 1)}%`}
            </div>
          </div>
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3">
            <div className="text-[9.5px] uppercase tracking-[0.07em] text-agentos-subtle">p95</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums">
              {status.summary.p95Ms === null ? '—' : `${num(status.summary.p95Ms)} ms`}
            </div>
          </div>
          <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3">
            <div className="text-[9.5px] uppercase tracking-[0.07em] text-agentos-subtle">Оплачено агентами</div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums">{usd(status.summary.settledUsd90d)}</div>
          </div>
        </div>

        {status.series.days.length > 0 ? (
          <section className="mt-4 rounded-agentos border border-agentos-line bg-agentos-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[12.5px] font-semibold text-agentos-ink">Трафик по дням</h2>
              <span className="text-[10px] text-agentos-faint">
                Столбец — вызовы; красная часть — ошибки
              </span>
            </div>
            <div className="mt-3">
              <TrafficChart status={status} />
            </div>
          </section>
        ) : null}

        {status.incidents.length > 0 ? (
          <section className="mt-4 rounded-agentos border border-agentos-line bg-agentos-card p-4">
            <h2 className="text-[12.5px] font-semibold text-agentos-ink">Инциденты</h2>
            <ul className="mt-2 space-y-3">
              {status.incidents.map((incident) => (
                <li key={incident.id} className="border-t border-agentos-line pt-2.5 first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-agentos-ink">{incident.title}</span>
                    <span className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                      {incident.status === 'resolved' ? 'устранён' : 'расследуем'} · {incident.impact}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-[1.55] text-agentos-muted">{incident.summary}</p>
                  <p className="mt-1 text-[10px] text-agentos-faint">
                    {timeRu(incident.startedAt)}
                    {incident.resolvedAt ? ` → ${timeRu(incident.resolvedAt)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {status.demo ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-3">
            <p className="text-[11.5px] text-agentos-muted">
              Такую страницу получает клиент AgentOps: свой домен, свой бренд, только агрегаты.
            </p>
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
            >
              Смотреть тарифы
            </Link>
          </div>
        ) : null}

        <p className="mt-6 text-[10px] text-agentos-faint">
          Status by{' '}
          <Link href="/" className="underline underline-offset-2 hover:text-agentos-muted">
            mono.
          </Link>{' '}
          · API: <code className="font-mono">/api/status/{status.slug}</code>
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
