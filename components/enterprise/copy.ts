import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for the /enterprise (RU) and /en/enterprise (EN) landing pages.
 *
 * Both routes render the same component tree and differ only by dictionary, so
 * the pair cannot drift: the route picks a language, `enterpriseCopy(lang)`
 * returns that language's strings, and `EnterpriseLanding` passes the same
 * object down to every section.
 *
 * All visible strings live here, not in JSX:
 *  - the campaign CTAs («Book an Enterprise Discovery», «Book a Discovery
 *    Call», «Записаться на Enterprise Discovery», «Записаться на Discovery»)
 *    are approved offer copy and exceed the two-word button limit, so they are
 *    rendered from variables and never appear as literals in a button;
 *  - the trailing arrow in the approved copy is rendered by the button's
 *    ArrowRight icon, not stored in the label, matching the other campaign
 *    dictionaries (`components/agent-os/copy.ts`, `components/agentic/copy.ts`).
 */

export const ENTERPRISE_TELEGRAM = TELEGRAM;

export type EnterpriseLang = 'ru' | 'en';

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

export interface EnterpriseNetworkAgent {
  name: string;
  metric: string;
  icon: EnterpriseIcon;
}

export interface EnterpriseMetric {
  label: string;
  value: string;
}

export interface EnterpriseFooterLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface EnterpriseCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    titleLead: string;
    titleRest: string;
    subtext: string;
    cta: EnterpriseCta;
    proof: readonly string[];
    visualSr: string;
    network: {
      product: string;
      plane: string;
      live: string;
      time: string;
      label: string;
      summary: string;
      orchestrator: {
        name: string;
        status: string;
        load: string;
        tasks: string;
      };
      agents: readonly EnterpriseNetworkAgent[];
      metrics: readonly EnterpriseMetric[];
      caption: string;
    };
  };
  problem: {
    index: string;
    label: string;
    title: string;
    cards: readonly EnterpriseCard[];
    footnote: string;
  };
  solution: {
    index: string;
    label: string;
    title: string;
    lead: string;
    steps: readonly EnterpriseStep[];
    guarantees: ReadonlyArray<{ title: string; text: string }>;
  };
  pricing: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly EnterpriseOffer[];
    footnote: string;
  };
  finalCta: {
    eyebrow: string;
    title: string;
    subtext: string;
    cta: EnterpriseCta;
    meta: readonly string[];
    note: string;
  };
  footer: {
    tagline: string;
    links: readonly EnterpriseFooterLink[];
    rights: string;
  };
}

const EN: EnterpriseCopy = {
  meta: {
    title: 'Agentic Operating System for enterprise',
    description:
      'A multi-agent operating layer for 100+ employee companies: deterministic execution, human approval on every irreversible action, and an audit trail your CTO can defend.',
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
    },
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
        { name: 'Sales', metric: '12 open', icon: 'trending-up' },
        { name: 'Finance', metric: '3 approvals', icon: 'landmark' },
        { name: 'QA', metric: '7 checks', icon: 'shield-check' },
        { name: 'HR', metric: '2 tasks', icon: 'briefcase' },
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
    ],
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
    ],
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
    ],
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
    },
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
};

