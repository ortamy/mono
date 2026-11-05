import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for the flagship /agent-os and /en/agent-os landing pages.
 *
 * The page is English-first; the Russian route is the same structure with a
 * translated dictionary, so both locales cannot drift. Every visible string
 * lives here, including the campaign CTAs: «Deploy your Agent OS →» and
 * «Book an Enterprise Demo →» are part of the approved offer and exceed the
 * two-word button rule, so they are rendered from variables rather than
 * literals in JSX (same convention as /ai-agents/clinics-hotels, /about and /enterprise).
 */

export type AgentOsLang = 'ru' | 'en';

export type AgentOsIcon =
  | 'cpu'
  | 'network'
  | 'shield'
  | 'database'
  | 'terminal'
  | 'archive'
  | 'layers'
  | 'git-branch'
  | 'sparkles'
  | 'search'
  | 'wrench'
  | 'activity';

export interface AgentOsCta {
  label: string;
  href: string;
}

export interface AgentOsSpec {
  label: string;
  value: string;
}

/** One paid phase of an Agent OS engagement ("How we work."). */
export interface AgentOsEngagement {
  icon: AgentOsIcon;
  phase: string;
  title: string;
  pricePrefix?: string;
  price: string;
  priceSuffix?: string;
  text: string;
}

export interface AgentOsCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    titleLead: string;
    titleRest: string;
    subtext: string;
    primary: AgentOsCta;
    secondary: string;
    note: string;
    visualSr: string;
    dashboard: {
      product: string;
      plane: string;
      live: string;
      time: string;
      tabs: readonly string[];
      /** Commercial outcome pill in the terminal header; English in both locales. */
      savingsBadge: string;
      version: string;
      kernel: {
        label: string;
        name: string;
        status: string;
        load: string;
        tasks: string;
        bars: ReadonlyArray<{ label: string; value: number }>;
      };
      agents: ReadonlyArray<{
        name: string;
        role: string;
        status: string;
        metric: string;
      }>;
      approval: {
        label: string;
        title: string;
        detail: string;
        approve: string;
        hold: string;
        note: string;
      };
      terminal: {
        prompt: string;
        lines: ReadonlyArray<{ tone: 'muted' | 'violet' | 'cyan'; text: string }>;
      };
      metrics: ReadonlyArray<{ label: string; value: string }>;
      caption: string;
    };
  };
  metaphor: {
    label: string;
    title: string;
    text: string;
    cards: ReadonlyArray<{
      icon: AgentOsIcon;
      tag: string;
      title: string;
      text: string;
      detail: string;
    }>;
  };
  architecture: {
    label: string;
    title: string;
    lead: string;
    layers: ReadonlyArray<{
      step: string;
      label: string;
      title: string;
      text: string;
    }>;
    flowLabel: string;
    flow: readonly string[];
    /** Guardrails rendered as bullets under the flow in the execution contract. */
    contract: readonly string[];
    specsLabel: string;
    specs: readonly AgentOsSpec[];
    note: string;
  };
  problem: {
    label: string;
    title: string;
    text: string;
    before: {
      label: string;
      title: string;
      note: string;
      rows: ReadonlyArray<{ title: string; meta: string }>;
    };
    after: {
      label: string;
      title: string;
      note: string;
      footerLabel: string;
      footerValue: string;
      rows: ReadonlyArray<{ title: string; meta: string }>;
    };
  };
  engagements: {
    label: string;
    title: string;
    lead: string;
    cards: ReadonlyArray<AgentOsEngagement>;
  };
  founderDemo: {
    founder: {
      label: string;
      /**
       * Founder quote, verbatim. The UI renders it as display type without
       * quotation marks — the signature under it is enough attribution.
       */
      quote: string;
      photoAlt: string;
    };
    demo: {
      label: string;
      title: string;
      text: string;
      cta: AgentOsCta;
    };
  };
  stack: {
    label: string;
    headline: string;
    items: ReadonlyArray<{ name: string; role: string }>;
    guarantees: ReadonlyArray<{ icon: AgentOsIcon; title: string; text: string }>;
  };
  final: {
    label: string;
    title: string;
    text: string;
    cta: AgentOsCta;
    note: string;
  };
}

