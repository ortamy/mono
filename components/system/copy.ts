/**
 * Copy for the /system landing page ("System Lead Generation"), per locale.
 *
 * RU is the canonical page at /system, the EN twin lives at /en/system. Every
 * button label is intentionally one word: docs/ui/RULES.md §1 limits a button
 * to two words, and this dictionary is NOT part of the campaign exception list
 * (components/agentic|about|enterprise|agent-os/copy.ts), so the limit is hard
 * here. The `check:buttons` script cannot see dictionaries — keep it short by
 * hand.
 */

export type SystemLang = 'ru' | 'en';

/** Decorative copy for the hero mockup: a real-estate site + a Telegram chat. */
export interface SystemHeroMockupCopy {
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

export interface SystemCopy {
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
    mockup: SystemHeroMockupCopy;
  };
  problem: {
    label: string;
    title: string;
    lead: string;
    items: readonly string[];
  };
  solution: {
    label: string;
    title: string;
    lead: string;
    cards: readonly { title: string; desc: string }[];
  };
  demo: {
    label: string;
    title: string;
    lead: string;
    items: readonly { name: string; note: string; href: string; cta: string }[];
  };
  pricing: {
    label: string;
    title: string;
    lead: string;
    setupLabel: string;
    setupNote: string;
    monthlyLabel: string;
    monthlyNote: string;
    guarantee: string;
    cta: string;
    ctaHref: string;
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
}

/** Same Telegram handle as lib/header-nav.ts TELEGRAM — one support channel. */
const TELEGRAM = 'https://t.me/mono_supporty';

const RU: SystemCopy = {
  meta: {
    title: 'Система лидов под ключ — сайт, AI-консьерж и Telegram',
    description:
      'Turnkey lead generation system for SMB: a modern website with an AI concierge that answers clients 24/7, qualifies them and books meetings. Telegram alerts with one-click approval. Launch in 2–3 days.',
  },
  hero: {
    badge: 'Turnkey Lead Generation',
    title: 'Хватит терять клиентов. Получите систему, которая продает 24/7.',
    subtext:
      'Мы создаем современные сайты со встроенным AI-консьержем. Он отвечает клиентам ночью, квалифицирует их и записывает на встречу, пока вы спите.',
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
  problem: {
    label: 'Проблема',
    title: 'Сколько стоит один пропущенный звонок?',
    lead: 'В недвижимости клиент пишет 3 агентствам. Покупает тот, кто ответил первым. Если вы отвечаете утром, вы уже опоздали.',
    items: [
      'Вы теряете 60% лидов ночью и в выходные.',
      'Ваш текущий сайт выглядит устаревшим и не вызывает доверия.',
      "Вы тратите время на пустые вопросы от 'просто посмотреть'.",
    ],
  },
  solution: {
    label: 'Решение',
    title: 'Всё под ключ. Вам не нужно ничего настраивать.',
    lead: 'Одна команда собирает сайт, консьержа и уведомления. Вы получаете работающую систему, а не набор инструментов.',
    cards: [
      {
        title: 'Современный сайт',
        desc: 'Быстрый, адаптивный, вызывает доверие с первой секунды.',
      },
      {
        title: 'AI-Консьерж',
        desc: 'Подбирает варианты по бюджету и району, отвечает на вопросы о ценах.',
      },
      {
        title: 'Уведомления в Telegram',
        desc: 'Вы получаете заявку с кнопкой «Одобрить». Один клик — клиент записан.',
      },
      {
        title: 'Интеграции',
        desc: 'Подключаем вашу CRM, чтобы заявки падали туда автоматически.',
      },
    ],
  },
  demo: {
    label: 'Демо',
    title: 'Посмотрите, как это работает в вашей нише',
    lead: 'Три живых сценария: консьерж отвечает, квалифицирует и передает заявку в Telegram.',
    items: [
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
        name: 'Для стоматологий',
        note: 'Запись на прием и ответы о ценах',
        href: '/demo/dental-house/',
        cta: 'Открыть',
      },
    ],
  },
  pricing: {
    label: 'Цена',
    title: 'Прозрачная цена. Никаких скрытых платежей.',
    lead: 'Фиксированная смета до старта. Оплата в долларах или в эквиваленте в лари.',
    setupLabel: 'Разработка сайта и внедрение AI-консьержа «под ключ»',
    setupNote: 'или эквивалент в GEL',
    monthlyLabel: 'Хостинг, обслуживание ИИ и поддержка',
    monthlyNote: 'ежемесячно',
    guarantee: 'Гарантия возврата: если за месяц не поймаем ни одной заявки — вернем деньги',
    cta: 'Обсудить',
    ctaHref: TELEGRAM,
  },
  faq: {
    label: 'FAQ',
    title: 'Частые вопросы',
    items: [
      { q: 'Сколько времени занимает запуск?', a: '2–3 рабочих дня.' },
      { q: 'Мне нужно что-то настраивать?', a: 'Нет, мы делаем всё сами.' },
      {
        q: 'А если бот ответит неправильно?',
        a: 'Он не сможет наврать, так как использует только вашу базу знаний. А перед отправкой важного сообщения он спросит вашего одобрения.',
      },
    ],
  },
  finalCta: {
    title: 'Готовы перестать терять заявки?',
    lead: 'Напишите в Telegram — покажем, как система будет выглядеть в вашей нише.',
    cta: 'Запустить',
    ctaHref: TELEGRAM,
  },
};

const EN: SystemCopy = {
  meta: {
    title: 'Turnkey Lead Generation System — website, AI concierge and Telegram',
    description:
      'A turnkey lead generation system for SMB: a modern website with an AI concierge that answers clients 24/7, qualifies them and books meetings. Telegram alerts with one-click approval. Launch in 2–3 days.',
  },
  hero: {
    badge: 'Turnkey Lead Generation',
    title: 'Stop losing clients. Get a system that sells 24/7.',
    subtext:
      'We build modern websites with a built-in AI concierge. It answers clients at night, qualifies them and books meetings while you sleep.',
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
  problem: {
    label: 'Problem',
    title: 'What does one missed call cost?',
    lead: 'In real estate a client messages three agencies. The one who replies first wins. If you answer in the morning, you are already late.',
    items: [
      'You lose 60% of leads at night and at weekends.',
      'Your current website looks dated and does not build trust.',
      "You waste time on empty 'just looking' questions.",
    ],
  },
  solution: {
    label: 'Solution',
    title: 'Everything turnkey. Nothing for you to set up.',
    lead: 'One team ships the website, the concierge and the alerts. You get a working system, not a box of tools.',
    cards: [
      {
        title: 'Modern website',
        desc: 'Fast, responsive, and credible from the first second.',
      },
      {
        title: 'AI concierge',
        desc: 'Matches options by budget and district, answers price questions.',
      },
      {
        title: 'Telegram alerts',
        desc: 'You get the lead with an «Approve» button. One click — the client is booked.',
      },
      {
        title: 'Integrations',
        desc: 'We connect your CRM so leads land there automatically.',
      },
    ],
  },
  demo: {
    label: 'Demos',
    title: 'See how it works in your niche',
    lead: 'Three live scenarios: the concierge answers, qualifies and hands the lead to Telegram.',
    items: [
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
        name: 'For dental clinics',
        note: 'Appointment booking and price answers',
        href: '/demo/dental-house/',
        cta: 'Open',
      },
    ],
  },
  pricing: {
    label: 'Pricing',
    title: 'Transparent pricing. No hidden fees.',
    lead: 'A fixed quote before we start. Pay in USD or the GEL equivalent.',
    setupLabel: 'Website build and AI concierge implementation, turnkey',
    setupNote: 'or the GEL equivalent',
    monthlyLabel: 'Hosting, AI operations and support',
    monthlyNote: 'per month',
    guarantee: 'Money-back guarantee: if the concierge catches no leads in the first month, we refund the setup fee.',
    cta: 'Discuss',
    ctaHref: TELEGRAM,
  },
  faq: {
    label: 'FAQ',
    title: 'Frequently asked questions',
    items: [
      { q: 'How long does the launch take?', a: '2–3 business days.' },
      { q: 'Do I need to configure anything?', a: 'No. We do everything ourselves.' },
      {
        q: 'What if the bot answers incorrectly?',
        a: 'It cannot make things up because it only uses your knowledge base. Before sending anything important it asks for your approval.',
      },
    ],
  },
  finalCta: {
    title: 'Ready to stop losing leads?',
    lead: 'Message us on Telegram — we will show what the system looks like in your niche.',
    cta: 'Start',
    ctaHref: TELEGRAM,
  },
};

const COPY: Record<SystemLang, SystemCopy> = { ru: RU, en: EN };

export function systemCopy(lang: SystemLang): SystemCopy {
  return COPY[lang];
}
