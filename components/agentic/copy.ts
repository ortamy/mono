/**
 * Copy for the /ai-agents/clinics-hotels landing page, per locale.
 *
 * RU is the canonical page at /ai-agents/clinics-hotels, EN lives at /en/ai-agents/clinics-hotels. The campaign
 * strings are verbatim and must not be edited for layout reasons — redesigns
 * touch styles only. Long CTA labels are data on purpose: the repo rule
 * `check:buttons` scans literal button text, while these labels are the
 * campaign-level exception described in docs/ui/RULES.md §1.
 */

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
    /** The CTO's five-second answer: who does what in a critical write. */
    proofLine: string;
    cta: string;
    ctaSecondary: string;
    /** Risk-reversal micro-copy shown directly under the primary CTA. */
    ctaNote: string;
    ctaHref: string;
    demoHref: string;
  };
  /**
   * Honest hero proof: a four-step booking flow instead of a fake production
   * dashboard. This is a demo storyboard, not client data.
   */
  storyboard: {
    ariaLabel: string;
    title: string;
    note: string;
    steps: ReadonlyArray<{ label: string; detail: string }>;
    demoLink: string;
    demoHref: string;
  };
  trustBar: {
    ariaLabel: string;
    label: string;
    items: readonly string[];
  };
  problem: {
    label: string;
    title: string;
    lead: string;
    footnote: string;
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
   * "The Architecture of Control": a five-step deterministic pipeline. The
   * model only translates the request; code validates, a human approves, and
   * only then does the write happen. `icon` selects the lucide glyph, `badge`
   * carries the risk/approval label for that layer.
   */
  deterministic: {
    label: string;
    title: string;
    subtitle: string;
    steps: ReadonlyArray<{
      icon: 'message' | 'brain' | 'shield' | 'user' | 'database';
      title: string;
      badge?: string;
      text: string;
    }>;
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
    disclaimer: string;
    stats: ReadonlyArray<{ company: string; value: string; desc: string }>;
  };
  /** Compact conversion bands after Problem, Architecture and Use Cases. */
  ctaBands: {
    cta: string;
    problem: { title: string; body: string };
    architecture: { title: string; body: string };
    useCases: { title: string; body: string };
  };
  roi: {
    label: string;
    title: string;
    lead: string;
    missedLabel: string;
    missedHint: string;
    valueLabel: string;
    valueHint: string;
    closeLabel: string;
    closeHint: string;
    captureNote: string;
    riskLabel: string;
    recoveredLabel: string;
    paybackLabel: string;
    perMonth: string;
    months: string;
    lessThanMonth: string;
    cta: string;
    note: string;
  };
  audit: {
    label: string;
    title: string;
    lead: string;
    bulletsLabel: string;
    bullets: readonly string[];
    pilotNote: string;
    telegramNote: string;
    telegramCta: string;
    form: {
      title: string;
      lead: string;
      nameLabel: string;
      namePlaceholder: string;
      contactLabel: string;
      contactPlaceholder: string;
      leakLabel: string;
      leakPlaceholder: string;
      consentLabel: string;
      privacyLabel: string;
      privacyHref: string;
      submit: string;
      sending: string;
      successTitle: string;
      successBody: string;
      error: string;
      fallback: string;
      nameError: string;
      contactError: string;
      consentError: string;
    };
  };
  sticky: {
    label: string;
    note: string;
  };
  faq: {
    label: string;
    title: string;
    items: ReadonlyArray<{ q: string; a: string }>;
  };
}

