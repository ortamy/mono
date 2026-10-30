/**
 * Copy for the /agentic landing page, per locale.
 *
 * RU is the canonical page at /agentic, EN lives at /en/agentic. The campaign
 * strings are verbatim and must not be edited for layout reasons — redesigns
 * touch styles only. Long CTA labels are data on purpose: the repo rule
 * `check:buttons` scans literal button text, while these labels are the
 * client-approved exception to the two-word rule.
 */

import { TELEGRAM } from '@/lib/header-nav';

export type AgenticLang = 'ru' | 'en';

export interface AgenticCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    title: string;
    subtext: string;
    cta: string;
    /** Risk-reversal micro-copy shown directly under the primary CTA. */
    ctaNote: string;
    ctaHref: string;
  };
  /**
   * Thin trust bar under the hero. Plain text on purpose: no vendor logos, so
   * the monochrome page stays calm and the row reads as one quiet sentence.
   */
  trustBar: {
    ariaLabel: string;
    label: string;
    items: readonly string[];
  };
  problem: {
    label: string;
    title: string;
    lead: string;
    items: readonly string[];
  };
  /**
   * "Failure vs. Success" diagram: two lanes through the same request pipeline.
   * The failure lane stops at its outcome box; the success lane continues to a
   * safe database write after the deterministic validation step.
   */
  architecture: {
    label: string;
    title: string;
    subtitle: string;
    failure: {
      title: string;
      steps: readonly string[];
      outcome: { title: string; note: string };
    };
    success: {
      title: string;
      steps: readonly string[];
      outcome: { title: string; note: string };
      safeWrite: string;
    };
  };
  /**
   * Human-in-the-loop section: a four-step safe-execution flow where only the
   * human approval node is tinted green, plus three enterprise guarantees.
   */
  hitl: {
    label: string;
    title: string;
    subtitle: string;
    processLabel: string;
    guaranteesLabel: string;
    /** Four steps in order; the third (index 2) is the human approval node. */
    steps: readonly string[];
    guarantees: ReadonlyArray<{ title: string; note: string }>;
  };
  solution: {
    label: string;
    title: string;
    lead: string;
    items: readonly string[];
  };
  useCases: {
    label: string;
    title: string;
    cases: ReadonlyArray<{
      icon: 'clinic' | 'hotel' | 'service';
      title: string;
      body: string;
      tags: readonly string[];
    }>;
  };
  market: {
    label: string;
    title: string;
    note: string;
    stats: ReadonlyArray<{ company: string; value: string; desc: string }>;
  };
  faq: {
    label: string;
    title: string;
    items: ReadonlyArray<{ q: string; a: string }>;
  };
  finalCta: {
    label: string;
    title: string;
    subtext: string;
    cta: string;
    ctaHref: string;
  };
  dashboard: {
    runtime: string;
    runtimeSub: string;
    active: string;
    bookings: string;
    thisWeek: string;
    avgResponse: string;
    p95: string;
    agentStatus: string;
    agentStatusValue: string;
    database: string;
    databaseValue: string;
    automationVolume: string;
    weekdays: readonly string[];
    workflowCoverage: string;
    trace: string;
    reference: string;
  };
}

