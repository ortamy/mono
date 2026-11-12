import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import AutomationLevels from '@/components/home/automation-levels';
import HowItWorks from '@/components/home/how-it-works';
import Reviews from '@/components/home/reviews';
import RoleScenarios from '@/components/home/role-scenarios';
import AgentSearch from '@/components/marketplace/agent-search';
import FeaturedAgents from '@/components/marketplace/featured-agents';
import FounderBlock from '@/components/marketing/founder-block';
import { B2aOfferJsonLd, FaqJsonLd } from '@/components/seo/json-ld';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';
import { listCatalog } from '@/lib/marketplace/catalog';
import { toCatalogProductDto } from '@/lib/marketplace/dto';

/**
 * /en — the English twin of the marketplace home.
 *
 * Structure and data are identical to app/page.tsx: hero search, top agents,
 * how it works, levels, reviews, founder, FAQ. Every visible string is English; shared
 * components pick their labels from `marketplaceCopy('en')`, so the English
 * page cannot fall back to Russian copy.
 *
 * The old studio blocks (services, vertical scenarios, the AI concierge
 * preview) are gone: the home page sells the agent catalog, not a web studio.
 * The AEO input also stays on /en/ai-search only.
 */
export const metadata: Metadata = buildMetadata({
  title: 'AI agent marketplace — hire a team for your business',
  description:
    'The scanner finds the problem, the agent fixes it: an AI agent marketplace for audit, sales and support. Agent OS from $29/mo, agents from $49/mo, launched 24/7.',
  // Social preview sells the marketplace itself, not the Agent OS price: a short
  // brand title and one clear choice. Mirrors the RU home card.
  ogTitle: 'AI Agent Marketplace | mono.',
  ogDescription:
    'Hire a team of AI agents for your business. Or check for free whether ChatGPT recommends your site or your competitors.',
  path: '/en',
  languages: { ru: '/', en: '/en', 'x-default': '/' },
});

/**
 * Label of the large catalog CTA, approved by the client word for word. Regular
 * buttons stay within two words (docs/ui/RULES.md §1); this is the same narrow
 * content exception as on the RU home page, kept in one place on purpose.
 */
const CATALOG_CTA = 'Browse all agents';

/**
 * FAQ — the EN twin of the RU list. Same questions and the same price facts
 * ($29 Agent OS, agents from $49), so the visible block, the FAQPage JSON-LD
 * and /en/pricing cannot drift.
 */
const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'What is the AI agent marketplace?',
    a: 'A catalog of ready-made AI employees: audit, sales, support and marketing. Every agent shows its price, plans and limits before you buy.',
  },
  {
    q: 'What is Agent OS?',
    a: 'The product base: a dashboard, 1,000 credits per month and access to agent purchases. The subscription costs $29/mo; without it an agent cannot be connected.',
  },
  {
    q: 'How much does it cost?',
    a: 'Agent OS is $29/mo. Ready-made agents start at $49/mo depending on the role and plan. Enterprise is a separate project; we scope the estimate after reviewing the task.',
  },
  {
    q: 'How do I buy an agent?',
    a: 'Connect Agent OS, pick an agent in the catalog and pay for access. Once the payment is confirmed the agent appears in your dashboard — launch it right away.',
  },
  {
    q: 'How is an AI agent different from a chatbot?',
    a: 'A chatbot replies from a script; an agent replies from a knowledge base (RAG), calls tools and APIs, and hands complex cases to a human with the dialogue context. Answer quality is tested, not guessed.',
  },
  {
    q: 'Can the agent connect to a CRM or 1C?',
    a: 'Yes. We integrate amoCRM, Bitrix24, 1C and Altegio: leads go to the CRM, data is read through APIs, and statuses and events are sent via webhooks.',
  },
  {
    q: 'What if the agent does not know the answer?',
    a: 'It does not make things up: when the knowledge base has no answer or the question needs a human, the dialogue is escalated to an operator with its history. The customer never gets false information.',
  },
  {
    q: 'Can I cancel the subscription?',
    a: 'Yes, the subscription can be cancelled at any time. Access to the agent remains until the end of the paid period, and there is nothing to renew afterwards.',
  },
  {
    q: 'How fast does an agent launch?',
    a: 'Access is granted automatically once the payment is confirmed; you launch the agent from the dashboard. CRM and 1C integrations are a separate project with a timeline fixed in the contract.',
  },
];