const EN: AgentOsCopy = {
  meta: {
    title: 'Agent OS — the operating system for AI agents',
    description:
      'mono. Agent OS is a centralized operating layer where specialized AI agents plan, execute and wait for your approval. Deterministic, auditable, enterprise-ready.',
  },

  hero: {
    badge: 'mono. Agent OS',
    titleLead: 'Replace 10 SaaS tools',
    titleRest: 'with one AI system.',
    subtext:
      'Agent OS automates sales, support and routine work. Your people stop being operators and start managing outcomes.',
    primary: { label: 'Deploy your Agent OS →', href: TELEGRAM },
    secondary: 'View Architecture',
    note: 'For founders and CTOs running the company on agents.',
    visualSr:
      'Agent OS control plane: the Meta-Orchestrator kernel allocates work to Finance, Growth and Operations agents, then pauses a refund at a human approval gate. A terminal below shows the typed execution log.',
    dashboard: {
      product: 'mono. Agent OS',
      plane: 'control plane',
      live: 'live',
      time: '03:18:42 UTC',
      tabs: ['Kernel', 'Agents', 'Approvals'],
      savingsBadge: 'Savings: $1,500/mo',
      version: 'v4.2.1',
      kernel: {
        label: 'Kernel',
        name: 'Meta-Orchestrator',
        status: 'allocating',
        load: '72%',
        tasks: '14 processes',
        bars: [
          { label: 'Revenue', value: 82 },
          { label: 'Support', value: 64 },
          { label: 'Ops', value: 47 },
        ],
      },
      agents: [
        { name: 'Finance', role: 'CFO agent', status: 'executing', metric: '3 tasks' },
        { name: 'Growth', role: 'CMO agent', status: 'running', metric: '5 tasks' },
        { name: 'Ops', role: 'COO agent', status: 'queued', metric: '2 tasks' },
      ],
      approval: {
        label: 'Interrupt / HITL',
        title: 'Approve refund',
        detail: 'Finance agent · $4,200',
        approve: 'Approve',
        hold: 'Hold',
        note: 'Irreversible action paused',
      },
      terminal: {
        prompt: 'agent-os',
        lines: [
          { tone: 'muted', text: 'kernel.plan() → 14 tasks allocated' },
          { tone: 'cyan', text: 'policy.check() → deterministic' },
          { tone: 'violet', text: 'interrupt.hitl → human approval' },
          { tone: 'muted', text: 'audit.append() → event #4821' },
        ],
      },
      metrics: [
        { label: 'Agents', value: '15+' },
        { label: 'Approvals', value: '1-click' },
        { label: 'Audit', value: 'full' },
      ],
      caption: 'Live control plane. Every step is typed, logged and reversible until approval.',
    },
  },

  metaphor: {
    label: 'The OS model',
    title: 'Not an app. A foundational layer.',
    text: 'In a normal OS, the kernel manages processes. In mono. Agent OS, the Meta-Orchestrator manages AI agents. You don’t write prompts. You manage resources, rules, and approvals.',
    cards: [
      {
        icon: 'cpu',
        tag: '01 / scheduler',
        title: 'Kernel',
        text: 'Meta-Orchestrator allocates tasks and forecasts impact.',
        detail: 'Typed planning · resource quotas',
      },
      {
        icon: 'network',
        tag: '02 / mesh',
        title: 'Processes',
        text: '15+ specialized C-Suite and operational agents working in parallel.',
        detail: 'Scoped tools · parallel execution',
      },
      {
        icon: 'shield',
        tag: '03 / interrupt',
        title: 'Interrupts (HITL)',
        text: 'Any irreversible action pauses the system for your 1-click approval.',
        detail: 'Policy gates · approve or hold',
      },
      {
        icon: 'database',
        tag: '04 / memory',
        title: 'Memory',
        text: 'Self-improvement loops that permanently learn from user feedback.',
        detail: 'Feedback · persistent context',
      },
    ],
  },

  architecture: {
    label: 'Architecture',
    title: 'A kernel, an agent mesh, a human gate.',
    lead: 'Every task runs through the same loop: plan, execute, pause at the policy gate, then log the outcome. No agent bypasses the kernel.',
    layers: [
      {
        step: '01',
        label: 'Kernel',
        title: 'Meta-Orchestrator',
        text: 'Reads the goal, allocates work to the right agent and forecasts impact before a single tool call is made.',
      },
      {
        step: '02',
        label: 'Agent mesh',
        title: 'Specialized processes',
        text: 'C-Suite and operational agents run in parallel with scoped tools, shared memory and hard resource limits.',
      },
      {
        step: '03',
        label: 'Interrupt',
        title: 'Human approval',
        text: 'Irreversible actions stop the system. You approve once; the decision is recorded with the full context.',
      },
    ],
    flowLabel: 'execution contract',
    flow: ['intent', 'kernel.plan()', 'agent.execute()', 'policy.check()', 'human.approve()', 'audit.append()'],
    contract: [
      'Action Layer: Agents propose database writes, API calls, and outbound messages, which remain in a pending queue until a human signs off.',
    ],
    specsLabel: 'system specs',
    specs: [
      { label: 'Runtime', value: 'Deterministic' },
      { label: 'Audit', value: 'Append-only' },
      { label: 'Control', value: 'Human-in-the-loop' },
      { label: 'Isolation', value: 'Per-agent scopes' },
    ],
    note: 'The kernel never writes to a system of record without a typed tool call and an audit event.',
  },

  problem: {
    label: 'The SaaS graveyard',
    title: 'The SaaS era is over. The Agent OS era is here.',
    text: 'You pay $500+ a month for tools that don’t talk to each other. Agent OS replaces them.',
    before: {
      label: 'Before',
      title: '10 disconnected tools',
      note: 'Humans move data between tabs.',
      rows: [
        { title: 'CRM and pipeline', meta: 'manual handoff' },
        { title: 'Support inbox', meta: 'manual handoff' },
        { title: 'Project tracker', meta: 'manual handoff' },
        { title: 'BI dashboard', meta: 'manual handoff' },
        { title: 'Billing portal', meta: 'manual handoff' },
        { title: 'Ops runbooks', meta: 'manual handoff' },
      ],
    },
    after: {
      label: 'After',
      title: '1 centralized OS',
      note: 'Agents execute. You approve.',
      footerLabel: 'kernel',
      footerValue: '15+ agents',
      rows: [
        { title: 'Kernel routes every task', meta: 'deterministic' },
        { title: 'Agents execute in parallel', meta: 'deterministic' },
        { title: 'Policy gates pause irreversibles', meta: 'deterministic' },
        { title: 'Audit log records every action', meta: 'deterministic' },
      ],
    },
  },

  engagements: {
    label: 'Engagements',
    title: 'How we work.',
    lead: 'A fixed-price pilot, a scoped full implementation, then ongoing support.',
    cards: [
      {
        icon: 'search',
        phase: '01 / pilot',
        title: 'Start',
        pricePrefix: 'Pilot:',
        price: '$5,000',
        text: '1 month, 1 process. Includes audit and implementation.',
      },
      {
        icon: 'wrench',
        phase: '02 / implementation',
        title: 'Full system',
        pricePrefix: 'Implementation:',
        price: 'from $15,000',
        text: 'Scaling across all departments.',
      },
      {
        icon: 'activity',
        phase: '03 / support',
        title: 'Retainer',
        pricePrefix: 'Support:',
        price: '$3,000/mo',
        text: 'Monitoring, improvements and support.',
      },
    ],
  },

  founderDemo: {
    founder: {
      label: 'Founder',
      quote:
        'I built Agent OS to run my company without a bloated headcount. I don’t sell software. I deploy working infrastructure.',
      photoAlt: 'Artem Tokovinin, founder and AI engineer at mono.',
    },
    demo: {
      label: 'Live demo',
      title: 'Want to see the OS in action?',
      text: 'Book a 15-min live demo.',
      cta: { label: 'Book a Demo →', href: TELEGRAM },
    },
  },

  stack: {
    label: 'Infrastructure',
    headline: 'For your CTOs and developers.',
    items: [
      { name: 'Next.js', role: 'Control plane' },
      { name: 'Supabase', role: 'State and audit store' },
      { name: 'OpenRouter', role: 'Model routing' },
      { name: 'DeepSeek', role: 'Reasoning layer' },
    ],
    guarantees: [
      {
        icon: 'shield',
        title: 'Deterministic execution',
        text: 'Every step is a typed function call, not a free-form prompt.',
      },
      {
        icon: 'layers',
        title: 'Append-only audit',
        text: 'Inputs, tool calls and approvals are recorded for replay.',
      },
      {
        icon: 'git-branch',
        title: 'Human-in-the-loop',
        text: 'Irreversible actions stop at a policy gate until you approve.',
      },
    ],
  },

  final: {
    label: 'Enterprise deployment',
    title: "Ready to upgrade your company's OS?",
    text: 'We deploy the kernel, connect your systems of record and encode your policies. You get the control plane, the audit trail and a team that knows how to run it.',
    cta: { label: 'Book an Enterprise Demo →', href: TELEGRAM },
    note: '30-minute architecture review · Telegram · direct with the team',
  },
};