const RU: EnterpriseCopy = {
  meta: {
    title: 'Agentic Operating System для enterprise',
    description:
      'Мульти-агентный операционный слой для компаний от 100 сотрудников: детерминированное исполнение, подтверждение человеком каждого необратимого действия и журнал аудита, который защитит ваш CTO.',
  },

  hero: {
    badge: 'Enterprise Agentic OS',
    titleLead: 'Хватит нанимать.',
    titleRest: 'Начните оркестрировать.',
    subtext:
      'Мы не продаем ИИ-инструменты. Мы создаем мульти-агентную сеть, которая управляет вашими процессами, прогнозирует эффект и ждет вашего одобрения.',
    cta: {
      label: 'Записаться на Enterprise Discovery',
      href: ENTERPRISE_TELEGRAM,
    },
    proof: [
      'Для компаний от 100 сотрудников',
      'Подтверждение человеком каждой записи',
      'Платный аудит, фиксированный скоуп',
    ],
    visualSr:
      'Макет контура управления Agentic OS: центральный Мета-оркестратор связан с агентами продаж, финансов, QA и HR.',
    network: {
      product: 'mono.',
      plane: 'Контур управления',
      live: 'Онлайн',
      time: '09:41:22',
      label: 'Сеть',
      summary: '4 агента · 1 оркестратор',
      orchestrator: {
        name: 'Мета-оркестратор',
        status: 'Онлайн',
        load: '72%',
        tasks: '14 задач в работе',
      },
      agents: [
        { name: 'Продажи', metric: '12 открыто', icon: 'trending-up' },
        { name: 'Финансы', metric: '3 согласования', icon: 'landmark' },
        { name: 'QA', metric: '7 проверок', icon: 'shield-check' },
        { name: 'HR', metric: '2 задачи', icon: 'briefcase' },
      ],
      metrics: [
        { label: 'Автономно', value: '82%' },
        { label: 'Время цикла', value: '4.2ч' },
        { label: 'Стоимость задачи', value: '$1.84' },
      ],
      caption: 'Один запрос. Четыре функции. Одна точка подтверждения.',
    },
  },

  problem: {
    index: '01',
    label: 'Проблема',
    title: 'Эпоха SaaS закончилась.',
    cards: [
      {
        icon: 'layers',
        title: 'Устаревшие системы',
        text: 'Разрозненные CRM, ERP и базы данных.',
      },
      {
        icon: 'users',
        title: 'Операционные издержки',
        text: 'Оплата труда 10 человек за то, что может управлять 1 ИИ-сеть.',
      },
      {
        icon: 'message',
        title: 'Иллюзия ИИ',
        text: 'Чат-боты, которые не выполняют задачи и не влияют на прибыль.',
      },
    ],
    footnote: 'Узкое место — не интеллект. Это координация.',
  },

  solution: {
    index: '02',
    label: 'Решение',
    title: 'Познакомьтесь с Agentic Operating System.',
    lead: 'Сеть специализированных ИИ-агентов, работающих в экосистеме Human-in-the-Loop.',
    steps: [
      {
        icon: 'target',
        title: 'Намерение',
        text: 'Цель, событие или отклонение KPI попадает в операционную систему.',
      },
      {
        icon: 'network',
        title: 'Мета-оркестратор',
        text: 'Он декомпозирует цель, прогнозирует эффект и распределяет работу между функциями.',
      },
      {
        icon: 'workflow',
        title: 'Сеть агентов',
        text: 'Специализированные агенты выполняют задачи параллельно в рамках выданных инструментов и прав.',
      },
      {
        icon: 'user-check',
        title: 'Подтверждение человеком',
        text: 'Необратимые действия останавливаются для явного подтверждения — с доказательствами и журналом аудита.',
        badge: 'Точка подтверждения',
      },
      {
        icon: 'database',
        title: 'Выполнение',
        text: 'Валидированные записи попадают в ваши системы учёта; фактический эффект возвращается в отчётность.',
      },
    ],
    guarantees: [
      {
        title: 'Детерминированные записи',
        text: 'Критические действия выполняются кодом, а не свободным выводом модели.',
      },
      {
        title: 'Доказательства к каждому подтверждению',
        text: 'Каждая пауза показывает предложение, политику и трассировку.',
      },
      {
        title: 'Ограниченные права',
        text: 'У каждого агента свои инструменты, лимиты и набор оценок.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Форматы работы',
    title: 'Как мы работаем.',
    lead: 'Платный аудит, разработка с фиксированным объемом, затем операционный ретейнер. Никаких бесплатных пилотов.',
    cards: [
      {
        phase: 'Этап 01',
        title: 'Discovery & Аудит',
        price: '$10k',
        description: 'Анализируем процессы и находим узкие места.',
        deliverables: [
          'Инвентаризация процессов и систем',
          'Карта узких мест и возможностей',
          'Прогноз эффекта и реестр рисков',
        ],
        note: 'Платный этап',
      },
      {
        phase: 'Этап 02',
        title: 'Внедрение',
        pricePrefix: 'от',
        price: '$100k',
        description: 'Строим и интегрируем вашу Agent OS.',
        deliverables: [
          'Оркестратор и сеть агентов',
          'Интеграции с CRM, ERP и данными',
          'HITL-процессы и ограничители',
        ],
        note: 'Фиксированный объем · запуск в продакшен',
        featured: true,
        badge: 'Основная сборка',
      },
      {
        phase: 'Этап 03',
        title: 'Ретейнер',
        price: '$10k+',
        priceSuffix: '/мес',
        description: 'Постоянный мониторинг, улучшения и поддержка.',
        deliverables: [
          'Наборы оценок и регрессионных проверок',
          'Настройка и онбординг агентов',
          'Поддержка с SLA',
        ],
        note: 'Живая эксплуатация · ежемесячно',
      },
    ],
    footnote:
      'Объем внедрения определяется количеством интеграций и сложностью унаследованных систем, а не числом мест. Каждый этап начинается с письменного скоупа.',
  },

  finalCta: {
    eyebrow: 'Следующий шаг',
    title: 'Готовы масштабироваться без найма?',
    subtext: 'Давайте обсудим, как Agent OS может снизить ваши операционные расходы на 40%.',
    cta: {
      label: 'Записаться на Discovery',
      href: ENTERPRISE_TELEGRAM,
    },
    meta: ['30 мин', 'CTO / COO', 'Telegram'],
    note: 'Принесите один процесс. Мы покажем, куда уходят часы.',
  },

  footer: {
    tagline: 'Agentic Operating System для enterprise.',
    links: [
      { label: 'Конфиденциальность', href: '/privacy' },
      { label: 'Условия', href: '/terms' },
      { label: 'Telegram', href: ENTERPRISE_TELEGRAM, external: true },
      { label: 'Почта', href: 'mailto:monoai_support@proton.me' },
    ],
    rights: 'Agentic Operating System · Enterprise',
  },
};

export const ENTERPRISE_COPY: Record<EnterpriseLang, EnterpriseCopy> = {
  ru: RU,
  en: EN,
};

export function enterpriseCopy(lang: EnterpriseLang): EnterpriseCopy {
  return ENTERPRISE_COPY[lang];
}
