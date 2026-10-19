/** Страница кейса AI-агента: общие секции для /agents и /en/agents. */
import Link from 'next/link';
import { ArrowLeft, Send } from 'lucide-react';
import type { AgentCase } from '@/data/agent-cases';
import { getAgentCases } from '@/data/agent-cases';
import AgentCaseScreenshot from '@/components/agents/agent-case-screenshot';
import { AGENT_CASE_ICONS } from '@/components/agents/agent-case-icons';
import { AGENT_SCREENS } from '@/components/agents/agent-screens';
import AgentArchitecture from '@/components/agents/agent-architecture';
import AgentBeforeAfter from '@/components/agents/agent-before-after';
import { SupportTimeline } from '@/components/agents/support-furniture-sections';
import WbContentRoi from '@/components/agents/wb-content-roi';
import { WbContentQuote, WbContentTeam, WbContentTechProof, WbContentTimeline } from '@/components/agents/wb-content-sections';
import { WbContentAfterScreens } from '@/components/agents/wb-content-proof';
import CompetitiveResearchRoi from '@/components/agents/competitive-research-roi';
import {
  CompetitiveResearchCompare,
  CompetitiveResearchGuarantee,
  CompetitiveResearchQuote,
  CompetitiveResearchTeam,
  CompetitiveResearchTechProof,
  CompetitiveResearchTimeline,
} from '@/components/agents/competitive-research-sections';
import SalesAgentB2bRoi from '@/components/agents/sales-agent-b2b-roi';
import {
  SalesAgentB2bCompare,
  SalesAgentB2bGuarantee,
  SalesAgentB2bQuote,
  SalesAgentB2bTeam,
  SalesAgentB2bTechProof,
  SalesAgentB2bTimeline,
} from '@/components/agents/sales-agent-b2b-sections';
import MarketplaceAnalystRoi from '@/components/agents/marketplace-analyst-roi';
import {
  MarketplaceAnalystCompare,
  MarketplaceAnalystGuarantee,
  MarketplaceAnalystTech,
  MarketplaceAnalystTeam,
  MarketplaceAnalystTimeline,
} from '@/components/agents/marketplace-analyst-sections';
import { AgentStackRow } from '@/components/agents/agent-stack-logos';
import type { AgentsLang } from '@/lib/locale';
import { agentsHomePath, agentsWorkPath } from '@/lib/locale';

const SCREEN_KIND_LABELS: Record<AgentsLang, Record<string, string>> = {
  ru: {
    chat: 'Чат',
    grid: 'Сетка',
    terminal: 'Лог',
    economics: 'Дашборд',
    form: 'Форма',
    feed: 'Лента',
    funnel: 'Воронка',
    article: 'Дайджест',
  },
  en: {
    chat: 'Chat',
    grid: 'Grid',
    terminal: 'Log',
    economics: 'Dashboard',
    form: 'Form',
    feed: 'Feed',
    funnel: 'Funnel',
    article: 'Digest',
  },
};

const COPY: Record<AgentsLang, {
  back: string;
  agentBadge: string;
  savings: string;
  payback: string;
  stack: string;
  architecture: string;
  screens: string;
  next: string;
  discuss: string;
}> = {
  ru: {
    back: 'Назад к кейсам',
    agentBadge: 'AI-агент',
    savings: 'Экономия',
    payback: 'Окупаемость',
    stack: 'Стек и интеграции',
    architecture: 'Архитектура агента',
    screens: 'Экраны агента',
    next: 'Следующий кейс',
    discuss: 'Обсудить проект',
  },
  en: {
    back: 'Back to cases',
    agentBadge: 'AI agent',
    savings: 'Savings',
    payback: 'Payback',
    stack: 'Stack and integrations',
    architecture: 'Agent architecture',
    screens: 'Agent screens',
    next: 'Next case',
    discuss: 'Discuss the project',
  },
};