const EN: AgenticCopy = {
  meta: {
    title: 'Autonomous AI Agents for Business',
    description:
      '95% of AI pilots fail. We build autonomous AI employees that integrate with your CRM and actually impact your bottom line.',
  },
  hero: {
    badge: 'The Agentic AI Era is Here',
    title: '95% of AI Pilots Fail. We Build the 5% That Print Money.',
    subtext:
      "Stop wasting budget on 'assistants' that just suggest answers. We engineer autonomous AI agents that execute workflows end-to-end, deeply integrated into your CRM, databases, and calendars.",
    cta: 'Find business leaks →',
    ctaNote: 'Free. No obligations. 15 mins.',
    ctaHref: TELEGRAM,
  },
  trustBar: {
    ariaLabel: 'Integrations',
    label: 'Integrates with:',
    items: ['Bitrix24', 'amoCRM', 'Telegram', 'Supabase'],
  },
  problem: {
    label: 'Problem',
    title: 'Why Most AI Projects Are a Waste of Money',
    lead: 'Recent data shows that 94% of companies see no material impact on profit from AI. Why?',
    items: [
      "They build 'Assistants': A chatbot that answers questions doesn't make money. It just adds another step for your staff.",
      "Zero Integration: AI tools disconnected from your live data (CRM, ERP) are useless. They can't actually do anything.",
      'No Business Goal: Spending on trendy marketing bots instead of automating high-impact operations like booking and support.',
    ],
  },
  architecture: {
    label: 'Architecture',
    title: 'The Architecture of Failure vs Success',
    subtitle: 'Why giving LLMs direct database access breaks your business.',
    failure: {
      title: 'The 95% (Fails)',
      steps: ['User Request', 'LLM tries to write directly to DB'],
      outcome: {
        title: 'Hallucinations & Double Bookings',
        note: 'Data corruption, lost revenue.',
      },
    },
    success: {
      title: 'The 5% (Wins)',
      steps: ['User Request', 'LLM extracts intent to JSON'],
      outcome: {
        title: 'Deterministic Code validates rules',
        note: 'Unique DB indexes prevent double-booking.',
      },
      safeWrite: 'Safe DB Write',
    },
  },
  hitl: {
    label: 'Safety',
    title: 'Safe Agentic Workflows.',
    subtitle:
      "We don't build black boxes. We build AI advisors that prepare the work, but leave the final decision to a human.",
    processLabel: 'The Process',
    guaranteesLabel: 'The Guarantees',
    steps: ['Agent Analyzes', 'Agent Prepares Action', 'Human Reviews & Approves', 'Safe Execution'],
    guarantees: [
      {
        title: 'Zero Hallucinations in Critical Actions.',
        note: 'LLM suggests, deterministic code executes.',
      },
      {
        title: '1-Click Approval in Telegram.',
        note: 'No new complex software to learn.',
      },
      {
        title: 'Full Audit Trail.',
        note: 'Every AI action is logged.',
      },
    ],
  },
  solution: {
    label: 'Solution',
    title: 'Meet Your New AI Employee',
    lead: "We don't sell software. We deploy autonomous agents that replace the actual work of an admin.",
    items: [
      "End-to-End Execution: Our agents don't just chat. They check live availability, lock database slots to prevent double-booking, generate calendar files, and send confirmation passes.",
      'Deep Integration: We connect AI directly to your Supabase, CRM, and Telegram.',
      "Measurable ROI: We measure success in saved hours, reduced operational costs, and captured leads — not in 'generated text.'",
    ],
  },
  useCases: {
    label: 'Use Cases',
    title: 'Built for High-Ticket Businesses',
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
  },
  market: {
    label: 'Market Signal',
    title: 'The Market is Shifting',
    note: "Don't get left behind. Join the 5% deploying Agentic AI.",
    stats: [
      { company: 'Banco Santander', value: '€194M', desc: 'in net value.' },
      { company: 'Equifax', value: '$150M', desc: 'in savings.' },
      { company: 'McKinsey', value: '1.5M', desc: 'hours saved.' },
    ],
  },
  faq: {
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
  },
  finalCta: {
    label: 'Next Step',
    title: 'Stop building helpers. Start building workers.',
    subtext: 'Let’s analyze your business processes and find where an AI agent can save you money.',
    cta: 'Discuss your project on Telegram →',
    ctaHref: TELEGRAM,
  },
  dashboard: {
    runtime: 'Agent runtime',
    runtimeSub: 'booking-agent · production',
    active: 'Active',
    bookings: 'Bookings',
    thisWeek: 'this week',
    avgResponse: 'Avg. response',
    p95: 'p95',
    agentStatus: 'Agent status',
    agentStatusValue: 'Active',
    database: 'Database',
    databaseValue: 'Connected',
    automationVolume: 'Automation volume',
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    workflowCoverage: 'Workflow coverage',
    trace: 'booking.created',
    reference: '#A-1183',
  },
};