const EN: AgenticCopy = {
  meta: {
    title: 'AI Agents for Clinics & Hotels',
    description:
      'Capture after-hours bookings with an autonomous AI agent. Deterministic database writes, human approval in one click, and a free 15-minute AI audit.',
  },
  hero: {
    badge: 'Agentic AI · deterministic execution',
    title: 'Stop losing after-hours bookings. Keep your database untouched.',
    subtext:
      'An autonomous AI agent for clinics, hotels, and service businesses: it captures after-hours inquiries, checks live availability, and drives them to a confirmed booking. The model only understands the request — deterministic code performs the write.',
    proofLine: 'LLM proposes → Code executes → You approve in 1 click.',
    cta: 'Free AI Audit',
    ctaSecondary: 'See demo',
    ctaNote: '15 minutes: 3 leaks, a loss estimate, and a pilot plan.',
    ctaHref: '#audit',
    demoHref: '/demo/dental-house/',
  },
  storyboard: {
    ariaLabel: 'Demo: an AI agent books a patient end to end',
    title: 'A booking, end to end',
    note: 'Demo flow · illustrative data, not production metrics',
    steps: [
      { label: '23:40 · Patient message', detail: '“Any openings tomorrow after 6?”' },
      { label: 'Agent checks live DB', detail: 'Availability and rules — read-only' },
      { label: 'Telegram approval', detail: 'Your admin taps Approve' },
      { label: 'Confirmed + QR pass', detail: 'Safe write by deterministic code' },
    ],
    demoLink: 'Open live demo',
    demoHref: '/demo/dental-house/',
  },
  trustBar: {
    ariaLabel: 'Integrations',
    label: 'Works with:',
    items: ['Bitrix24', 'amoCRM', 'Telegram', 'Supabase'],
  },
  problem: {
    label: 'Problem',
    title: 'Why Most AI Projects Are a Waste of Money',
    lead: 'Industry research suggests 95% of AI pilots show no measurable impact on profit. Why?',
    footnote:
      '* 95% is a widely cited estimate of GenAI pilots without measurable P&L impact (MIT NANDA, 2025). The 5% are teams that take a workflow to a measurable result.',
    items: [
      "They build 'Assistants': A chatbot that answers questions doesn't make money. It just adds another step for your staff.",
      'Zero Integration: AI tools disconnected from your live data (CRM, ERP) are useless. They can’t actually do anything.',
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
  deterministic: {
    label: 'Deterministic layer',
    title: 'The Architecture of Control.',
    subtitle: 'How the system protects your database.',
    steps: [
      {
        icon: 'message',
        title: 'Client Request',
        text: 'I want a cleaning tomorrow at 2 PM.',
      },
      {
        icon: 'brain',
        title: 'LLM (Translator)',
        badge: 'Probabilistic',
        text: 'Extracts intent to JSON. NO database access.',
      },
      {
        icon: 'shield',
        title: 'Pure Code (Guardrails)',
        badge: '100% Predictable',
        text: 'Validates rules. Locks DB slots. 0% Hallucinations.',
      },
      {
        icon: 'user',
        title: 'Human-in-the-Loop',
        badge: 'Approval',
        text: "Admin clicks 'Approve' in Telegram.",
      },
      {
        icon: 'database',
        title: 'Safe Execution',
        text: 'Data is securely written to the system.',
      },
    ],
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
    lead:
      'We don’t sell software. We deploy autonomous agents that remove routine from your admin and keep the hard calls with a human.',
    items: [
      "End-to-End Execution: Our agents don't just chat. They check live availability, lock database slots to prevent double-booking, generate calendar files, and send confirmation passes.",
      'Deep Integration: We connect the agent to your CRM, calendars, Telegram, and database — not a new system your team has to learn.',
      'Measurable ROI: We measure success in captured leads, reduced routine costs, and pilot payback — not in “generated text.”',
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
    disclaimer: 'Market examples, not client results. We’re onboarding our first pilot clients.',
    stats: [
      { company: 'Banco Santander', value: '€194M', desc: 'in net value.' },
      { company: 'Equifax', value: '$150M', desc: 'in savings.' },
      { company: 'McKinsey', value: '1.5M', desc: 'hours saved.' },
    ],
  },
  ctaBands: {
    cta: 'Free AI Audit',
    problem: {
      title: 'What is a missed booking worth to you?',
      body: 'A 15-minute audit maps the leaks and estimates the monthly loss.',
    },
    architecture: {
      title: 'Want a second pair of eyes on your data flow?',
      body: 'We review the risky writes, access scopes, and approval points.',
    },
    useCases: {
      title: 'See this on your own workflow.',
      body: 'Bring one process; we will show where an agent can take over.',
    },
  },
  roi: {
    label: 'ROI',
    title: 'How much are missed inquiries costing you?',
    lead: 'A 20-second estimate. The capture rate is an assumption you control — not a promise.',
    missedLabel: 'Missed inquiries per week',
    missedHint: 'Calls, messages, and form fills outside working hours.',
    valueLabel: 'Average booking value, $',
    valueHint: 'One patient visit, room night, or service order.',
    closeLabel: 'Close rate, %',
    closeHint: 'How often an inquiry becomes a booking.',
    captureNote: 'Recovered revenue assumes a 60% capture rate. Payback uses a $400/mo pilot cost.',
    riskLabel: 'Revenue at risk / month',
    recoveredLabel: 'Recovered at 60% capture',
    paybackLabel: 'Payback at $400/mo',
    perMonth: '/mo',
    months: 'months',
    lessThanMonth: '<1 month',
    cta: 'Get this calculation →',
    note: 'Estimate only: the capture rate is your assumption, not a guarantee. We lock the exact pilot metric after the audit.',
  },
  audit: {
    label: 'Next Step',
    title: 'Stop building helpers. Start building workers.',
    lead:
      'Let’s find where an AI agent can save you money. In 15 minutes you get three leaks, a monthly loss estimate, and a pilot plan.',
    bulletsLabel: 'In 15 minutes:',
    bullets: [
      'Three places where after-hours demand leaks',
      'A monthly loss estimate for your bookings',
      'A 14-day pilot plan with one success metric',
    ],
    pilotNote:
      'We’re onboarding our first pilot clients. You’ll see the live demo and agree on the success metric before committing.',
    telegramNote: 'Prefer a direct message?',
    telegramCta: 'Telegram',
    form: {
      title: 'Get a free AI audit',
      lead: 'No deck. We look at one process and tell you what we would automate first.',
      nameLabel: 'Name',
      namePlaceholder: 'How should we address you?',
      contactLabel: 'Email or Telegram',
      contactPlaceholder: 'you@company.com or @username',
      leakLabel: 'Biggest leak (optional)',
      leakPlaceholder: 'Missed calls after 18:00, slow reply time, double bookings…',
      consentLabel: 'I agree to the processing of my personal data.',
      privacyLabel: 'Privacy policy',
      privacyHref: '/en/privacy',
      submit: 'Request audit',
      sending: 'Sending…',
      successTitle: 'Request received.',
      successBody:
        'We’ll reply within one business day with a short plan. If you want to move faster, message us on Telegram.',
      error: 'The request did not send. Try again or message us on Telegram.',
      fallback: 'Message on Telegram',
      nameError: 'Please enter your name.',
      contactError: 'Please enter an email or Telegram handle.',
      consentError: 'Please agree to the processing of personal data.',
    },
  },
  sticky: {
    label: 'Free AI Audit',
    note: '15 min',
  },
  faq: {
    label: 'FAQ',
    title: 'Frequently Asked Questions',
    items: [
      {
        q: 'How long does it take to implement?',
        a: 'From 5 to 14 days. We integrate with your existing tools; you don’t need to rebuild your website.',
      },
      {
        q: 'What if the AI makes a mistake?',
        a: 'Critical actions use deterministic logic and guardrails. The agent can’t double-book or invent a fake appointment, and every action is logged.',
      },
      {
        q: 'Will this replace my admin?',
        a: 'No. It removes the routine: night messages, repeat questions, rescheduling. Anything unusual or irreversible still goes to a human for one-click approval.',
      },
      {
        q: 'How much does it cost?',
        a: 'Pilot pricing depends on the integrations and volume. Our ROI calculator uses $400/mo as a payback baseline; the exact quote is fixed after the audit.',
      },
      {
        q: 'Do you have paying clients yet?',
        a: 'Not yet. We’re onboarding our first pilot clients, so we show a live demo, agree on a measurable success metric, and let you cancel if it doesn’t work.',
      },
      {
        q: 'What about data security?',
        a: 'Access is scoped to the scenario: reads and writes are separate, critical writes go through verified operations, and every action is logged. Your data is not used to train public models.',
      },
      {
        q: 'Do I need my own LLM?',
        a: 'No. We deploy and manage the infrastructure using top-tier providers under our architecture.',
      },
    ],
  },
};

const RU: AgenticCopy = {
  meta: {
    title: 'AI-агенты для клиник и отелей',
    description:
      'Ловите ночные заявки автономным AI-агентом. Детерминированная запись в базу, подтверждение человеком в один клик и бесплатный 15-минутный AI-аудит.',
  },
  hero: {
    badge: 'Agentic AI · детерминированное исполнение',
    title: 'Перестаньте терять ночные заявки. База останется нетронутой.',
    subtext:
      'Автономный AI-агент для клиник, отелей и сервисных бизнесов: ловит ночные заявки, проверяет доступность и доводит до подтверждённой брони. Модель только понимает запрос — запись выполняет детерминированный код.',
    proofLine: 'LLM предлагает → Код выполняет → Вы подтверждаете в 1 клик.',
    cta: 'Бесплатный аудит',
    ctaSecondary: 'Смотреть демо',
    ctaNote: '15 минут: 3 утечки, оценка потерь и план пилота.',
    ctaHref: '#audit',
    demoHref: '/demo/dental-house/',
  },
  storyboard: {
    ariaLabel: 'Демо: как AI-агент доводит запись до подтверждения',
    title: 'Запись от начала до конца',
    note: 'Демо-сценарий · иллюстративные данные, не продовые метрики',
    steps: [
      { label: '23:40 · Сообщение пациента', detail: '«Есть окно завтра после 18:00?»' },
      { label: 'Агент проверяет базу', detail: 'Доступность и правила — только чтение' },
      { label: 'Одобрение в Telegram', detail: 'Администратор нажимает «Одобрить»' },
      { label: 'Подтверждение + QR-пропуск', detail: 'Безопасная запись детерминированным кодом' },
    ],
    demoLink: 'Открыть демо',
    demoHref: '/demo/dental-house/',
  },
  trustBar: {
    ariaLabel: 'Интеграции',
    label: 'Интегрируется с:',
    items: ['Bitrix24', 'amoCRM', 'Telegram', 'Supabase'],
  },
  problem: {
    label: 'Проблема',
    title: 'Почему большинство ИИ-проектов — пустая трата денег',
    lead: 'По данным отраслевых исследований, 95% ИИ-пилотов не дают измеримого эффекта на прибыль. Почему?',
    footnote:
      '* 95% — распространённая оценка доли GenAI-пилотов без измеримого влияния на P&L (MIT NANDA, 2025). 5% — команды, которые доводят процесс до измеримого результата.',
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
  deterministic: {
    label: 'Детерминированный слой',
    title: 'Архитектура контроля.',
    subtitle: 'Как система защищает вашу базу данных.',
    steps: [
      {
        icon: 'message',
        title: 'Запрос клиента',
        text: 'Мне нужна уборка завтра в 14:00.',
      },
      {
        icon: 'brain',
        title: 'LLM (Переводчик)',
        badge: 'Вероятностный',
        text: 'Извлекает намерение в JSON. БЕЗ доступа к базе данных.',
      },
      {
        icon: 'shield',
        title: 'Чистый код (Ограничители)',
        badge: '100% предсказуемо',
        text: 'Проверяет правила. Блокирует слоты в БД. 0% галлюцинаций.',
      },
      {
        icon: 'user',
        title: 'Человек в контуре',
        badge: 'Подтверждение',
        text: 'Администратор нажимает «Одобрить» в Telegram.',
      },
      {
        icon: 'database',
        title: 'Безопасное выполнение',
        text: 'Данные безопасно записываются в систему.',
      },
    ],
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
    lead:
      'Мы не продаем софт. Мы внедряем автономных агентов, которые снимают с администратора рутину, а сложные решения оставляют человеку.',
    items: [
      'Сквозное выполнение: Наши агенты не просто болтают. Они проверяют доступность в реальном времени, блокируют слоты в базе данных для предотвращения двойных броней, генерируют файлы календаря и отправляют пропуска с QR-кодами.',
      'Глубокая интеграция: Мы подключаем агента к вашей CRM, календарям, Telegram и базе данных — а не к новой системе, которую нужно осваивать.',
      'Измеримая окупаемость: Мы считаем успех в пойманных заявках, сниженных расходах на рутину и окупаемости пилота — а не в «сгенерированном тексте».',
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
    disclaimer: 'Рыночные примеры, а не результаты наших клиентов. Мы набираем первых пилотных клиентов.',
    stats: [
      { company: 'Banco Santander', value: '€194 млн', desc: 'чистой стоимости.' },
      { company: 'Equifax', value: '$150 млн', desc: 'экономии.' },
      { company: 'McKinsey', value: '1,5 млн', desc: 'часов сэкономлено.' },
    ],
  },
  ctaBands: {
    cta: 'Бесплатный аудит',
    problem: {
      title: 'Сколько стоит вам одна пропущенная заявка?',
      body: 'За 15 минут разберём утечки и оценим потери в деньгах.',
    },
    architecture: {
      title: 'Хотите, чтобы кто-то проверил вашу схему данных?',
      body: 'Посмотрим на рискованные записи, доступы и точки подтверждения.',
    },
    useCases: {
      title: 'Покажем это на вашем процессе.',
      body: 'Принесите один сценарий — покажем, где агент может взять работу на себя.',
    },
  },
  roi: {
    label: 'ROI',
    title: 'Сколько вы теряете на пропущенных заявках?',
    lead: 'Оценка за 20 секунд. Долю заявок, которую закрывает агент, задаёте вы — это допущение, а не обещание.',
    missedLabel: 'Пропущенных обращений в неделю',
    missedHint: 'Звонки, сообщения и заявки вне рабочих часов.',
    valueLabel: 'Средний чек записи, $',
    valueHint: 'Один визит пациента, ночь в отеле или заказ услуги.',
    closeLabel: 'Конверсия в запись, %',
    closeHint: 'Как часто обращение становится бронью.',
    captureNote: 'Возвращённая выручка считается при 60% capture rate. Окупаемость — при стоимости пилота $400/мес.',
    riskLabel: 'Выручка под риском / мес',
    recoveredLabel: 'Возвращённая выручка (60%)',
    paybackLabel: 'Окупаемость при $400/мес',
    perMonth: '/мес',
    months: 'мес.',
    lessThanMonth: '<1 мес.',
    cta: 'Получить расчёт →',
    note: 'Это оценка: доля заявок без человека — ваше допущение, а не гарантия. Точную метрику пилота фиксируем после аудита.',
  },
  audit: {
    label: 'Следующий шаг',
    title: 'Хватит создавать помощников. Начните создавать работников.',
    lead:
      'Давайте найдем, где ИИ-агент может сэкономить вам деньги. За 15 минут вы получите три утечки, оценку потерь в месяц и план пилота.',
    bulletsLabel: 'За 15 минут:',
    bullets: [
      'Три места, где теряются заявки вне рабочих часов',
      'Оценка потерь в деньгах для ваших броней',
      'План 14-дневного пилота с одной метрикой успеха',
    ],
    pilotNote:
      'Мы набираем первых пилотных клиентов. Вы увидите живое демо и согласуете метрику успеха до старта.',
    telegramNote: 'Удобнее написать напрямую?',
    telegramCta: 'Telegram',
    form: {
      title: 'Заявка на бесплатный аудит',
      lead: 'Без презентации. Разберём один процесс и скажем, что автоматизировали бы первым.',
      nameLabel: 'Имя',
      namePlaceholder: 'Как к вам обращаться?',
      contactLabel: 'Email или Telegram',
      contactPlaceholder: 'you@company.com или @username',
      leakLabel: 'Главная утечка (необязательно)',
      leakPlaceholder: 'Пропущенные звонки после 18:00, долгий ответ, двойные записи…',
      consentLabel: 'Согласен на обработку персональных данных.',
      privacyLabel: 'Политика конфиденциальности',
      privacyHref: '/privacy',
      submit: 'Получить аудит',
      sending: 'Отправляем…',
      successTitle: 'Заявка у нас.',
      successBody:
        'Ответим в течение рабочего дня с коротким планом. Если хотите быстрее — напишите в Telegram.',
      error: 'Заявка не отправилась. Попробуйте ещё раз или напишите в Telegram.',
      fallback: 'Написать в Telegram',
      nameError: 'Укажите имя.',
      contactError: 'Укажите email или Telegram.',
      consentError: 'Нужно согласие на обработку персональных данных.',
    },
  },
  sticky: {
    label: 'Бесплатный аудит',
    note: '15 мин',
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
        a: 'Для критических действий мы используем детерминированную логику и ограничители. Он не может дважды забронировать слот или выдумать фейковую запись, а каждое действие попадает в лог.',
      },
      {
        q: 'Заменит ли агент администратора?',
        a: 'Нет. Он снимает рутину: ночные сообщения, повторные вопросы, переносы. Нестандартное и необратимое по-прежнему уходит человеку на подтверждение в один клик.',
      },
      {
        q: 'Сколько это стоит?',
        a: 'Стоимость пилота зависит от интеграций и объёма. В калькуляторе окупаемости заложены $400/мес как ориентир; точную смету фиксируем после аудита.',
      },
      {
        q: 'У вас уже есть платящие клиенты?',
        a: 'Пока нет. Мы набираем первых пилотных клиентов: показываем живое демо, согласуем измеримую метрику успеха и даём возможность отключить, если результата нет.',
      },
      {
        q: 'Что с безопасностью данных?',
        a: 'Доступы ограничены сценарием: чтение и запись разделены, критические записи идут через проверенные операции, каждое действие логируется. Ваши данные не используются для обучения публичных моделей.',
      },
      {
        q: 'Мне нужна своя LLM?',
        a: 'Нет. Мы развертываем и управляем инфраструктурой, используя ведущих провайдеров (OpenAI, DeepSeek) в рамках нашей архитектуры.',
      },
    ],
  },
};

const COPY: Record<AgenticLang, AgenticCopy> = { ru: RU, en: EN };

export function agenticCopy(lang: AgenticLang): AgenticCopy {
  return COPY[lang];
}
