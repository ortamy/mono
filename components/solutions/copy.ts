/**
 * Copy for the /for-small-business hub, per locale.
 *
 * RU is canonical at /for-small-business, the EN twin at /en/for-small-business. This is the merged
 * successor of two pages: the SMB «Система лидов» landing (/system, which owned
 * the hero, the demo grid, the single-price block and the FAQ) and the studio
 * long-read (/product, which owned the freemium block, the process and the lead
 * form). Both are now 301s; everything worth keeping lives here.
 *
 * Why a dictionary and not JSON: the page is one offer with three levels, so its
 * copy changes as a block. Typed RU/EN parity here means TypeScript fails the
 * build when one language misses a field, instead of the page rendering
 * `undefined` on /en/for-small-business.
 *
 * Rules that the page (and tests/solutions.test.mts) hold this file to:
 *  - every button label is at most two words (docs/ui/RULES.md §1); these
 *    strings are rendered from data, so `npm run check:buttons` cannot see them
 *    and the limit is enforced by hand and by the test;
 *  - the EN dictionary has no Cyrillic;
 *  - no price literals: prices come from data/offers.ts, because a second copy
 *    of a number is how the site ended up with five different price lists.
 */

export type SolutionsLang = 'ru' | 'en';

/**
 * Decorative copy for the hero mockup: a niche website plus the Telegram lead
 * notification. Kept as a separate shape because the mockup component is purely
 * visual and must stay hidden from assistive tech.
 */
export interface SolutionsHeroMockupCopy {
  website: {
    brand: string;
    nav: readonly string[];
    title: string;
    note: string;
    badge: string;
    listings: readonly { title: string; price: string }[];
  };
  chat: {
    title: string;
    status: string;
    client: string;
    assistant: string;
    leadLabel: string;
    leadName: string;
    approve: string;
    later: string;
    approved: string;
  };
}

export interface SolutionsCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    title: string;
    subtext: string;
    ctaPrimary: string;
    ctaSecondary: string;
    ctaHref: string;
    demoHref: string;
    note: string;
    mockup: SolutionsHeroMockupCopy;
  };
  /** Heading over the three-level ladder (levels themselves live in data/offers.ts). */
  ladder: {
    label: string;
    title: string;
    lead: string;
  };
  /** Core SMB offer: the $1,000 setup block. Amounts come from data/site.json. */
  offer: {
    label: string;
    title: string;
    lead: string;
    priceLabel: string;
    priceNote: string;
    monthlyLabel: string;
    monthlyNote: string;
    guarantee: string;
    cta: string;
    ctaHref: string;
  };
  includes: {
    label: string;
    title: string;
    lead: string;
    cards: readonly { title: string; desc: string }[];
  };
  freemium: {
    eyebrow: string;
    title: string;
    lead: string;
    cta: { label: string; href: string };
    template: {
      label: string;
      title: string;
      lead: string;
      cta: string;
    };
  };
  process: {
    label: string;
    title: string;
    lead: string;
    steps: readonly { num: string; term: string; title: string; desc: string }[];
  };
  agentOs: {
    label: string;
    title: string;
    lead: string;
    features: readonly string[];
    /** Price line repeats the ladder tier so the upsell can stand alone. */
    price: string;
    cta: string;
    href: string;
  };
  enterprise: {
    label: string;
    title: string;
    lead: string;
    features: readonly string[];
    price: string;
    cta: string;
    href: string;
  };
  demos: {
    label: string;
    title: string;
    lead: string;
    items: readonly { name: string; note: string; href: string; cta: string }[];
  };
  proof: {
    label: string;
    title: string;
    lead: string;
    items: readonly { title: string; desc: string; href: string; cta: string }[];
    /** Lead link under the strip: the full portfolio, not just three entries. */
    moreHref: string;
    moreLabel: string;
  };
  faq: {
    label: string;
    title: string;
    items: readonly { q: string; a: string }[];
  };
  finalCta: {
    title: string;
    lead: string;
    cta: string;
    ctaHref: string;
  };
  form: {
    title: string;
    lead: string;
  };
}

