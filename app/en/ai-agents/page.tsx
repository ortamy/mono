import { Mail, MessageCircle, Send } from 'lucide-react';
import { AGENT_PRICING_FAQ } from '@/data/agent-packages';
import { getAgentCases } from '@/data/agent-cases';
import AgentCaseCard from '@/components/agents/agent-case-card';
import AgentContactForm from '@/components/agents/agent-contact-form';
import AgentPackagesSection from '@/components/agents/agent-packages-section';
import AgentRoiCalculator from '@/components/agents/agent-roi-calculator';
import { loadDataJSON } from '@/lib/content';
import { EMAIL } from '@/lib/header-nav';
import type { SiteConfig } from '@/lib/data-types';

const siteEn = loadDataJSON<SiteConfig>('site.json');

const FAQ = [
  {
    q: 'How long does it take to launch an agent?',
    a: 'A pilot takes 2 weeks; a production agent with integrations takes 3–4 weeks. You see the first dialogue prototype on day 3.',
  },
  {
    q: 'What data does the agent run on?',
    a: 'Yours: knowledge base, CRM, site, 1C, spreadsheets. Nothing goes into public training sets — the model only gets request context.',
  },
  {
    q: 'What if the agent is wrong?',
    a: 'Every scenario has a confidence threshold: below it, the reply goes to an operator. All conversations are logged; quality is visible on the dashboard.',
  },
  {
    q: 'Do I need my own developer?',
    a: 'No: I own scenarios, build, integrations, and launch. From you — access and an expert who checks answers at the start.',
  },
  {
    q: 'Will you integrate with our CRM and site?',
    a: 'In custom projects — yes: Telegram, WhatsApp, amoCRM, Bitrix24, WordPress, custom sites, 1C and documented APIs. The concierge widget itself currently runs on the website and Telegram; WhatsApp is in development.',
  },
  {
    q: AGENT_PRICING_FAQ.en.q,
    a: AGENT_PRICING_FAQ.en.a,
  },
  {
    q: 'What if I want to leave?',
    a: 'The code, knowledge base, and data are yours. I hand over the repo, scenarios, and access: you can leave any time, and the agent keeps running without me.',
  },
  {
    q: 'What if the agent cannot handle the load?',
    a: 'I refund 50% within 30 days if the agent does not process 40% of requests. The first month of support is free.',
  },
];

export default function EnAgentsPage() {
  const cases = getAgentCases('en');

  return (
    <div lang="en">
      <section id="chatbot" className="mx-auto max-w-[1100px] scroll-mt-20 px-5 py-10 sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">AI agents</p>
        <h1 className="mt-3 max-w-[760px] text-balance text-[clamp(32px,5vw,52px)] font-bold leading-[1.1] tracking-[-1.5px] text-[var(--d-ink)]">
          Agents that close routine work — support, sales, content, analytics
        </h1>
        <p className="mt-4 max-w-[560px] text-[16px] leading-[1.65] d-muted">
          A 2-week pilot. Five demo scenarios below — not live client cases; packages and a request form further down.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="#contact" className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
            Request pilot
          </a>
          <a href="#work" className="d-btn d-btn-ghost h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
            See scenarios
          </a>
        </div>
      </section>

      <AgentRoiCalculator lang="en" />

      <section id="work" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Scenario examples</p>
              <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
                Agent scenarios, not client cases
              </h2>
            </div>
            <p className="max-w-[380px] text-[14px] leading-[1.6] d-muted">
              Five demo scenarios: support, sales, content, analytics, and research.
              Each has its own data, integrations, and the metric it is built for.
              These are not signed client results: the studio has no paying clients yet.
            </p>
          </div>

          <div className="mt-8 grid items-stretch gap-5 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
            {cases.map((item) => (
              <AgentCaseCard key={item.slug} item={item} lang="en" />
            ))}
          </div>
        </div>
      </section>

      <AgentPackagesSection lang="en" />

      <section id="faq" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">FAQ</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Common questions
          </h2>
          <div className="mt-8 max-w-[800px] space-y-3">
            {FAQ.map((item) => (
              <details key={item.q} className="d-card group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-[var(--d-ink)] [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="d-faint transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-[14px] leading-[1.65] d-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Request</p>
              <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
                Tell me which routine to close
              </h2>
              <p className="mt-4 max-w-[420px] text-[15px] leading-[1.65] d-muted">
                I reply within a day with a scenario, success metric, and a pilot estimate.
                Telegram or WhatsApp is faster if you want to write directly.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer" className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <Send size={16} strokeWidth={1.5} aria-hidden /> Telegram
                </a>
                <a href={siteEn.contacts.whatsapp ?? 'https://wa.me/995501442150'} target="_blank" rel="noreferrer" className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <MessageCircle size={16} strokeWidth={1.5} aria-hidden /> WhatsApp
                </a>
                <a href={`mailto:${EMAIL}`} className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center justify-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <Mail size={16} strokeWidth={1.5} aria-hidden /> {EMAIL}
                </a>
              </div>
            </div>
            <AgentContactForm lang="en" />
          </div>
        </div>
      </section>
    </div>
  );
}