const RU: AgentOsCopy = {
  meta: {
    title: 'Agent OS — операционная система для ИИ-агентов',
    description:
      'mono. Agent OS — централизованная операционная система, где специализированные ИИ-агенты планируют, выполняют задачи и ждут вашего подтверждения. Детерминированно и аудируемо.',
  },

  hero: {
    badge: 'mono. Agent OS',
    titleLead: 'Замените 10 SaaS-инструментов',
    titleRest: 'одной ИИ-системой.',
    subtext:
      'Agent OS автоматизирует продажи, поддержку и рутину. Ваши сотрудники перестают быть операторами и начинают управлять результатами.',
    primary: { label: 'Развернуть Agent OS →', href: TELEGRAM },
    secondary: 'Смотреть архитектуру',
    note: 'Для основателей и CTO, которые управляют компанией через агентов.',
    visualSr:
      'Панель управления Agent OS: ядро-мета-оркестратор распределяет задачи между агентами финансов, роста и операций, затем останавливает возврат средств на подтверждении человеком. Ниже — журнал типизированных вызовов.',
    dashboard: {
      product: 'mono. Agent OS',
      plane: 'control plane',
      live: 'live',
      time: '03:18:42 UTC',
      tabs: ['Kernel', 'Agents', 'Approvals'],
      savingsBadge: 'Savings: $1,500/mo',
      version: 'v4.2.1',
      kernel: {
        label: 'Kernel',
        name: 'Meta-Orchestrator',
        status: 'allocating',
        load: '72%',
        tasks: '14 processes',
        bars: [
          { label: 'Revenue', value: 82 },
          { label: 'Support', value: 64 },
          { label: 'Ops', value: 47 },
        ],
      },
      agents: [
        { name: 'Finance', role: 'CFO agent', status: 'executing', metric: '3 tasks' },
        { name: 'Growth', role: 'CMO agent', status: 'running', metric: '5 tasks' },
        { name: 'Ops', role: 'COO agent', status: 'queued', metric: '2 tasks' },
      ],
      approval: {
        label: 'Interrupt / HITL',
        title: 'Approve refund',
        detail: 'Finance agent · $4,200',
        approve: 'Approve',
        hold: 'Hold',
        note: 'Irreversible action paused',
      },
      terminal: {
        prompt: 'agent-os',
        lines: [
          { tone: 'muted', text: 'kernel.plan() → 14 tasks allocated' },
          { tone: 'cyan', text: 'policy.check() → deterministic' },
          { tone: 'violet', text: 'interrupt.hitl → human approval' },
          { tone: 'muted', text: 'audit.append() → event #4821' },
        ],
      },
      metrics: [
        { label: 'Agents', value: '15+' },
        { label: 'Approvals', value: '1-click' },
        { label: 'Audit', value: 'full' },
      ],
      caption: 'Живая панель управления. Каждый шаг типизирован, записан в журнал и обратим до подтверждения.',
    },
  },

  metaphor: {
    label: 'Модель ОС',
    title: 'Не приложение. Фундаментальный слой.',
    text: 'В обычной ОС ядро управляет процессами. В mono. Agent OS мета-оркестратор управляет ИИ-агентами. Вы не пишете промпты. Вы управляете ресурсами, правилами и подтверждениями.',
    cards: [
      {
        icon: 'cpu',
        tag: '01 / планировщик',
        title: 'Ядро',
        text: 'Мета-оркестратор распределяет задачи и прогнозирует эффект.',
        detail: 'Типизированное планирование · квоты',
      },
      {
        icon: 'network',
        tag: '02 / меш',
        title: 'Процессы',
        text: '15+ специализированных C-level и операционных агентов работают параллельно.',
        detail: 'Ограниченные инструменты · параллельность',
      },
      {
        icon: 'shield',
        tag: '03 / прерывание',
        title: 'Прерывания (HITL)',
        text: 'Любое необратимое действие останавливает систему для подтверждения в один клик.',
        detail: 'Политики · подтвердить или отложить',
      },
      {
        icon: 'database',
        tag: '04 / память',
        title: 'Память',
        text: 'Циклы самообучения, которые навсегда запоминают обратную связь.',
        detail: 'Обратная связь · постоянный контекст',
      },
    ],
  },

  architecture: {
    label: 'Архитектура',
    title: 'Ядро, меш агентов, человеческое подтверждение.',
    lead: 'Каждая задача проходит один и тот же цикл: планирование, выполнение, остановка на политике и запись результата. Ни один агент не обходит ядро.',
    layers: [
      {
        step: '01',
        label: 'Ядро',
        title: 'Мета-оркестратор',
        text: 'Читает цель, распределяет работу нужному агенту и прогнозирует эффект до первого вызова инструмента.',
      },
      {
        step: '02',
        label: 'Меш агентов',
        title: 'Специализированные процессы',
        text: 'C-level и операционные агенты работают параллельно с ограниченными инструментами, общей памятью и жёсткими лимитами.',
      },
      {
        step: '03',
        label: 'Прерывание',
        title: 'Подтверждение человеком',
        text: 'Необратимые действия останавливают систему. Вы подтверждаете один раз; решение записывается вместе с полным контекстом.',
      },
    ],
    flowLabel: 'контракт исполнения',
    flow: ['intent', 'kernel.plan()', 'agent.execute()', 'policy.check()', 'human.approve()', 'audit.append()'],
    contract: [
      'Action Layer: агенты предлагают записи в базу, вызовы API и исходящие сообщения; они остаются в очереди на подтверждение, пока человек их не одобрит.',
    ],
    specsLabel: 'спецификация',
    specs: [
      { label: 'Среда', value: 'Детерминированная' },
      { label: 'Аудит', value: 'Только добавление' },
      { label: 'Контроль', value: 'Human-in-the-loop' },
      { label: 'Изоляция', value: 'Скоупы агентов' },
    ],
    note: 'Ядро не пишет в систему учёта без типизированного вызова инструмента и события аудита.',
  },

  problem: {
    label: 'Кладбище SaaS',
    title: 'Эпоха SaaS закончилась. Наступила эпоха Agent OS.',
    text: 'Вы платите $500+ в месяц за инструменты, которые не общаются друг с другом. Agent OS заменяет их.',
    before: {
      label: 'Было',
      title: '10 разрозненных инструментов',
      note: 'Люди переносят данные между вкладками.',
      rows: [
        { title: 'CRM и воронка', meta: 'ручной перенос' },
        { title: 'Почта поддержки', meta: 'ручной перенос' },
        { title: 'Трекер задач', meta: 'ручной перенос' },
        { title: 'BI-дашборд', meta: 'ручной перенос' },
        { title: 'Биллинг', meta: 'ручной перенос' },
        { title: 'Операционные регламенты', meta: 'ручной перенос' },
      ],
    },
    after: {
      label: 'Стало',
      title: '1 централизованная ОС',
      note: 'Агенты выполняют. Вы подтверждаете.',
      footerLabel: 'ядро',
      footerValue: '15+ агентов',
      rows: [
        { title: 'Ядро маршрутизирует каждую задачу', meta: 'детерминированно' },
        { title: 'Агенты работают параллельно', meta: 'детерминированно' },
        { title: 'Политики останавливают необратимое', meta: 'детерминированно' },
        { title: 'Аудит записывает каждое действие', meta: 'детерминированно' },
      ],
    },
  },

  engagements: {
    label: 'Форматы работы',
    title: 'Как мы работаем.',
    lead: 'Пилот за фиксированную цену, полное внедрение по объёму, затем поддержка.',
    cards: [
      {
        icon: 'search',
        phase: '01 / пилот',
        title: 'Старт',
        pricePrefix: 'Пилот:',
        price: '$5,000',
        text: '1 месяц, 1 процесс. Включает аудит и внедрение.',
      },
      {
        icon: 'wrench',
        phase: '02 / внедрение',
        title: 'Полная система',
        pricePrefix: 'Внедрение:',
        price: 'от $15,000',
        text: 'Масштабирование на все отделы.',
      },
      {
        icon: 'activity',
        phase: '03 / поддержка',
        title: 'Ретейнер',
        pricePrefix: 'Поддержка:',
        price: '$3,000/мес',
        text: 'Мониторинг, улучшения и поддержка.',
      },
    ],
  },

  founderDemo: {
    founder: {
      label: 'Основатель',
      quote:
        'Я построил Agent OS, чтобы управлять компанией без раздутого штата. Я не продаю софт. Я внедряю работающую инфраструктуру.',
      photoAlt: 'Артём Токовинин, основатель и AI-инженер mono.',
    },
    demo: {
      label: 'Живое демо',
      title: 'Хотите увидеть ОС в действии?',
      text: 'Запишитесь на живое демо на 15 минут.',
      cta: { label: 'Записаться на демо →', href: TELEGRAM },
    },
  },

  stack: {
    label: 'Инфраструктура',
    headline: 'Для ваших CTO и разработчиков.',
    items: [
      { name: 'Next.js', role: 'Панель управления' },
      { name: 'Supabase', role: 'Состояние и аудит' },
      { name: 'OpenRouter', role: 'Маршрутизация моделей' },
      { name: 'DeepSeek', role: 'Слой рассуждения' },
    ],
    guarantees: [
      {
        icon: 'shield',
        title: 'Детерминированное исполнение',
        text: 'Каждый шаг — типизированный вызов функции, а не свободный промпт.',
      },
      {
        icon: 'layers',
        title: 'Аудит только на добавление',
        text: 'Входы, вызовы инструментов и подтверждения записываются для воспроизведения.',
      },
      {
        icon: 'git-branch',
        title: 'Human-in-the-loop',
        text: 'Необратимые действия ждут на политике, пока вы не подтвердите.',
      },
    ],
  },

  final: {
    label: 'Enterprise-внедрение',
    title: 'Готовы обновить ОС вашей компании?',
    text: 'Мы разворачиваем ядро, подключаем системы учёта и кодируем ваши политики. Вы получаете панель управления, аудит и команду, которая умеет этим пользоваться.',
    cta: { label: 'Заказать демо →', href: TELEGRAM },
    note: '30 минут на архитектуру · Telegram · напрямую с командой',
  },
};

const COPY: Record<AgentOsLang, AgentOsCopy> = { en: EN, ru: RU };

export function agentOsCopy(lang: AgentOsLang): AgentOsCopy {
  return COPY[lang];
}