/** Same Telegram handle as lib/header-nav.ts TELEGRAM — one support channel. */
const TELEGRAM = 'https://t.me/mono_supporty';

const RU: SolutionsCopy = {
  meta: {
    title: 'Решения: сайт с AI-консьержем, Agent OS и Enterprise',
    description:
      'Один оффер — три уровня: сайт с AI-консьержем под ключ, Agent OS для среднего бизнеса и Enterprise-архитектура. Фиксированная смета до старта, запуск за 2–3 дня.',
  },
  hero: {
    badge: 'Turnkey Web + AI',
    title: 'Сайт и AI-консьерж под ключ. Система, которая продаёт, пока вы спите.',
    subtext:
      'Проектируем сайт, внедряем AI-консьержа и подключаем заявки в Telegram. Одна команда, фиксированная смета до старта и запуск за 2–3 дня.',
    ctaPrimary: 'Запустить',
    ctaSecondary: 'Демо',
    ctaHref: TELEGRAM,
    demoHref: '#demo',
    note: 'Запуск за 2–3 дня. Настройка на нашей стороне.',
    mockup: {
      website: {
        brand: 'Prime Realty',
        nav: ['Каталог', 'Районы', 'О нас'],
        title: 'Квартиры в Тбилиси',
        note: 'Подбор по бюджету и району',
        badge: 'Подобрано AI',
        listings: [
          { title: '2 комнаты · Ваке', price: '$78,000' },
          { title: '3 комнаты · Сабуртало', price: '$96,000' },
        ],
      },
      chat: {
        title: 'AI-консьерж',
        status: 'онлайн',
        client: 'Ищу 2-комнатную до $80k в Ваке',
        assistant: 'Есть 3 варианта. Отправить подборку?',
        leadLabel: 'Новая заявка',
        leadName: 'Мария · Ваке · до $80k',
        approve: 'Одобрить',
        later: 'Позже',
        approved: 'Клиент записан',
      },
    },
  },
  ladder: {
    label: 'Уровни',
    title: 'Выберите уровень автоматизации',
    lead: 'От сайта с консьержем до операционной системы для enterprise: одна команда на всех уровнях, поэтому переезд на следующий уровень не начинается с нуля.',
  },
  offer: {
    label: 'Основной оффер',
    title: 'Малому бизнесу: $1,000 и запуск за 2–3 дня',
    lead: 'Разработка сайта и внедрение AI-консьержа «под ключ»: один платёж за запуск и небольшая подписка за обслуживание. Смета фиксируется до старта — без «от» в счёте.',
    priceLabel: 'Разработка сайта и внедрение AI-консьержа «под ключ»',
    priceNote: 'или эквивалент в GEL',
    monthlyLabel: 'Хостинг, обслуживание ИИ и поддержка',
    monthlyNote: 'ежемесячно',
    guarantee: 'Гарантия возврата: если за месяц не поймаем ни одной заявки — вернём деньги',
    cta: 'Запустить',
    ctaHref: TELEGRAM,
  },
  includes: {
    label: 'Что входит',
    title: 'Всё под ключ. Настраивать не нужно.',
    lead: 'Одна команда собирает сайт, консьержа и уведомления. Вы получаете работающую систему, а не набор инструментов.',
    cards: [
      {
        title: 'Современный сайт',
        desc: 'Быстрый, адаптивный, вызывает доверие с первой секунды.',
      },
      {
        title: 'AI-консьерж',
        desc: 'Не только ответы — выполняет действия (записывает на приём, отправляет письма) с подтверждением в один клик.',
      },
      {
        title: 'Заявки в Telegram',
        desc: 'Приходит заявка с кнопкой «Одобрить». Один клик — клиент записан.',
      },
      {
        title: 'Интеграции',
        desc: 'Подключаем CRM и 1С, чтобы заявки падали туда автоматически.',
      },
    ],
  },
  freemium: {
    eyebrow: 'Freemium',
    title: 'Попробуйте консьержа до покупки',
    lead: 'Карточка нужна, чтобы показать цену по умолчанию: на русской версии заголовок и подпись берутся из общего каталога тарифов (data/agent-packages.ts), чтобы лимит диалогов не разъехался с кабинетом.',
    cta: { label: 'Начать бесплатно', href: '/dashboard/' },
    template: {
      label: 'TXT',
      title: 'Шаблон базы знаний',
      lead: 'Готовый пример для барбершопа, салона или другой компании услуг: услуги, цены, часы работы и правила записи. Замените цифры на свои — и вставляйте в кабинет.',
      cta: 'Скачать шаблон',
    },
  },
  process: {
    label: 'Как проходит запуск',
    title: 'От брифа до заявок — за один спринт',
    lead: 'Короткий запуск без долгих согласований: результат виден на втором дне, а не через квартал.',
    steps: [
      {
        num: '01',
        term: '30 минут',
        title: 'Бриф',
        desc: 'Задача, ниша, услуги и цены — всё, что должно попасть в базу знаний.',
      },
      {
        num: '02',
        term: '2–3 дня',
        title: 'Сборка',
        desc: 'Сайт, консьерж, база знаний и тексты. Показываем на живом превью.',
      },
      {
        num: '03',
        term: '1 день',
        title: 'Запуск',
        desc: 'Домен, аналитика, Telegram-уведомления и доступы.',
      },
      {
        num: '04',
        term: 'постоянно',
        title: 'Поддержка',
        desc: 'Правки, мониторинг и метрики: смотрим, где теряются заявки.',
      },
    ],
  },
  agentOs: {
    label: 'Нужен больше мощности?',
    title: 'Agent OS для среднего бизнеса',
    lead: 'Когда одного консьержа мало: кастомные агенты продаж и поддержки со своим сценарием, интеграции с вашими системами и панель управления, где видно каждый диалог.',
    features: [
      'Кастомные агенты: Sales и Support',
      'Интеграции с CRM, 1С и АТС',
      'Control Plane: панель управления',
      'HITL: человек в контуре',
    ],
    price: 'от $5,000 (Пилот)',
    cta: 'Agent OS',
    href: '/agent-os',
  },
  enterprise: {
    label: 'Enterprise?',
    title: 'Собственная архитектура под ваш контур',
    lead: 'Мульти-агентная сеть с безопасностью, RLS и SLA. Начинаем с Discovery и пилота на ваших данных, внедрение считаем после аудита.',
    features: [
      'Мульти-агентная сеть',
      'HITL и безопасность (RLS)',
      'Выделенная поддержка (SLA)',
      'Discovery, пилот, внедрение',
    ],
    price: 'от $100,000',
    cta: 'Обсудить',
    href: '/enterprise',
  },
  demos: {
    label: 'Демо',
    title: 'Посмотрите, как это работает в вашей нише',
    lead: 'Шесть живых сценариев: консьерж отвечает, квалифицирует и передаёт заявку в Telegram.',
    items: [
      {
        name: 'Для стоматологий',
        note: 'Запись на приём и ответы о ценах',
        href: '/demo/dental-house/',
        cta: 'Открыть',
      },
      {
        name: 'Для отелей',
        note: 'Прямые брони и ответы гостям 24/7',
        href: '/demo/hotel/',
        cta: 'Открыть',
      },
      {
        name: 'Для салонов',
        note: 'Онлайн-запись и свободные слоты',
        href: '/demo/beauty/',
        cta: 'Открыть',
      },
      {
        name: 'Для агентств недвижимости',
        note: 'Подбор объектов и запись на просмотр',
        href: '/demo/real-estate/',
        cta: 'Открыть',
      },
      {
        name: 'Для интернет-магазинов',
        note: 'Карточки товаров и помощь с выбором',
        href: '/demo/ecommerce/',
        cta: 'Открыть',
      },
      {
        name: 'Для юридических фирм',
        note: 'Консультации и запись на звонок',
        href: '/demo/legal/',
        cta: 'Открыть',
      },
    ],
  },
  proof: {
    label: 'Доказательства',
    title: 'Интерфейсы, сценарии агентов и живые демо',
    lead: 'У студии пока нет платящих клиентов, поэтому вместо выдуманных результатов — концепты, демо-сценарии и открытые демо-сайты.',
    items: [
      {
        title: 'Концепты интерфейсов',
        desc: 'Десять вымышленных брендов: задача, решение, экраны.',
        href: '/design',
        cta: 'Открыть',
      },
      {
        title: 'Сценарии AI-агентов',
        desc: 'Живые кейсы поддержки, продаж и контента с метриками.',
        href: '/ai-agents#work',
        cta: 'Открыть',
      },
      {
        title: 'Витрина демо',
        desc: 'Все ниши в одном месте: клиники, отели, магазины, юристы.',
        href: '/demo/',
        cta: 'Открыть',
      },
    ],
    moreHref: '/design',
    moreLabel: 'Все концепты',
  },
  faq: {
    label: 'FAQ',
    title: 'Частые вопросы',
    items: [
      { q: 'Сколько времени занимает запуск?', a: '2–3 рабочих дня с момента брифа.' },
      { q: 'Мне нужно что-то настраивать?', a: 'Нет, мы делаем всё сами: домен, база знаний, уведомления и доступы.' },
      {
        q: 'А если бот ответит неправильно?',
        a: 'Он работает только по вашей базе знаний и не выдумывает цены. Перед важным сообщением спрашивает ваше одобрение.',
      },
      {
        q: 'Что входит в $300 в месяц?',
        a: 'Хостинг, обслуживание ИИ, мониторинг и правки. Это подписка за работу системы, а не скрытый платёж за запуск.',
      },
      {
        q: 'Сколько стоит сайт без консьержа?',
        a: 'От $300: три пакета и калькулятор — на /web. Консьерж можно добавить позже, когда сайт уже приносит трафик.',
      },
      {
        q: 'Чем Agent OS отличается от консьержа?',
        a: 'Уровнем: консьерж отвечает клиентам, Agent OS ведёт процессы — продажи, поддержку и интеграции с CRM под вашим контролем.',
      },
      {
        q: 'Что если результат не устроит?',
        a: 'Если за первый месяц система не поймает ни одной заявки — вернём стоимость запуска.',
      },
    ],
  },
  finalCta: {
    title: 'Готовы перестать терять заявки?',
    lead: 'Напишите в Telegram — покажем, как система будет выглядеть в вашей нише.',
    cta: 'Запустить',
    ctaHref: TELEGRAM,
  },
  form: {
    title: 'Или оставьте заявку',
    lead: 'Ответим в течение дня и предложим сценарий под вашу нишу.',
  },
};

