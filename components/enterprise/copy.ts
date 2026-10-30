import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for the English-only /enterprise landing page.
 *
 * All visible strings live here, not in JSX:
 *  - the campaign CTAs («Book an Enterprise Discovery», «Book a Discovery Call»)
 *    are approved offer copy and exceed the two-word button limit, so they are
 *    rendered from variables and never appear as literals in a button;
 *  - the page has no RU/KA twin yet, so there is a single dictionary and no
 *    `lang` switch. When a translation arrives, it belongs next to this file.
 */

export const ENTERPRISE_TELEGRAM = TELEGRAM;

export type EnterpriseIcon =
  | 'layers'
  | 'users'
  | 'message'
  | 'target'
  | 'network'
  | 'workflow'
  | 'user-check'
  | 'database'
  | 'trending-up'
  | 'landmark'
  | 'shield-check'
  | 'briefcase';

export interface EnterpriseCta {
  label: string;
  href: string;
}

export interface EnterpriseCard {
  icon: EnterpriseIcon;
  title: string;
  text: string;
}

export interface EnterpriseStep extends EnterpriseCard {
  badge?: string;
}

export interface EnterpriseOffer {
  phase: string;
  title: string;
  pricePrefix?: string;
  price: string;
  priceSuffix?: string;
  description: string;
  deliverables: readonly string[];
  note: string;
  featured?: boolean;
  badge?: string;
}

