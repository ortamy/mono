'use client';

import { useState } from 'react';
import { CircuitBoard, Gauge, ShieldCheck, Terminal } from 'lucide-react';

import type { Account } from '@/lib/accounts/types';
import {
  ENTERPRISE_APPROVALS,
  ENTERPRISE_KERNEL,
  ENTERPRISE_POLICIES,
  ENTERPRISE_RESOURCES,
  enterpriseAgent,
  enterpriseTerminalLines,
  type EnterpriseRisk,
  type EnterpriseTerminalLine,
} from '@/lib/enterprise-dashboard-mock';
import type { DashboardMessages } from '@/lib/dashboard-i18n';
import { cn } from '@/lib/utils';
import { useDashboardI18n } from './i18n';

/**
 * Control Plane — консоль enterprise-клиента.
 *
 * Показывается **только** при `plan === 'enterprise'`: родительский
 * `DashboardShell` монтирует компонент в enterprise-ветке и не рендерит его
 * для free/start/growth вовсе. Поэтому SMB-клиент не увидит консоль даже в
 * разметке — это не скрытая вкладка, а другой набор панелей.
 *
 * Экран следует глобальной теме, как и остальные панели кабинета: своей
 * `data-theme`-рамки и `agentos-dark-scope` здесь нет, поэтому переключатель
 * темы в шапке меняет и консоль. Цвета — только токены `agentos-*`: светлая
 * тема даёт светлую консоль, тёмная — тёмную, без `dark:`-ветвлений и HEX.
 * Терминал остаётся «редакторным» в обеих темах за счёт приглушённой
 * поверхности `bg-agentos-soft` и `font-mono`, а не фиксированной чёрной
 * заливки.
 *
 * Данные — мок (`lib/enterprise-dashboard-mock.ts`) с честной плашкой
 * `enterprise.mockNote`: агенты клиента ещё не подключены к кабинету, и
 * выдавать вымышленные цифры за его телеметрию нельзя.
 */
export function ControlPlane({ account }: { account: Account | null }) {
  const { t, lang } = useDashboardI18n();
  const copy = t.enterprise.controlPlane;
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'ru-RU');
  const domain = account?.domain?.trim() || '';
  const tenant = domain || 'tenant.local';
  const lines = enterpriseTerminalLines(domain);

  return (
    <section
      aria-labelledby="control-plane-title"
      className={cn(
        'relative overflow-hidden rounded-agentos border border-agentos-line',
        'bg-agentos-bg text-agentos-ink',
      )}
    >
      <h2 id="control-plane-title" className="sr-only">
        {t.nav['control-plane']}
      </h2>

      {/* Хром окна: продукт, «в эфире» и синхронизация. */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal size={14} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-agentos-neon-violet" />
          <span className="truncate text-[12px] font-semibold tracking-[-0.3px] text-agentos-ink">
            {copy.windowTitle}
          </span>
          <span className="hidden rounded-control border border-agentos-line px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-agentos-muted sm:inline">
            {tenant}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-agentos-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-neon-cyan motion-safe:animate-pulse" aria-hidden="true" />
          <span>{copy.live}</span>
          <span className="tabular-nums text-agentos-subtle">{copy.syncLabel}</span>
        </div>
      </div>

      {/* Верхний ряд: ядро слева, ресурсы и политика справа. */}
      <div className="grid gap-3 p-3 sm:p-4 lg:grid-cols-2">
        <KernelCard copy={copy.kernel} />
        <ResourcesCard copy={copy.resources} policy={copy.policy} number={number} />
      </div>

      {/* Центр: гейт одобрений. */}
      <div className="px-3 pb-3 sm:px-4 sm:pb-4">
        <HitlGate copy={copy.hitl} />
      </div>

      {/* Низ: терминал агентов клиента. */}
      <div className="px-3 pb-3 sm:px-4 sm:pb-4">
        <TerminalPanel copy={copy.terminal} lines={lines} />
      </div>

      <p className="border-t border-agentos-line px-3 py-2.5 text-[11px] leading-[1.6] text-agentos-muted sm:px-4">
        {t.enterprise.mockNote}
      </p>
    </section>
  );
}

type ControlPlaneCopy = DashboardMessages['enterprise']['controlPlane'];
type KernelCopy = ControlPlaneCopy['kernel'];
type ResourcesCopy = ControlPlaneCopy['resources'];
type PolicyCopy = ControlPlaneCopy['policy'];
type HitlCopy = ControlPlaneCopy['hitl'];
type TerminalCopy = ControlPlaneCopy['terminal'];