export default function AgentCaseView({ item, lang = 'ru' }: { item: AgentCase; lang?: AgentsLang }) {
  const copy = COPY[lang];
  const home = agentsHomePath(lang);
  const cases = getAgentCases(lang);
  const index = cases.findIndex((c) => c.slug === item.slug);
  const next = cases[(index + 1) % cases.length];
  const CaseIcon = AGENT_CASE_ICONS[item.preview];
  const NextIcon = AGENT_CASE_ICONS[next.preview];

  return (
    <article lang={lang === 'en' ? 'en' : undefined}>
      {/* Верх: назад + мета */}
      <header className="mx-auto max-w-[1100px] px-5 pt-8 sm:px-8 sm:pt-12">
        <Link
          href={`${home}#work`}
          className="inline-flex items-center gap-2 text-[13px] d-muted transition-colors hover:text-[var(--d-ink)]"
        >
          <ArrowLeft size={15} strokeWidth={1.5} aria-hidden /> {copy.back}
        </Link>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
            <CaseIcon size={18} strokeWidth={1.6} />
          </span>
          <span className="rounded-full border border-[var(--d-line)] px-3 py-1 text-[12px] d-muted">
            {copy.agentBadge} · {item.agentType}
          </span>
        </div>

        <h1 className="mt-4 max-w-[760px] text-balance text-2xl font-bold leading-[1.15] tracking-[-1px] text-[var(--d-ink)] sm:text-3xl lg:text-5xl lg:leading-[1.1] lg:tracking-[-1.5px]">
          {item.title}
        </h1>
        <p className="mt-4 max-w-[620px] text-[16px] leading-[1.65] d-muted">{item.subtitle}</p>
      </header>

      {/* Превью — рабочий экран агента. */}
      <div className="mx-auto mt-8 max-w-[1100px] px-5 sm:px-8">
        <AgentCaseScreenshot item={item} />
      </div>

      {/* Метрики */}
      <div className="mx-auto mt-6 max-w-[1100px] px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {item.metrics.map((m) => (
            <div key={m.label} className="d-card p-4 text-center sm:text-left">
              <div className="text-[clamp(24px,3.5vw,30px)] font-bold tabular-nums text-[var(--d-ink)]">
                {m.value}
              </div>
              <div className="mt-1 text-[13px] d-muted">{m.label}</div>
            </div>
          ))}
        </div>
        <dl className="d-card mt-3 grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
          <div>
            <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] d-faint">{copy.savings}</dt>
            <dd className="mt-1 text-[20px] font-bold tabular-nums text-[var(--d-ink)]">{item.savings}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] d-faint">{copy.payback}</dt>
            <dd className="mt-1 text-[20px] font-bold tabular-nums text-[var(--d-ink)]">{item.payback}</dd>
          </div>
        </dl>
        {item.slug === 'wb-content-agent' ? (
          <>
            <WbContentRoi />
            <WbContentQuote />
          </>
        ) : null}
        {item.slug === 'competitive-research' ? (
          <>
            <CompetitiveResearchRoi />
            <CompetitiveResearchQuote />
          </>
        ) : null}
        {item.slug === 'sales-agent-b2b' ? (
          <>
            <SalesAgentB2bRoi />
            <SalesAgentB2bQuote />
          </>
        ) : null}
        {item.slug === 'marketplace-analyst' ? (
          <>
            <MarketplaceAnalystRoi />
          </>
        ) : null}
        <AgentBeforeAfter item={item} lang={lang} />
      </div>

      {/* Стек и архитектура */}
      <div className="mx-auto mt-6 max-w-[1100px] px-5 sm:px-8">
        <section className="border-y border-[var(--d-line)] py-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] d-faint">{copy.stack}</h2>
          <AgentStackRow stack={item.stack} />
        </section>
        <section className="border-b border-[var(--d-line)] py-5">
          <div id="architecture" className="scroll-mt-20">
            <h2 className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">{copy.architecture}</h2>
            <div className="mt-3">
              <AgentArchitecture nodes={item.architecture} />
            </div>
          </div>
          {item.slug === 'support-furniture' ? (
            <>
              <SupportTimeline />
            </>
          ) : null}
        </section>
        {item.slug === 'wb-content-agent' ? (
          <>
            <WbContentTechProof />
            <WbContentTimeline />
            <WbContentTeam />
          </>
        ) : null}
        {item.slug === 'competitive-research' ? (
          <>
            <CompetitiveResearchTechProof />
            <CompetitiveResearchTimeline />
            <CompetitiveResearchTeam />
            <CompetitiveResearchGuarantee />
            <CompetitiveResearchCompare />
          </>
        ) : null}
        {item.slug === 'sales-agent-b2b' ? (
          <>
            <SalesAgentB2bTechProof />
            <SalesAgentB2bTimeline />
            <SalesAgentB2bTeam />
            <SalesAgentB2bGuarantee />
            <SalesAgentB2bCompare />
          </>
        ) : null}
        {item.slug === 'marketplace-analyst' ? (
          <>
            <MarketplaceAnalystTech />
            <MarketplaceAnalystTimeline />
            <MarketplaceAnalystTeam />
            <MarketplaceAnalystGuarantee />
            <MarketplaceAnalystCompare />
          </>
        ) : null}
      </div>
      {/* Экраны — hi-fi макеты из AGENT_SCREENS, не CaseMock. */}
      <section className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
        <h2 className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">{copy.screens}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {item.screens.map((screen, i) => {
            const ScreenView = AGENT_SCREENS[item.preview][i];
            return (
              <figure key={screen.title} className="d-card overflow-hidden flex flex-col h-full">
                <div className="d-screen-bar" aria-hidden>
                  <span className="d-screen-dot" />
                  <span className="d-screen-dot" />
                  <span className="d-screen-dot" />
                </div>
                <div className="relative aspect-[16/10] [container-type:inline-size]">
                  {ScreenView ? <ScreenView /> : null}
                </div>
                <figcaption className="px-4 py-3 mt-auto flex-shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[var(--d-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--d-ink)]">{SCREEN_KIND_LABELS[lang][screen.kind] ?? screen.kind}</span>
                    <span className="block text-[14px] font-semibold text-[var(--d-ink)]">{screen.title}</span>
                  </div>
                  <span className="mt-1.5 block max-w-[60ch] text-[13px] leading-[1.65] d-muted">{screen.desc}</span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>
      {item.slug === 'wb-content-agent' ? <WbContentAfterScreens /> : null}

      {/* Навигация + CTA */}
      <section className="d-surface border-t border-[var(--d-line)]">
        <div className="mx-auto flex max-w-[1100px] flex-col gap-5 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-16">
          <div>
            <p className="text-[12px] d-faint">{copy.next}</p>
            <Link
              href={agentsWorkPath(next.slug, lang)}
              className="mt-1 inline-flex items-center gap-2 text-[17px] font-semibold text-[var(--d-ink)] hover:underline"
            >
              <NextIcon size={17} strokeWidth={1.6} aria-hidden /> {next.title}
            </Link>
          </div>
          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            <a href={`${home}#contact`} className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
              <Send size={16} strokeWidth={1.5} aria-hidden /> {copy.discuss}
            </a>
          </div>
        </div>
      </section>
    </article>
  );
}