const RU: AgenticCopy = {
  meta: {
    title: 'Автономные ИИ-агенты для бизнеса',
    description:
      '95% ИИ-пилотов проваливаются. Мы создаем автономных ИИ-сотрудников, которые интегрируются с вашей CRM и влияют на прибыль.',
  },
  hero: {
    badge: 'Эра Agentic AI наступила',
    title: '95% ИИ-пилотов проваливаются. Мы создаем те 5%, которые приносят деньги.',
    subtext:
      'Хватит тратить бюджет на «помощников», которые просто предлагают ответы. Мы проектируем автономных ИИ-агентов, которые выполняют рабочие процессы от начала до конца, глубоко интегрируясь в вашу CRM, базы данных и календари.',
    cta: 'Найти утечки в бизнесе →',
    ctaNote: 'Бесплатно. Без обязательств. 15 минут.',
    ctaHref: TELEGRAM,
  },
  trustBar: {
    ariaLabel: 'Интеграции',
    label: 'Интегрируется с:',
    items: ['Bitrix24', 'amoCRM', 'Telegram', 'Supabase'],
  },
  problem: {
    label: 'Проблема',
    title: 'Почему большинство ИИ-проектов — пустая трата денег',
    lead: 'Недавние данные показывают, что 94% компаний не видят материального влияния на прибыль от ИИ. Почему?',
    items: [
      'Создают «Помощников»: Чат-бот, который просто отвечает на вопросы, не приносит денег. Он лишь добавляет лишний шаг в работу вашего персонала.',
      'Ноль интеграции: ИИ-инструменты, оторванные от ваших живых данных (CRM, ERP), бесполезны. Они физически не могут ничего сделать.',
      'Нет бизнес-цели: Траты на модные маркетинговые боты вместо автоматизации высокоэффективных операций, таких как бронирование и поддержка.',
    ],
  },
  architecture: {
    label: 'Архитектура',
    title: 'Архитектура провала против Архитектуры успеха',
    subtitle: 'Почему прямой доступ LLM к базе данных ломает ваш бизнес.',
    failure: {
      title: '95% (Провал)',
      steps: ['Запрос пользователя', 'LLM пытается писать в БД напрямую'],
      outcome: {
        title: 'Галлюцинации и двойные брони',
        note: 'Порча данных, потеря выручки.',
      },
    },
    success: {
      title: '5% (Успех)',
      steps: ['Запрос пользователя', 'LLM извлекает намерение в JSON'],
      outcome: {
        title: 'Детерминированный код проверяет правила',
        note: 'Уникальные индексы БД предотвращают дубли.',
      },
      safeWrite: 'Безопасная запись в БД',
    },
  },
  hitl: {
    label: 'Безопасность',
    title: 'Безопасные Agentic Workflows.',
    subtitle:
      'Мы не строим «черные ящики». Мы создаем ИИ-советников, которые готовят работу, но оставляют финальное решение за человеком.',
    processLabel: 'Процесс',
    guaranteesLabel: 'Гарантии',
    steps: [
      'Агент анализирует',
      'Агент готовит действие',
      'Человек проверяет и одобряет',
      'Безопасное выполнение',
    ],
    guarantees: [
      {
        title: '0 галлюцинаций в критических действиях.',
        note: 'LLM предлагает, детерминированный код выполняет.',
      },
      {
        title: 'Одобрение в 1 клик в Telegram.',
        note: 'Не нужно осваивать новый сложный софт.',
      },
      {
        title: 'Полный аудит действий.',
        note: 'Каждое действие ИИ фиксируется в логах.',
      },
    ],
  },
  solution: {
    label: 'Решение',
    title: 'Познакомьтесь с вашим новым ИИ-сотрудником',
    lead: 'Мы не продаем софт. Мы внедряем автономных агентов, которые заменяют реальную работу администратора.',
    items: [
      'Сквозное выполнение: Наши агенты не просто болтают. Они проверяют доступность в реальном времени, блокируют слоты в базе данных для предотвращения двойных броней, генерируют файлы календаря и отправляют пропуска с QR-кодами.',
      'Глубокая интеграция: Мы подключаем ИИ напрямую к вашей Supabase, CRM и Telegram.',
      'Измеримая окупаемость (ROI): Мы измеряем успех в сэкономленных часах, сниженных операционных расходах и пойманных лидах, а не в «сгенерированном тексте».',
    ],
  },
  useCases: {
    label: 'Сценарии',
    title: 'Создано для бизнеса с высоким чеком',
    cases: [
      {
        icon: 'clinic',
        title: 'Стоматологии и клиники',
        body: 'ИИ-агент бронирует пациентов 24/7. Никаких пропущенных звонков ночью. Генерирует премиальные пропуска с QR-кодами.',
        tags: ['Запись 24/7', 'QR-пропуск', 'CRM'],
      },
      {
        icon: 'hotel',
        title: 'Бутик-отели',
        body: 'Мгновенная мультиязычная поддержка (RU/KA/EN) для экспатов и туристов. Синхронизация с ICS-календарями для бесшовного бронирования.',
        tags: ['RU/KA/EN', 'ICS-синк', 'Мультиязычность'],
      },
      {
        icon: 'service',
        title: 'Автосервисы и салоны',
        body: 'Автоматическое расписание, мгновенные запросы на расчет стоимости и синхронизация с CRM.',
        tags: ['Расписание', 'Запросы', 'CRM'],
      },
    ],
  },
  market: {
    label: 'Рынок',
    title: 'Рынок меняется',
    note: 'Не оставайтесь позади. Присоединяйтесь к 5%, внедряющим Agentic AI.',
    stats: [
      { company: 'Banco Santander', value: '€194 млн', desc: 'чистой стоимости.' },
      { company: 'Equifax', value: '$150 млн', desc: 'экономии.' },
      { company: 'McKinsey', value: '1.5 млн', desc: 'часов сэкономлено.' },
    ],
  },
  faq: {
    label: 'FAQ',
    title: 'Часто задаваемые вопросы',
    items: [
      {
        q: 'Сколько времени занимает внедрение?',
        a: 'От 5 до 14 дней. Мы интегрируемся с вашими текущими инструментами, вам не нужно переделывать сайт.',
      },
      {
        q: 'Что, если ИИ допустит ошибку?',
        a: 'Для критических действий (например, бронирования) мы используем детерминированную логику, а для общения — ограничители (guardrails). Он не может дважды забронировать слот или выдумать фейковую запись.',
      },
      {
        q: 'Мне нужна своя LLM?',
        a: 'Нет. Мы развертываем и управляем инфраструктурой, используя ведущих провайдеров (OpenAI, DeepSeek) в рамках нашей архитектуры.',
      },
    ],
  },
  finalCta: {
    label: 'Следующий шаг',
    title: 'Хватит создавать помощников. Начните создавать работников.',
    subtext:
      'Давайте проанализируем ваши бизнес-процессы и найдем, где ИИ-агент может сэкономить вам деньги.',
    cta: 'Обсудить ваш проект в Telegram →',
    ctaHref: TELEGRAM,
  },
  dashboard: {
    runtime: 'Рантайм агента',
    runtimeSub: 'booking-agent · прод',
    active: 'Активен',
    bookings: 'Бронирования',
    thisWeek: 'за неделю',
    avgResponse: 'Средний ответ',
    p95: 'p95',
    agentStatus: 'Статус агента',
    agentStatusValue: 'Активен',
    database: 'База данных',
    databaseValue: 'Подключена',
    automationVolume: 'Объём автоматизации',
    weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
    workflowCoverage: 'Покрытие процессов',
    trace: 'бронь создана',
    reference: '#A-1183',
  },
};

const COPY: Record<AgenticLang, AgenticCopy> = { ru: RU, en: EN };

export function agenticCopy(lang: AgenticLang): AgenticCopy {
  return COPY[lang];
}