/** Верхний левый блок: статус Meta-Orchestrator. */
function KernelCard({ copy }: { copy: KernelCopy }) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-neon-violet">
            <CircuitBoard size={15} strokeWidth={1.7} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-tight text-agentos-ink">{copy.title}</h3>
            <p className="mt-0.5 truncate text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">
              {copy.subtitle}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2 py-1 text-[10px] font-medium text-agentos-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" aria-hidden="true" />
          {copy.statusActive}
        </span>
      </div>

      <div className="mt-3.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-1.5">
          <p className="text-[26px] font-semibold leading-none tabular-nums tracking-[-1px] text-agentos-ink">
            {ENTERPRISE_KERNEL.loadPct}%
          </p>
          <span className="text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">{copy.load}</span>
        </div>
        <span className="font-mono text-[10px] tabular-nums text-agentos-subtle">
          {copy.version} {ENTERPRISE_KERNEL.version.replace('kernel ', '')}
        </span>
      </div>

      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
        <div
          className="h-full rounded-full bg-agentos-neon-violet"
          style={{ width: `${ENTERPRISE_KERNEL.loadPct}%` }}
        />
      </div>

      <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Stat label={copy.queue} value={String(ENTERPRISE_KERNEL.queue)} />
        <Stat label={copy.tasks} value={String(ENTERPRISE_KERNEL.tasksToday)} />
        <Stat label={copy.uptime} value={`${ENTERPRISE_KERNEL.uptimePct}%`} />
        <Stat label={copy.p95} value={`${ENTERPRISE_KERNEL.p95Ms} ms`} />
      </dl>
    </div>
  );
}

/** Верхний правый блок: ресурсы, бюджет и включённые политики. */
function ResourcesCard({
  copy,
  policy,
  number,
}: {
  copy: ResourcesCopy;
  policy: PolicyCopy;
  number: Intl.NumberFormat;
}) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-neon-cyan">
            <Gauge size={15} strokeWidth={1.7} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-tight text-agentos-ink">{copy.title}</h3>
            <p className="mt-0.5 truncate text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">
              {copy.subtitle}
            </p>
          </div>
        </div>
        <span className="shrink-0 text-[10px] tabular-nums text-agentos-subtle">
          {number.format(ENTERPRISE_RESOURCES.tokensToday)} / {number.format(ENTERPRISE_RESOURCES.tokenBudget)}
        </span>
      </div>

      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        <div className="grid gap-3">
          <Meter label={copy.cpu} value={ENTERPRISE_RESOURCES.cpuPct} tone="bg-agentos-neon-cyan" />
          <Meter label={copy.memory} value={ENTERPRISE_RESOURCES.memoryPct} tone="bg-agentos-neon-violet" />
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-agentos-subtle">{copy.tokens}</span>
            <span className="tabular-nums text-agentos-ink">{number.format(ENTERPRISE_RESOURCES.tokensToday)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-agentos-subtle">{copy.regions}</span>
            <span className="tabular-nums text-agentos-ink">{ENTERPRISE_RESOURCES.regions}</span>
          </div>
        </div>

        <div className="rounded-control border border-agentos-line bg-agentos-bg p-2.5">
          <p className="text-[10px] uppercase tracking-[0.12em] text-agentos-subtle">{policy.title}</p>
          <ul className="mt-2 space-y-1.5">
            {ENTERPRISE_POLICIES.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="min-w-0 truncate text-agentos-muted">{policy.labels[item.id]}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-agentos-ink">
                  <span
                    className={cn('h-1 w-1 rounded-full', item.enforced ? 'bg-agentos-up' : 'bg-agentos-faint')}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[10px] tabular-nums">{item.value}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-agentos-line pt-1.5 text-[9px] uppercase tracking-[0.12em] text-agentos-subtle">
            {policy.enforced}
          </p>
        </div>
      </div>
    </div>
  );
}

const RISK_DOT: Record<EnterpriseRisk, string> = {
  high: 'bg-agentos-down',
  medium: 'bg-agentos-warn',
  low: 'bg-agentos-faint',
};

type Decision = 'approved' | 'rejected';

