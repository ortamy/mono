'use client';

import {
  Activity,
  AtSign,
  BookOpen,
  Boxes,
  Bug,
  BadgeDollarSign,
  Building2,
  Cable,
  CalendarDays,
  Camera,
  ChartColumn,
  Contact,
  Database,
  Gauge,
  Globe,
  Inbox,
  Link2,
  Megaphone,
  Receipt,
  ScanSearch,
  Send,
  TrendingUp,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { isStubAgent, type AgentSummary } from '@/lib/agents/types';
import {
  modelFor,
  providersFor,
  stackForAgent,
  type StackToolId,
} from '@/lib/agents/tech-stack';
import { useAdminI18n } from '../../i18n';

/**
 * Иконка источника данных. Карта локальная: id инструмента знает только этот
 * файл и `lib/agents/tech-stack.ts`, выносить её в общий модуль незачем.
 */
const TOOL_ICONS: Record<StackToolId, LucideIcon> = {
  'site-seo': Globe,
  'link-crawl': Link2,
  'leads-db': Inbox,
  'metrics-db': ChartColumn,
  'error-corpus': Bug,
  migrations: Database,
  screenshot: Camera,
  'blog-schedule': CalendarDays,
  'social-canon': Megaphone,
  'knowledge-files': BookOpen,
  'pricing-canon': BadgeDollarSign,
  'cro-briefing': Gauge,
  'outreach-pipeline': Send,
  'tenant-site': Building2,
  'tenant-leads': Users,
  'tenant-metrics': TrendingUp,
  'tenant-context': Contact,
  'prospect-sites': AtSign,
  'account-ledger': Receipt,
  'onboarding-flags': UserCheck,
  'platform-signals': Activity,
  'aeo-site': ScanSearch,
  // Машиночитаемый контракт (078): внешний интерфейс и карта внутренней системы.
  'ax-site': Cable,
  'ax-repo': Boxes,
};

/**
 * Вкладка «Стек»: какой моделью отвечает роль и что она читает.
 *
 * Аудитория — владелец продукта, а не инженер: у каждого инструмента есть
 * подпись «что это даёт запуску», а не имя модуля. Провайдерская лестница
 * показана списком, потому что она реально линейная: отвечает первая живая
 * ступень, остальные — резерв на 402/429/5xx.
 *
 * Названия моделей — дефолты из `lib/agents/llm.ts`; env может их переопределить.
 * Реально ответившую модель паспорт не утверждает: в `agent_runs` она не
 * пишется (это отдельная миграция), а выдавать дефолт за факт нельзя.
 *
 * Заглушка не получает выдуманный стек: у неё нет промпта, инструментов и
 * рантайма, и единственный честный ответ — «в разработке».
 */
export default function StackTab({ agent }: { agent: AgentSummary }) {
  const { t } = useAdminI18n();
  const copy = t.agents.passport.stack;
  const stack = stackForAgent(agent.slug);

  if (isStubAgent(agent.slug)) {
    return (
      <div className="rounded-agentos border border-agentos-line bg-agentos-soft px-3.5 py-3">
        <p className="text-[12.5px] font-medium text-agentos-ink">{copy.stubTitle}</p>
        <p className="mt-1 text-[11.5px] leading-[1.55] text-agentos-muted">{copy.stubText}</p>
      </div>
    );
  }

  const providers = providersFor(stack.model);

  return (
    <div className="space-y-5">
      <section aria-labelledby="admin-passport-model">
        <div className="flex items-center justify-between gap-3">
          <h3
            id="admin-passport-model"
            className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle"
          >
            {copy.modelLabel}
          </h3>
          <span className="inline-flex items-center rounded-full border border-agentos-line px-2 py-0.5 text-[9.5px] uppercase tracking-[0.1em] text-agentos-muted">
            {stack.model === 'vision' ? copy.modelVision : copy.modelText}
          </span>
        </div>
        <dl className="mt-2 divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
          {providers.map((provider) => (
            <div
              key={provider.id}
              className="flex items-baseline justify-between gap-3 px-3 py-2"
            >
              <dt className="text-[12px] text-agentos-ink">{provider.label}</dt>
              <dd className="min-w-0 truncate font-mono text-[11px] text-agentos-muted">
                {modelFor(provider, stack.model)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-1.5 text-[10.5px] leading-[1.5] text-agentos-subtle">{copy.chainHint}</p>
      </section>

      <section aria-labelledby="admin-passport-tools">
        <h3
          id="admin-passport-tools"
          className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle"
        >
          {copy.toolsLabel}
        </h3>
        {stack.tools.length === 0 ? (
          <p className="mt-1.5 max-w-[62ch] text-[11.5px] leading-[1.55] text-agentos-muted">
            {copy.noTools}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-agentos-line overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card">
            {stack.tools.map((toolId) => {
              const Icon = TOOL_ICONS[toolId];
              const tool = copy.tools[toolId];
              return (
                <li key={toolId} className="flex items-start gap-2.5 px-3 py-2.5">
                  <Icon
                    size={14}
                    strokeWidth={1.8}
                    className="mt-0.5 shrink-0 text-agentos-muted"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-agentos-ink">{tool.label}</p>
                    <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">
                      {tool.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="admin-passport-memory" className="space-y-3">
        <h3
          id="admin-passport-memory"
          className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle"
        >
          {copy.memoryLabel}
        </h3>
        <p className="max-w-[62ch] text-[11.5px] leading-[1.55] text-agentos-muted">
          {copy.memoryText}
        </p>
        {stack.output === 'action' ? (
          <div className="rounded-agentos border border-agentos-line bg-agentos-soft px-3 py-2.5">
            <p className="text-[11px] font-medium text-agentos-ink">{copy.approvalLabel}</p>
            <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">
              {copy.approvalText}
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