export default async function EnHomePage() {
  // The top-agents shelf is read on the server: the cards are in the raw HTML
  // (answer engines see names and prices without JS) and there is no skeleton
  // on the first screen. A catalog failure falls back to the client fetch.
  const catalog = await listCatalog().catch(() => []);
  const featured = catalog.map(toCatalogProductDto);

  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* HERO — the same composition as the RU home: positioning, the large
            agent search, then three price facts. The hairline grid comes from
            --mono-grid and fades under a radial mask, no glass or glow. */}
        <section className="relative isolate border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
          />

          <div className="mx-auto flex max-w-[1100px] flex-col items-center px-5 pb-16 pt-20 text-center sm:px-8 sm:pb-20 sm:pt-28 lg:pt-32">
            <p className="text-eyebrow uppercase text-agentos-subtle">/ AI agent marketplace</p>

            {/* Each span carries its own colour: the legacy `h1 span` rule in
                globals.css would otherwise mute the whole first line. */}
            <h1 className="mt-6 max-w-[1040px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1 lg:text-display">
              <span className="block text-agentos-ink">Hire a team of AI agents</span>
              <span className="block text-agentos-muted">for your business</span>
            </h1>

            <p className="mt-6 max-w-[680px] text-balance text-body-lg text-agentos-muted sm:text-lead">
              The scanner finds the problem, the agent fixes it: ready-made AI employees for sales, support and
              marketing. Pick a specialist or assemble a bundle in Agent OS.
            </p>

            <div className="mt-10 w-full max-w-[760px]">
              <AgentSearch lang="en" />
            </div>

            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-caption text-agentos-muted">
              <span className="whitespace-nowrap">No sign-up</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <span className="whitespace-nowrap">Agent OS — $29/mo</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <span className="whitespace-nowrap">Agents from $49/mo</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <Link
                href="/en/agents"
                className="inline-flex items-center gap-1 rounded-[2px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                All agents
                <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>

        {/* SCENARIOS BY ROLE — directly under the hero: the visitor recognises
            themselves (marketer, SEO, founder) and sees the find → fix path.
            Plain tabs with two sentences per role, no demo machinery. */}
        <RoleScenarios lang="en" />

        {/* TOP AGENTS — directly under the hero, three catalog cards and the
            large catalog CTA. */}
        <FeaturedAgents lang="en" limit={3} ctaLabel={CATALOG_CTA} initialProducts={featured} />

        <HowItWorks lang="en" />

        <AutomationLevels lang="en" />

        {/* REVIEWS — social proof before the founder note. The same items are
            serialised into Review JSON-LD, so the visible cards and the schema
            cannot drift (the AEO `reviews` check reads both). */}
        <Reviews lang="en" />

        <FounderBlock lang="en" />

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <p className="text-eyebrow uppercase text-agentos-subtle">/ FAQ</p>

            <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <h2
                id="faq-title"
                className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
              >
                Frequently asked questions
              </h2>
              <p className="max-w-[440px] text-body leading-[1.65] text-agentos-muted">
                Agent OS, pricing and launch in short. If your question is not here, message us on Telegram.
              </p>
            </div>

            <div className="mt-10 grid gap-x-12 md:grid-cols-2">
              {FAQ_ITEMS.map((item) => (
                <article key={item.q} className="border-t border-agentos-line py-6">
                  <h3 className="text-h3 text-agentos-ink">{item.q}</h3>
                  <p className="mt-2 max-w-[520px] text-body leading-[1.65] text-agentos-muted">{item.a}</p>
                </article>
              ))}
            </div>

            <FaqJsonLd items={FAQ_ITEMS} id="mono-faq-jsonld-en" />
            {/* Same B2A readiness offer as the RU home, in English: the B2A
                scanner reads the price from the home page JSON-LD, so the two
                locales must not diverge (lib/b2a-offer.ts). */}
            <B2aOfferJsonLd lang="en" id="mono-b2a-offer-jsonld-en" />
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
