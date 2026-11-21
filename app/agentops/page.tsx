import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Check, KeyRound, Server } from 'lucide-react';

import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { CreateAgentOpsProject } from '@/components/agentops/create-project';
import { ProjectKeys } from '@/components/agentops/project-keys';
import { accountByToken } from '@/lib/accounts/server';
import { sessionCookieToken } from '@/lib/accounts/request-session';
import { agentOpsAccessReason } from '@/lib/agentops/access';
import { quotaPercent } from '@/lib/agentops/plans';
import {
  agentOpsPlanForAccount,
  listAgentOpsProjects,
  monthlyEventUsage,
} from '@/lib/agentops/store';

/**
 * `/agentops` — консоль клиента AgentOps (Phase 4, первый экран).
 *
 * Зачем отдельная страница, а не вкладка админки: это клиентский продукт.
 * Здесь видно план, расход квоты и проекты, отсюда создаётся первый проект и
 * показывается ключ ingest. Внутренняя админка `/admin/agentops` остаётся
 * пультом студии.
 *
 * Страница серверная: план и расход читаются напрямую, без клиентского fetch.
 * Клиентский только мастер создания проекта — он показывает секрет ключа один
 * раз и не может сделать это в RSC.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AgentOps — консоль',
  description: 'План, квота и проекты AgentOps: подключение API и ключи ingest.',
  robots: { index: false, follow: false, nocache: true },
};

function num(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export default async function AgentOpsConsolePage() {
  const token = await sessionCookieToken();
  const account = await accountByToken(token);
  if (!account) redirect('/login?next=/agentops');

  const plan = await agentOpsPlanForAccount(account.id);
  const projects = await listAgentOpsProjects(account.id);
  const withUsage = await Promise.all(
    projects.map(async (project) => ({
      project,
      used: await monthlyEventUsage(project.id),
    })),
  );

  const access = agentOpsAccessReason(account);
  const canUseConsole = plan.source === 'entitlement' || access !== 'none';
  const limit = plan.plan.limits.eventsPerMonth;
  const totalUsed = withUsage.reduce((sum, row) => sum + row.used, 0);
  const usedPct = quotaPercent(totalUsed, projects.length > 0 ? limit : null);

  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content" className="mx-auto w-full max-w-[980px] px-5 pb-16 pt-10 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.16em] text-agentos-faint">AgentOps</p>
            <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.6px] text-agentos-ink">
              Консоль агентского трафика
            </h1>
            <p className="mt-1.5 max-w-[560px] text-[12.5px] leading-[1.6] text-agentos-muted">
              План, квота и проекты. Ключ ingest показывается один раз — при создании проекта.
            </p>
          </div>
          <Link
            href="/pricing"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            Тарифы
            <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>

        <section className="mt-6 rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">План</p>
              <h2 className="mt-1 text-[20px] font-semibold text-agentos-ink">{plan.plan.name}</h2>
              <p className="mt-1 text-[11px] text-agentos-muted">
                ${plan.plan.priceUsd}/мес ·{' '}
                {plan.expiresAt
                  ? `оплачено до ${new Date(plan.expiresAt).toLocaleDateString('ru-RU')}`
                  : 'без срока'}
                {plan.source === 'free' ? ' · Free' : ''}
              </p>
            </div>
            {plan.source === 'free' ? (
              <Link
                href="/pricing"
                className="inline-flex h-9 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
              >
                Выбрать план
              </Link>
            ) : null}
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-agentos-muted">
              <span>События за календарный месяц (UTC)</span>
              <span className="tabular-nums">
                {num(totalUsed)} / {num(limit)}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-agentos-soft">
              <div
                className={`h-full rounded-full ${usedPct !== null && usedPct >= 90 ? 'bg-agentos-warn' : 'bg-agentos-ink/80'}`}
                style={{ width: `${usedPct ?? 0}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10.5px] text-agentos-faint">
              {num(plan.plan.limits.projects)} проект(ов) · хранение{' '}
              {plan.plan.limits.retentionDays} дн. · при исчерпании ingest отвечает 429
            </p>
          </div>
        </section>

        <section className="mt-4">
          <h2 className="text-[13px] font-semibold text-agentos-ink">Проекты</h2>
          {withUsage.length === 0 ? (
            <div className="mt-2 rounded-agentos border border-agentos-line bg-agentos-card p-5">
              <p className="text-[12.5px] font-medium text-agentos-ink">Проектов пока нет</p>
              <p className="mt-1 max-w-[560px] text-[11.5px] leading-[1.55] text-agentos-subtle">
                {canUseConsole
                  ? 'Создайте первый проект — получите ключ ingest и отправьте первое событие.'
                  : 'Free-план выдаётся по запросу: напишите в поддержку, и мы откроем консоль и проект.'}
              </p>
              {canUseConsole ? <CreateAgentOpsProject /> : null}
            </div>
          ) : (
            <ul className="mt-2 space-y-2">
              {withUsage.map(({ project, used }) => {
                const percent = quotaPercent(used, limit);
                return (
                  <li
                    key={project.id}
                    className="rounded-agentos border border-agentos-line bg-agentos-card p-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[13px] font-medium text-agentos-ink">{project.name}</span>
                      <span className="font-mono text-[10.5px] text-agentos-subtle">{project.slug}</span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2 text-[10.5px] text-agentos-subtle">
                      <span>
                        {project.environment} · хранение {project.retentionDays} дн.
                      </span>
                      <span className="tabular-nums">
                        {num(used)} / {num(limit)} событий
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-agentos-soft">
                      <div className="h-full rounded-full bg-agentos-ink/70" style={{ width: `${percent ?? 0}%` }} />
                    </div>
                    {canUseConsole ? <ProjectKeys projectId={project.id} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-6 rounded-agentos border border-agentos-line bg-agentos-card p-5">
          <h2 className="flex items-center gap-2 text-[13px] font-semibold text-agentos-ink">
            <Server size={14} strokeWidth={1.8} aria-hidden="true" />
            Подключение
          </h2>
          <ol className="mt-2 space-y-1.5 text-[11.5px] leading-[1.6] text-agentos-muted">
            <li className="flex gap-2">
              <Check size={13} strokeWidth={2} className="mt-[2px] shrink-0 text-agentos-ink" aria-hidden="true" />
              Отправляйте события на <code className="font-mono">POST /api/agentops/v1/events</code> с ключом{' '}
              <code className="font-mono">Authorization: Bearer aops_live_…</code>.
            </li>
            <li className="flex gap-2">
              <Check size={13} strokeWidth={2} className="mt-[2px] shrink-0 text-agentos-ink" aria-hidden="true" />
              Передавайте <code className="font-mono">X-Agent-Id</code> и <code className="font-mono">X-Agent-Name</code> —
              без них трафик будет «Unknown agent».
            </li>
            <li className="flex gap-2">
              <KeyRound size={13} strokeWidth={2} className="mt-[2px] shrink-0 text-agentos-ink" aria-hidden="true" />
              Ключ показывается один раз. Потеряли — выпустите новый; старый отзовите.
            </li>
          </ol>
        </section>
      </main>

      <SiteFooter lang="ru" />
    </div>
  );
}