/** Центральный блок: очередь действий, которые агент не имеет права сделать сам. */
function HitlGate({ copy }: { copy: HitlCopy }) {
  const [decisions, setDecisions] = useState<Partial<Record<string, Decision>>>({});
  const pendingCount = ENTERPRISE_APPROVALS.filter((approval) => !decisions[approval.id]).length;

  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-agentos-line px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-neon-cyan">
            <ShieldCheck size={15} strokeWidth={1.7} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-tight text-agentos-ink">{copy.title}</h3>
            <p className="mt-0.5 text-[11px] text-agentos-subtle">{copy.subtitle}</p>
          </div>
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-medium',
            pendingCount > 0
              ? 'border-agentos-neon-cyan-line bg-agentos-neon-cyan-soft text-agentos-ink'
              : 'border-agentos-line bg-agentos-bg text-agentos-muted',
          )}
        >
          <span
            className={cn('h-1.5 w-1.5 rounded-full', pendingCount > 0 ? 'bg-agentos-neon-cyan' : 'bg-agentos-up')}
            aria-hidden="true"
          />
          {copy.pending(pendingCount)}
        </span>
      </div>

      {pendingCount === 0 ? (
        <div className="px-3.5 py-4">
          <p className="text-[12px] font-medium text-agentos-ink">{copy.emptyTitle}</p>
          <p className="mt-1 text-[11px] leading-[1.6] text-agentos-muted">{copy.emptyText}</p>
        </div>
      ) : null}

      <ul className="divide-y divide-agentos-line">
        {ENTERPRISE_APPROVALS.map((approval) => {
          const item = copy.items[approval.id];
          const decision = decisions[approval.id];
          const agent = enterpriseAgent(approval.agentSlug);

          return (
            <li
              key={approval.id}
              className={cn(
                'flex flex-wrap items-start justify-between gap-3 border-l-2 px-3.5 py-3',
                decision ? 'border-l-transparent' : 'border-l-agentos-neon-cyan',
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <span
                    className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', RISK_DOT[approval.risk])}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className={cn('text-[12px] font-medium text-agentos-ink', decision && 'text-agentos-muted')}>
                      {item.title}
                    </p>
                    <p className="mt-0.5 break-words font-mono text-[10px] leading-[1.5] text-agentos-subtle">
                      {item.detail}
                    </p>
                    <p className="mt-1 text-[10px] text-agentos-subtle">
                      {agent.name} · {copy.waiting(approval.waitedMin)} · {copy.risk[approval.risk]}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {decision ? (
                  <span className="text-[10px] uppercase tracking-[0.12em] text-agentos-muted">
                    {decision === 'approved' ? copy.approved : copy.rejected}
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setDecisions((current) => ({ ...current, [approval.id]: 'approved' }))}
                      className={cn(
                        'inline-flex h-7 items-center whitespace-nowrap rounded-control px-2.5 text-[11px] font-medium',
                        'bg-agentos-ink text-agentos-inverseInk transition-opacity duration-150 hover:opacity-85',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                      )}
                    >
                      {copy.approve}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDecisions((current) => ({ ...current, [approval.id]: 'rejected' }))}
                      className={cn(
                        'inline-flex h-7 items-center whitespace-nowrap rounded-control border border-agentos-line px-2.5 text-[11px] font-medium',
                        'text-agentos-ink transition-colors duration-150 hover:bg-agentos-soft',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                      )}
                    >
                      {copy.reject}
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const LEVEL_DOT: Record<EnterpriseTerminalLine['level'], string> = {
  ok: 'bg-agentos-up',
  info: 'bg-agentos-faint',
  warn: 'bg-agentos-warn',
};

/** Нижний блок: журнал выполнения агентов клиента. */
function TerminalPanel({ copy, lines }: { copy: TerminalCopy; lines: EnterpriseTerminalLine[] }) {
  return (
    <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal size={13} strokeWidth={1.7} aria-hidden="true" className="shrink-0 text-agentos-neon-violet" />
          <h3 className="text-[12px] font-semibold text-agentos-ink">{copy.title}</h3>
          <span className="truncate text-[10px] text-agentos-subtle">{copy.subtitle}</span>
        </div>
        <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-agentos-muted">
          <span className="h-1 w-1 rounded-full bg-agentos-up motion-safe:animate-pulse" aria-hidden="true" />
          {copy.live}
        </span>
      </div>

      <ol
        aria-label={copy.aria}
        className="max-h-[220px] overflow-y-auto bg-agentos-soft px-3.5 py-3 font-mono text-[11px] leading-[1.7]"
      >
        {lines.map((line) => (
          <li key={`${line.at}-${line.text}`} className="flex items-start gap-2.5">
            <span className="shrink-0 tabular-nums text-agentos-subtle">{line.at}</span>
            <span
              className={cn('mt-1.5 h-1 w-1 shrink-0 rounded-full', LEVEL_DOT[line.level])}
              aria-hidden="true"
            />
            <span className="min-w-0 break-words text-agentos-muted">{line.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Подпись-цифра в сетке ядра. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[9px] uppercase tracking-[0.12em] text-agentos-subtle">{label}</dt>
      <dd className="mt-0.5 text-[12px] font-medium tabular-nums text-agentos-ink">{value}</dd>
    </div>
  );
}

/** Горизонтальный индикатор ресурса. */
function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-agentos-subtle">{label}</span>
        <span className="tabular-nums text-agentos-ink">{value}%</span>
      </div>
      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
      </div>
    </div>
  );
}
