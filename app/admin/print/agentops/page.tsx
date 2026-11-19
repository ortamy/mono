import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AgentOpsPrintToolbar } from '@/components/admin/agentops/print-toolbar';
import {
  loadAgentOpsAdminOverview,
  normalizeAdminWindow,
  type AgentOpsAdminOverview,
} from '@/lib/admin/agentops';

/**
 * `/admin/print/agentops` — печатная версия отчёта AgentOps (PDF через печать
 * браузера).
 *
 * Почему печать браузера, а не серверный рендер: в прод-образе нет Chromium
 * (512 МБ, см. Dockerfile), а `pdf-lib` без встроенного шрифта не умеет
 * кириллицу. Печать браузера — единственный путь, который даёт корректный
 * русский PDF без новой тяжёлой зависимости. Когда появится отдельный
 * воркер с Chromium, этот роут останется шаблоном для него.
 *
 * Страница вне группы `(panel)`: документ живёт по законам A4, без табов и
 * кнопок. Доступ закрывает `proxy.ts` (весь `/admin/**`).
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AgentOps · PDF',
  description: 'Печатная версия отчёта AgentOps.',
  robots: { index: false, follow: false, nocache: true },
};

const SHELL = 'min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased';
const SHEET = 'mx-auto w-full max-w-[860px] px-6 py-6 print:max-w-none print:px-0 print:py-0';

function num(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function tierRu(tier: number): string {
  if (tier >= 2) return 'проверен';
  if (tier === 1) return 'заявлен';
  return 'неизвестен';
}

function dayRu(dateKey: string): string {
  const ms = Date.parse(`${dateKey}T12:00:00`);
  if (!Number.isFinite(ms)) return dateKey;
  return new Date(ms).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="text-[13px] font-semibold text-agentos-ink">{title}</h2>
      {subtitle ? <p className="mt-0.5 text-[10px] text-agentos-subtle">{subtitle}</p> : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-agentos border border-agentos-line px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-[0.06em] text-agentos-subtle">{label}</div>
      <div className="mt-1 text-[16px] font-semibold tabular-nums text-agentos-ink">{value}</div>
    </div>
  );
}

function Unavailable({ message }: { message: string }) {
  return (
    <main className={SHELL}>
      <div className={SHEET}>
        <section className="rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <h1 className="text-[16px] font-semibold text-agentos-ink">Отчёт недоступен</h1>
          <p className="mt-2 text-[12px] leading-[1.6] text-agentos-muted">{message}</p>
        </section>
      </div>
    </main>
  );
}

function ReportBody({
  overview,
  days,
  projectSlug,
}: {
  overview: AgentOpsAdminOverview;
  days: number;
  projectSlug: string;
}) {
  const totals = overview.totals;
  const dailyMax = Math.max(1, ...overview.daily.map((point) => point.calls));
  const backHref = `/admin/agentops/`;

  return (
    <main className={SHELL}>
      <AgentOpsPrintToolbar backHref={backHref} />
      <div className={SHEET}>
        <header className="border-b border-agentos-line pb-4">
          <div className="text-[10px] uppercase tracking-[0.18em] text-agentos-subtle">
            mono. · AgentOps
          </div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Отчёт по агентскому трафику
          </h1>
          <p className="mt-1 text-[11px] text-agentos-muted">
            {overview.project?.name ?? projectSlug} · период {days} дн. · сформирован{' '}
            {new Date(overview.generatedAt).toLocaleDateString('ru-RU', {
              day: '2-digit',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </header>

        <div className="mt-4 grid grid-cols-3 gap-2 print:grid-cols-6">
          <Kpi label="Вызовы" value={num(totals.calls)} />
          <Kpi label="Успешные" value={totals.successRatePct === null ? '—' : `${num(totals.successRatePct, 1)}%`} />
          <Kpi label="Ошибки" value={num(totals.errors)} />
          <Kpi label="p95" value={totals.p95Ms === null ? '—' : `${num(totals.p95Ms)} ms`} />
          <Kpi label="Оплачено, USDC" value={num(totals.settledUsd, 2)} />
          <Kpi label="Агенты" value={num(totals.uniqueAgents)} />
        </div>

        <Section
          title="Трафик и ошибки по дням"
          subtitle="Столбец — вызовы за день; тёмная часть — успешные, светлая — отказы."
        >
          <div className="flex items-end gap-[2px]" style={{ height: 96 }}>
            {overview.daily.map((point) => {
              const heightPct = Math.max(2, (point.calls / dailyMax) * 100);
              const errorPct = point.calls > 0 ? (point.errors / point.calls) * 100 : 0;
              return (
                <div key={point.date} className="flex flex-1 flex-col justify-end" title={`${point.date}: ${point.calls}/${point.errors}`}>
                  <div className="overflow-hidden rounded-[1px] bg-agentos-soft" style={{ height: `${heightPct}%` }}>
                    <div className="w-full bg-agentos-down/70" style={{ height: `${errorPct}%` }} />
                    <div className="w-full bg-agentos-ink/80" style={{ height: `${100 - errorPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[9px] text-agentos-faint">
            <span>{overview.daily.length > 0 ? dayRu(overview.daily[0].date) : ''}</span>
            <span>{overview.daily.length > 0 ? dayRu(overview.daily[overview.daily.length - 1].date) : ''}</span>
          </div>
        </Section>

        <Section
          title="Топ-5 агентов"
          subtitle="Группировка по доказанной identity; «неизвестен» — трафик без заголовков агента."
        >
          <table className="w-full border-collapse text-left text-[10.5px]">
            <thead>
              <tr className="text-[8.5px] uppercase tracking-[0.06em] text-agentos-faint">
                <th className="border-b border-agentos-line py-1 font-medium">Агент</th>
                <th className="border-b border-agentos-line py-1 font-medium">Доверие</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Вызовы</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Доля</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Ошибки</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">p95</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">USDC</th>
              </tr>
            </thead>
            <tbody>
              {overview.topAgents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-2 text-agentos-subtle">
                    За период агентов не было.
                  </td>
                </tr>
              ) : (
                overview.topAgents.map((agent) => (
                  <tr key={agent.key}>
                    <td className="border-b border-agentos-line py-1.5 text-agentos-graphite">
                      {agent.name}
                      {agent.operator ? <span className="text-agentos-faint"> · {agent.operator}</span> : null}
                    </td>
                    <td className="border-b border-agentos-line py-1.5 text-agentos-subtle">{tierRu(agent.tier)}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(agent.calls)}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(agent.sharePct, 1)}%</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(agent.errors)}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{agent.p95Ms === null ? '—' : `${num(agent.p95Ms)} ms`}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(agent.settledUsd, 2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Section>

        <Section title="Причины отказов" subtitle="Доля считается от всех ошибок периода.">
          <table className="w-full border-collapse text-left text-[10.5px]">
            <thead>
              <tr className="text-[8.5px] uppercase tracking-[0.06em] text-agentos-faint">
                <th className="border-b border-agentos-line py-1 font-medium">Класс</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Вызовы</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Доля ошибок</th>
              </tr>
            </thead>
            <tbody>
              {overview.failures.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-2 text-agentos-subtle">
                    Отказов за период нет.
                  </td>
                </tr>
              ) : (
                overview.failures.map((failure) => (
                  <tr key={failure.code}>
                    <td className="border-b border-agentos-line py-1.5 text-agentos-graphite">{failure.code}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(failure.calls)}</td>
                    <td className="border-b border-agentos-line py-1.5 text-right tabular-nums">{num(failure.sharePct, 1)}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Section>

        <Section title="Последние запросы">
          <table className="w-full border-collapse text-left text-[10px]">
            <thead>
              <tr className="text-[8.5px] uppercase tracking-[0.06em] text-agentos-faint">
                <th className="border-b border-agentos-line py-1 font-medium">Время</th>
                <th className="border-b border-agentos-line py-1 font-medium">Маршрут</th>
                <th className="border-b border-agentos-line py-1 font-medium">Статус</th>
                <th className="border-b border-agentos-line py-1 font-medium">Агент</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">ms</th>
                <th className="border-b border-agentos-line py-1 text-right font-medium">Оплата</th>
              </tr>
            </thead>
            <tbody>
              {overview.recent.map((row) => (
                <tr key={row.id}>
                  <td className="border-b border-agentos-line py-1 text-agentos-subtle">
                    {new Date(row.occurredAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="max-w-[220px] truncate border-b border-agentos-line py-1 text-agentos-graphite">{row.route}</td>
                  <td className="border-b border-agentos-line py-1 tabular-nums">{row.statusCode}</td>
                  <td className="max-w-[150px] truncate border-b border-agentos-line py-1">{row.agentName}</td>
                  <td className="border-b border-agentos-line py-1 text-right tabular-nums">{row.latencyMs ?? '—'}</td>
                  <td className="border-b border-agentos-line py-1 text-right tabular-nums">
                    {row.paymentStatus === 'settled'
                      ? `${num(row.amountUsd ?? 0, 2)} USDC`
                      : row.paymentStatus === 'required'
                        ? '402'
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <footer className="mt-6 border-t border-agentos-line pt-3 text-[9px] leading-[1.6] text-agentos-faint">
          <p>
            Методика: выручка — только settled-платежи; 402 — «увидел цену», в деньги не входит. p95 — по
            latency_ms, пустое значение означает, что latency не писались. Identity coverage —{' '}
            {overview.totals.identityCoveragePct === null ? '—' : `${num(overview.totals.identityCoveragePct, 1)}%`}
            ; проверено (tier ≥ 2) — {overview.totals.verifiedCoveragePct === null ? '—' : `${num(overview.totals.verifiedCoveragePct, 1)}%`}.
          </p>
          <p className="mt-1">
            Источник: {overview.source === 'supabase' ? 'Supabase · agentops_events' : 'источник недоступен'}.
            {overview.truncated ? ' Выборка урезана потолком чтения.' : ''} Отчёт сформирован mono. AgentOps.
          </p>
        </footer>
      </div>
    </main>
  );
}

export default async function AgentOpsPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; project?: string }>;
}) {
  const params = await searchParams;
  const days = normalizeAdminWindow(Number(params.days ?? 30));
  const projectSlug = params.project;

  const overview = await loadAgentOpsAdminOverview({ days, projectSlug });

  if (overview.source === 'unavailable') {
    return <Unavailable message="Хранилище AgentOps недоступно: проверьте SUPABASE_* и миграции 130/131." />;
  }
  if (!overview.project) {
    notFound();
  }

  return <ReportBody overview={overview} days={days} projectSlug={projectSlug ?? overview.project.slug} />;
}
