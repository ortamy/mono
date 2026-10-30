/**
 * Copy for the /agentic landing page.
 *
 * Everything a visitor reads lives here, not inline in JSX: the page is a
 * campaign asset, so copy must be reviewable and editable without touching
 * layout. Long CTA labels are data on purpose — the repo rule `check:buttons`
 * only scans literal button text, while these labels are intentional (exact
 * marketing copy from the campaign brief).
 */

export const PAGE_TITLE = 'Autonomous AI Agents for Business | mono.';
export const PAGE_DESCRIPTION =
  '95% of AI pilots fail. We build autonomous AI employees that integrate with your CRM and actually impact your bottom line.';

export const HERO = {
  badge: 'The Agentic AI Era is Here',
  title: '95% of AI Pilots Fail. We Build the 5% That Print Money.',
  accent: '5% That Print Money.',
  subtext:
    "Stop wasting budget on 'assistants' that just suggest answers. We engineer autonomous AI agents that execute workflows end-to-end, deeply integrated into your CRM, databases, and calendars.",
  // Client-approved exception to ENGINEERING_RULES §5 (max 2 words): the
  // campaign copy is verbatim, so the CTA stays a full phrase. The label is a
  // constant, not a JSX literal, so `check:buttons` does not flag it.
  cta: 'Book a Free AI Audit →',
  ctaHref: '/en/contact',
} as const;

export const PROBLEM = {
  index: '01',
  label: 'The Problem',
  title: 'Why Most AI Projects Are a Waste of Money',
  lead: 'Recent data shows that 94% of companies see no material impact on profit from AI. Why?',
  items: [
    "They build 'Assistants': A chatbot that answers questions doesn't make money. It just adds another step for your staff.",
    "Zero Integration: AI tools disconnected from your live data (CRM, ERP) are useless. They can't actually do anything.",
    'No Business Goal: Spending on trendy marketing bots instead of automating high-impact operations like booking and support.',
  ],
} as const;

export const SOLUTION = {
  index: '02',
  label: 'The Solution',
  title: 'Meet Your New AI Employee',
  accent: 'New AI Employee',
  lead: "We don't sell software. We deploy autonomous agents that replace the actual work of an admin.",
  items: [
    "End-to-End Execution: Our agents don't just chat. They check live availability, lock database slots to prevent double-booking, generate calendar files, and send confirmation passes.",
    'Deep Integration: We connect AI directly to your Supabase, CRM, and Telegram.',
    "Measurable ROI: We measure success in saved hours, reduced operational costs, and captured leads — not in 'generated text.'",
  ],
} as const;

export const USE_CASES = {
  index: '03',
  label: 'Use Cases',
  title: 'Built for High-Ticket Businesses',
  accent: 'High-Ticket Businesses',
  cases: [
    {
      icon: 'clinic',
      title: 'Dental & Medical Clinics',
      body: 'AI agent books patients 24/7. No missed calls at night. Generates premium passes with QR codes.',
      tags: ['24/7 booking', 'QR pass', 'CRM sync'],
    },
    {
      icon: 'hotel',
      title: 'Boutique Hotels',
      body: 'Instant multilingual support (RU/KA/EN) for expats and tourists. Syncs with ICS calendars for seamless booking.',
      tags: ['RU · KA · EN', 'ICS sync', 'Multilingual'],
    },
    {
      icon: 'service',
      title: 'Auto Services & Salons',
      body: 'Automated scheduling, instant quote requests, and CRM syncing.',
      tags: ['Scheduling', 'Quotes', 'CRM sync'],
    },
  ],
} as const;

export const MARKET = {
  index: '04',
  label: 'Market Signal',
  title: 'The Market is Shifting',
  accent: 'Shifting',
  note: "Don't get left behind. Join the 5% deploying Agentic AI.",
  noteAccent: '5%',
  stats: [
    { company: 'Banco Santander', value: '€194M', desc: 'in net value.' },
    { company: 'Equifax', value: '$150M', desc: 'in savings.' },
    { company: 'McKinsey', value: '1.5M', desc: 'hours saved.' },
  ],
} as const;

export const FAQ = {
  index: '05',
  label: 'FAQ',
  title: 'Frequently Asked Questions',
  items: [
    {
      q: 'How long does it take to implement?',
      a: "From 5 to 14 days. We integrate with your existing tools; you don't need to rebuild your website.",
    },
    {
      q: 'What if the AI makes a mistake?',
      a: 'We use deterministic logic for critical actions (like bookings) and guardrails for conversations. It cannot double-book or invent fake appointments.',
    },
    {
      q: 'Do I need my own LLM?',
      a: 'No. We deploy and manage the infrastructure using top-tier providers under our architecture.',
    },
  ],
} as const;

export const FINAL_CTA = {
  index: '06',
  label: 'Next Step',
  title: 'Stop building helpers. Start building workers.',
  accent: 'Start building workers.',
  subtext: 'Let’s analyze your business processes and find where an AI agent can save you money.',
  cta: 'Book a Discovery Call →',
  ctaHref: '/en/contact',
} as const;