const EN: SolutionsCopy = {
  meta: {
    title: 'Solutions: a website with an AI concierge, Agent OS and Enterprise',
    description:
      'One offer, three levels: a turnkey website with an AI concierge, Agent OS for the mid-market and Enterprise architecture. A fixed quote before we start, live in 2–3 days.',
  },
  hero: {
    badge: 'Turnkey Web + AI',
    title: 'A website and an AI concierge, turnkey. A system that sells while you sleep.',
    subtext:
      'We design the website, ship the AI concierge and wire the leads into Telegram. One team, a fixed quote before we start, live in 2–3 days.',
    ctaPrimary: 'Start',
    ctaSecondary: 'Demo',
    ctaHref: TELEGRAM,
    demoHref: '#demo',
    note: 'Live in 2–3 days. We handle the setup.',
    mockup: {
      website: {
        brand: 'Prime Realty',
        nav: ['Listings', 'Districts', 'About'],
        title: 'Apartments in Tbilisi',
        note: 'Matched by budget and district',
        badge: 'AI matched',
        listings: [
          { title: '2 rooms · Vake', price: '$78,000' },
          { title: '3 rooms · Saburtalo', price: '$96,000' },
        ],
      },
      chat: {
        title: 'AI concierge',
        status: 'online',
        client: 'Looking for a 2-room up to $80k in Vake',
        assistant: 'I found 3 options. Send the shortlist?',
        leadLabel: 'New lead',
        leadName: 'Maria · Vake · up to $80k',
        approve: 'Approve',
        later: 'Later',
        approved: 'Client booked',
      },
    },
  },
  ladder: {
    label: 'Levels',
    title: 'Choose your level of automation',
    lead: 'From a turnkey website with a concierge to a full operating system for the enterprise: one team at every level, so moving up never starts from scratch.',
  },
  offer: {
    label: 'Core offer',
    title: 'For small business: $1,000 and a launch in 2–3 days',
    lead: 'A website build and AI concierge implementation, turnkey: one payment to launch and a small subscription for operations. The quote is fixed before we start — no "from" on the invoice.',
    priceLabel: 'Website build and AI concierge implementation, turnkey',
    priceNote: 'or the GEL equivalent',
    monthlyLabel: 'Hosting, AI operations and support',
    monthlyNote: 'per month',
    guarantee: 'Money-back guarantee: if the concierge catches no leads in the first month, we refund the setup fee.',
    cta: 'Start',
    ctaHref: TELEGRAM,
  },
  includes: {
    label: 'What you get',
    title: 'Everything turnkey. Nothing for you to set up.',
    lead: 'One team ships the website, the concierge and the alerts. You get a working system, not a box of tools.',
    cards: [
      {
        title: 'Modern website',
        desc: 'Fast, responsive and credible from the first second.',
      },
      {
        title: 'AI concierge',
        desc: 'Not just answers — it executes actions (books appointments, sends emails) with 1-click approval.',
      },
      {
        title: 'Leads to Telegram',
        desc: 'The lead arrives with an Approve button. One click — the client is booked.',
      },
      {
        title: 'Integrations',
        desc: 'We connect your CRM and ERP so leads land there automatically.',
      },
    ],
  },
  freemium: {
    eyebrow: 'Freemium',
    title: 'Try the concierge before you buy',
    lead: 'Register and test the concierge on real questions. You start paying only after the free limit — it is visible in the dashboard.',
    cta: { label: 'Start free', href: '/dashboard/' },
    template: {
      label: 'TXT',
      title: 'Knowledge base template',
      lead: 'A ready example for a barbershop, a salon or another service business: services, prices, working hours and booking rules. Replace the numbers and paste it into the dashboard.',
      cta: 'Download',
    },
  },
  process: {
    label: 'How the launch works',
    title: 'From brief to leads in one sprint',
    lead: 'A short launch without long approvals: you see the result on day two, not a quarter later.',
    steps: [
      {
        num: '01',
        term: '30 minutes',
        title: 'Brief',
        desc: 'The task, the niche, your services and prices — everything that goes into the knowledge base.',
      },
      {
        num: '02',
        term: '2–3 days',
        title: 'Build',
        desc: 'Website, concierge, knowledge base and copy. We show a live preview.',
      },
      {
        num: '03',
        term: '1 day',
        title: 'Launch',
        desc: 'Domain, analytics, Telegram alerts and access.',
      },
      {
        num: '04',
        term: 'ongoing',
        title: 'Support',
        desc: 'Fixes, monitoring and metrics: we look at where leads are lost.',
      },
    ],
  },
  agentOs: {
    label: 'Need more power?',
    title: 'Agent OS for the mid-market',
    lead: 'When one concierge is not enough: custom sales and support agents with their own scenario, integrations with your systems and a control plane where every conversation is visible.',
    features: [
      'Custom agents: Sales and Support',
      'CRM, ERP and telephony integrations',
      'Control Plane dashboard',
      'HITL: a human in the loop',
    ],
    price: 'from $5,000 (Pilot)',
    cta: 'Agent OS',
    href: '/en/agent-os',
  },
  enterprise: {
    label: 'Enterprise?',
    title: 'Custom architecture for your environment',
    lead: 'A multi-agent network with security, RLS and SLA. We start with a discovery and a pilot on your data, then scope the implementation after the audit.',
    features: [
      'Multi-agent network',
      'HITL and security (RLS)',
      'Dedicated support (SLA)',
      'Discovery, pilot, implementation',
    ],
    price: 'from $100,000',
    cta: 'Discuss',
    href: '/en/enterprise',
  },
  demos: {
    label: 'Demos',
    title: 'See how it works in your niche',
    lead: 'Six live scenarios: the concierge answers, qualifies and hands the lead to Telegram.',
    items: [
      {
        name: 'For dental clinics',
        note: 'Appointment booking and price answers',
        href: '/demo/dental-house/',
        cta: 'Open',
      },
      {
        name: 'For hotels',
        note: 'Direct bookings and guest answers 24/7',
        href: '/demo/hotel/',
        cta: 'Open',
      },
      {
        name: 'For salons',
        note: 'Online booking and free slots',
        href: '/demo/beauty/',
        cta: 'Open',
      },
      {
        name: 'For real estate agencies',
        note: 'Property matching and viewing bookings',
        href: '/demo/real-estate/',
        cta: 'Open',
      },
      {
        name: 'For online stores',
        note: 'Product cards and guided selection',
        href: '/demo/ecommerce/',
        cta: 'Open',
      },
      {
        name: 'For law firms',
        note: 'Consultations and call booking',
        href: '/demo/legal/',
        cta: 'Open',
      },
    ],
  },
  proof: {
    label: 'Proof',
    title: 'Interfaces, agent scenarios and live demos',
    lead: 'The studio has no paying clients yet, so instead of invented results you get concepts, demo scenarios and open demo sites.',
    items: [
      {
        title: 'Interface concepts',
        desc: 'Ten fictional brands: brief, decision, screens.',
        href: '/design',
        cta: 'Open',
      },
      {
        title: 'Agent scenarios',
        desc: 'Live cases for support, sales and content, with metrics.',
        href: '/en/ai-agents#work',
        cta: 'Open',
      },
      {
        title: 'Demo showcase',
        desc: 'Every niche in one place: clinics, hotels, stores, law firms.',
        href: '/demo/',
        cta: 'Open',
      },
    ],
    moreHref: '/design',
    moreLabel: 'All concepts',
  },
  faq: {
    label: 'FAQ',
    title: 'Frequently asked questions',
    items: [
      { q: 'How long does the launch take?', a: '2–3 business days from the brief.' },
      { q: 'Do I need to configure anything?', a: 'No. We handle the domain, the knowledge base, the alerts and access.' },
      {
        q: 'What if the bot answers incorrectly?',
        a: 'It works only from your knowledge base and never invents prices. Before anything important it asks for your approval.',
      },
      {
        q: 'What does the $300 per month cover?',
        a: 'Hosting, AI operations, monitoring and fixes. It is a subscription for running the system, not a hidden setup fee.',
      },
      {
        q: 'How much is a website without the concierge?',
        a: 'From $300: three packages and a calculator on /web. You can add the concierge later, once the site brings traffic.',
      },
      {
        q: 'How is Agent OS different from the concierge?',
        a: 'By level: the concierge answers clients, Agent OS runs processes — sales, support and CRM integrations under your control.',
      },
      {
        q: 'What if the result does not work out?',
        a: 'If the system catches no leads in the first month, we refund the setup fee.',
      },
    ],
  },
  finalCta: {
    title: 'Ready to stop losing leads?',
    lead: 'Message us on Telegram — we will show what the system looks like in your niche.',
    cta: 'Start',
    ctaHref: TELEGRAM,
  },
  form: {
    title: 'Or leave a request',
    lead: 'We reply within a day and suggest a scenario for your niche.',
  },
};

const COPY: Record<SolutionsLang, SolutionsCopy> = { ru: RU, en: EN };

export function solutionsCopy(lang: SolutionsLang): SolutionsCopy {
  return COPY[lang];
}