export const enterpriseCopy = {
  meta: {
    title: 'Agentic Operating System for enterprise',
    description:
      'A multi-agent operating layer for 100+ employee companies: deterministic execution, human approval on every irreversible action, and an audit trail your CTO can defend.',
  },

  nav: {
    links: [
      { label: 'Problem', href: '#problem' },
      { label: 'Architecture', href: '#architecture' },
      { label: 'Engagements', href: '#engagements' },
    ],
    cta: { label: 'Start discovery', href: ENTERPRISE_TELEGRAM } satisfies EnterpriseCta,
    themeDark: 'Switch to dark theme',
    themeLight: 'Switch to light theme',
  },

  hero: {
    badge: 'Enterprise Agentic OS',
    titleLead: 'Stop hiring.',
    titleRest: 'Start orchestrating.',
    subtext:
      "We don't sell AI tools. We build a multi-agent network that runs your operations, forecasts impact, and waits for your approval.",
    cta: {
      label: 'Book an Enterprise Discovery',
      href: ENTERPRISE_TELEGRAM,
    } satisfies EnterpriseCta,
    proof: [
      'For 100+ employee companies',
      'Human approval on every write',
      'Paid discovery, fixed scope',
    ],
    visualSr:
      'Preview of the Agentic OS control plane: a central Meta-Orchestrator connected to Sales, Finance, QA, and HR agents.',
    network: {
      product: 'mono.',
      plane: 'Control plane',
      live: 'Live',
      time: '09:41:22',
      label: 'Network',
      summary: '4 agents · 1 orchestrator',
      orchestrator: {
        name: 'Meta-Orchestrator',
        status: 'Online',
        load: '72%',
        tasks: '14 tasks in flight',
      },
      agents: [
        { name: 'Sales', metric: '12 open', icon: 'trending-up' as const },
        { name: 'Finance', metric: '3 approvals', icon: 'landmark' as const },
        { name: 'QA', metric: '7 checks', icon: 'shield-check' as const },
        { name: 'HR', metric: '2 tasks', icon: 'briefcase' as const },
      ],
      metrics: [
        { label: 'Autonomous', value: '82%' },
        { label: 'Cycle time', value: '4.2h' },
        { label: 'Cost / task', value: '$1.84' },
      ],
      caption: 'One request. Four functions. One approval gate.',
    },
  },

  problem: {
    index: '01',
    label: 'The problem',
    title: 'The SaaS Era is Over.',
    cards: [
      {
        icon: 'layers',
        title: 'Legacy Systems',
        text: 'Disconnected CRMs, ERPs, and databases.',
      },
      {
        icon: 'users',
        title: 'Operational Overhead',
        text: 'Paying 10 people to do what 1 AI network could manage.',
      },
      {
        icon: 'message',
        title: 'The AI Illusion',
        text: "Chatbots that don't actually execute tasks or impact the bottom line.",
      },
    ] satisfies readonly EnterpriseCard[],
    footnote: 'The bottleneck is not intelligence. It is coordination.',
  },

  solution: {
    index: '02',
    label: 'The solution',
    title: 'Meet the Agentic Operating System.',
    lead: 'A web of specialized AI agents working in a Human-in-the-Loop ecosystem.',
    steps: [
      {
        icon: 'target',
        title: 'Intent',
        text: 'A goal, an event, or a KPI deviation enters the operating system.',
      },
      {
        icon: 'network',
        title: 'Meta-Orchestrator',
        text: 'It decomposes the goal, forecasts impact, and routes work across functions.',
      },
      {
        icon: 'workflow',
        title: 'Sub-agent network',
        text: 'Specialized agents execute in parallel with scoped tools and permissions.',
      },
      {
        icon: 'user-check',
        title: 'Human approver',
        text: 'Irreversible actions pause for explicit approval, with evidence and an audit trail.',
        badge: 'Approval gate',
      },
      {
        icon: 'database',
        title: 'Execution',
        text: 'Validated writes land in your systems of record; actual impact is reported back.',
      },
    ] satisfies readonly EnterpriseStep[],
    guarantees: [
      {
        title: 'Deterministic writes',
        text: 'Critical actions run as code, not as freehand model output.',
      },
      {
        title: 'Evidence per approval',
        text: 'Every pause shows the proposal, the policy, and the trace.',
      },
      {
        title: 'Scoped permissions',
        text: 'Each agent carries its own tools, limits, and evaluation suite.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Engagements',
    title: 'How we work.',
    lead: 'A paid audit, a fixed-scope build, then an operating retainer. No free pilots.',
    cards: [
      {
        phase: 'Phase 01',
        title: 'Discovery & Audit',
        price: '$10k',
        description: 'We analyze your workflows and find bottlenecks.',
        deliverables: [
          'Process and system inventory',
          'Bottleneck and opportunity map',
          'Impact forecast and risk register',
        ],
        note: 'Paid engagement',
      },
      {
        phase: 'Phase 02',
        title: 'Implementation',
        pricePrefix: 'from',
        price: '$100k',
        description: 'We build and integrate your custom Agentic OS.',
        deliverables: [
          'Orchestrator and agent network',
          'CRM, ERP, and data integrations',
          'HITL workflows and guardrails',
        ],
        note: 'Fixed scope · production rollout',
        featured: true,
        badge: 'Core build',
      },
      {
        phase: 'Phase 03',
        title: 'Retainer',
        price: '$10k+',
        priceSuffix: '/mo',
        description: 'Continuous monitoring, self-improvement, and support.',
        deliverables: [
          'Evaluation and regression suites',
          'Agent tuning and onboarding',
          'SLA-backed support',
        ],
        note: 'Live operation · monthly',
      },
    ] satisfies readonly EnterpriseOffer[],
    footnote:
      'Implementation is scoped by integration count and legacy complexity, not by seats. Every phase starts with a written scope.',
  },

  finalCta: {
    eyebrow: 'Next step',
    title: 'Ready to scale without hiring?',
    subtext: "Let's discuss how an Agentic OS can reduce your operational costs by 40%.",
    cta: {
      label: 'Book a Discovery Call',
      href: ENTERPRISE_TELEGRAM,
    } satisfies EnterpriseCta,
    meta: ['30 min', 'CTO / COO', 'Telegram'],
    note: 'Bring one workflow. We will map where the hours go.',
  },

  footer: {
    tagline: 'Agentic Operating System for enterprise.',
    links: [
      { label: 'Privacy', href: '/en/privacy' },
      { label: 'Terms', href: '/en/terms' },
      { label: 'Telegram', href: ENTERPRISE_TELEGRAM, external: true },
      { label: 'Email', href: 'mailto:monoai_support@proton.me' },
    ],
    rights: 'Agentic Operating System · Enterprise',
  },
} as const;
