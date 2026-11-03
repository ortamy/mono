import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for /mid-market/customer-ai-team (RU) and
 * /en/mid-market/customer-ai-team (EN) — the «Омниканальный ИИ» / Omnichannel
 * AI landing.
 *
 * The page graduated from the in-development registry (lib/dev-pages.ts) on
 * 2026-11-04: instead of the shared `<InDevelopment>` notice it renders a real
 * landing with its own offer. Both routes render one component tree
 * (`omnichannel-landing.tsx`) and differ only by dictionary, so the pair cannot
 * drift in structure — the route picks a language, `omnichannelCopy(lang)`
 * returns its strings, `OmnichannelLanding` renders them.
 *
 * All visible strings live here, not in JSX — including the mockup data and
 * button labels (docs/ui/RULES.md §1 caps button text at two words, so the
 * price never becomes a button: CTA is «Запустить пилот» / "Start pilot" and
 * $5,000 stands in the note and in the pricing section).
 *
 * Positioning: the product is an omnichannel support-and-sales front — one
 * inbox for WhatsApp, Telegram and the website, answered by an AI agent that
 * qualifies leads and hands only purchase-ready requests to the reps. Prices
 * follow the Agent OS canon (components/agent-os/copy.ts and the Revenue Engine
 * landing): pilot $5,000, full implementation from $15,000, so the mid-market
 * ladder does not show two different numbers.
 *
 * The WhatsApp channel is part of the *implementation* scope sold here — the
 * custom build connects the channels — and is not a claim about the concierge
 * widget, which still marks WhatsApp as in development on /concierge. The
 * mockup is labelled as an illustration for the same reason.
 */

/** Язык страницы: у пары RU ↔ EN один компонент и один словарь. */
export type OmnichannelLang = 'ru' | 'en';

/** Иконка секции: имя, а не компонент, чтобы словарь оставался сериализуемым. */
export type OmnichannelIcon = 'clock' | 'inbox' | 'wallet' | 'plug' | 'book' | 'send';

/** Тон маркера канала в мокапе: только токены agentos-*, без брендовых цветов. */
export type OmnichannelTone = 'violet' | 'cyan' | 'up';

export interface OmnichannelCta {
  label: string;
  href: string;
}

/** Карточка проблемы: боль → чем она оборачивается. */
export interface OmnichannelProblemCard {
  icon: OmnichannelIcon;
  title: string;
  text: string;
  /** Короткий факт под текстом: что именно теряется. */
  metric: string;
}

/** Шаг решения: номер, иконка и одно предложение. */
export interface OmnichannelStep {
  step: string;
  icon: OmnichannelIcon;
  title: string;
  text: string;
}

/** Тариф: пилот продаётся отдельно от полного внедрения. */
export interface OmnichannelPlan {
  title: string;
  pricePrefix: string;
  price: string;
  text: string;
  features: readonly string[];
  cta: OmnichannelCta;
  /** Пилот — рекомендуемый вход: рамка темнее, как в прайсе Revenue Engine. */
  featured?: boolean;
}

/**
 * Канал во «Входящих» мокапа. `meta` — счётчик непрочитанных: это подпись
 * интерфейса, а не телеметрия клиента.
 */
export interface OmnichannelChannel {
  name: string;
  meta: string;
  tone: OmnichannelTone;
}

/**
 * Одно сообщение в диалоге мокапа. `speed` есть только у ответов агента: он
 * показывает «отвечает сразу», а не измеренную скорость.
 */
export interface OmnichannelMessage {
  from: 'client' | 'ai';
  channel: string;
  text: string;
  time: string;
  speed?: string;
}

/**
 * Данные мокапа в hero. Живут в словаре по тому же правилу, что и остальные
 * строки: RU ↔ EN не расходятся, а сам мокап остаётся продуктовым скриншотом
 * с переведёнными подписями (role="img" + подпись «иллюстрация»).
 */
export interface OmnichannelVisual {
  /** Текст для скринридера: весь мокап — один role="img". */
  sr: string;
  product: string;
  plane: string;
  live: string;
  time: string;
  /** Заголовок левой колонки: все каналы в одном входящем. */
  inboxTitle: string;
  inboxCount: string;
  channels: readonly OmnichannelChannel[];
  /** Заголовок правой колонки: активный диалог и кто отвечает. */
  threadTitle: string;
  threadMeta: string;
  messages: readonly OmnichannelMessage[];
  toast: { title: string; meta: string };
  caption: string;
}

export interface OmnichannelCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    titleLead: string;
    titleRest: string;
    subtext: string;
    cta: OmnichannelCta;
    note: string;
    proof: readonly string[];
  };
  visual: OmnichannelVisual;
  problem: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly OmnichannelProblemCard[];
  };
  solution: {
    index: string;
    label: string;
    title: string;
    lead: string;
    steps: readonly OmnichannelStep[];
  };
  pricing: {
    index: string;
    label: string;
    title: string;
    lead: string;
    plans: readonly OmnichannelPlan[];
    note: string;
  };
  finalCta: {
    eyebrow: string;
    title: string;
    subtext: string;
    cta: OmnichannelCta;
    meta: readonly string[];
  };
}

const RU: OmnichannelCopy = {
  meta: {
    title: 'Омниканальный ИИ — переписки без потерь',
    description:
      'Омниканальный ИИ объединяет WhatsApp, Telegram и сайт в один inbox: отвечает за 3 секунды 24/7, квалифицирует лиды и передаёт менеджерам готовые к покупке заявки. Пилот — $5,000, полное внедрение — от $15,000.',
  },

  hero: {
    badge: 'Омниканальный ИИ',
    titleLead: 'Перестаньте терять клиентов',
    titleRest: 'в переписках.',
    subtext:
      'Омниканальный ИИ объединяет WhatsApp, Telegram и ваш сайт в единую систему. Отвечает за 3 секунды 24/7, квалифицирует лиды и передаёт менеджерам только готовые к покупке заявки.',
    cta: {
      label: 'Запустить пилот',
      href: TELEGRAM,
    },
    note: 'Пилот: 1 месяц, 1 канал. $5,000, фиксированный скоуп.',
    proof: ['Ответ за 3 секунды', 'Один inbox', 'Лиды в CRM'],
  },

  visual: {
    sr: 'Мокап Omnichannel AI: входящие из WhatsApp, Telegram и с сайта сведены в один inbox; ИИ отвечает за 3 секунды; уведомление «Новый лид квалифицирован и передан в CRM».',
    product: 'Omnichannel AI',
    plane: 'INBOX',
    live: 'live',
    time: '21:18',
    inboxTitle: 'Входящие',
    inboxCount: '9',
    channels: [
      { name: 'WhatsApp', meta: '4', tone: 'violet' },
      { name: 'Telegram', meta: '3', tone: 'cyan' },
      { name: 'Сайт', meta: '2', tone: 'up' },
    ],
    threadTitle: 'Диалог',
    threadMeta: 'ИИ · 3 сек',
    messages: [
      {
        from: 'client',
        channel: 'WhatsApp',
        text: 'Здравствуйте! Сколько стоит внедрение для трёх менеджеров?',
        time: '21:18',
      },
      {
        from: 'ai',
        channel: 'ИИ',
        text: 'Добрый вечер! Для команды до пяти человек — пилот $5,000: один канал, один месяц. Расскажу детали?',
        time: '21:18',
        speed: '3 сек',
      },
      {
        from: 'client',
        channel: 'Telegram',
        text: 'Да, давайте. Успеет отвечать на все диалоги?',
        time: '21:18',
      },
      {
        from: 'ai',
        channel: 'ИИ',
        text: 'Отвечаю сразу и работаю 24/7. Передам заявку менеджеру в CRM или Telegram.',
        time: '21:19',
        speed: '2 сек',
      },
    ],
    toast: {
      title: 'Новый лид квалифицирован и передан в CRM',
      meta: 'Менеджер · Telegram · 21:19',
    },
    caption:
      'Иллюстрация интерфейса: диалоги из WhatsApp, Telegram и с сайта сведены в один inbox, отвечает ИИ. Не телеметрия клиента.',
  },

  problem: {
    index: '01',
    label: 'Проблема',
    title: 'Клиент уходит туда, где ответили первым.',
    lead: 'Пока менеджер переключается между чатами, клиент уже пишет конкуренту. Чем больше каналов, тем дороже держать ответ быстрым.',
    cards: [
      {
        icon: 'clock',
        title: 'Медленные ответы',
        text: 'Клиент ждёт ответа в чате, а в это время уже пишет конкуренту. Квалификация теряется в очереди сообщений, и заявка остывает до того, как её увидят.',
        metric: 'Первый ответ за 3 секунды',
      },
      {
        icon: 'inbox',
        title: 'Разрозненные каналы',
        text: 'WhatsApp, Telegram и сайт живут в разных окнах: менеджер физически не видит, где какой диалог, и теряет заявки между вкладками.',
        metric: 'Один inbox на все каналы',
      },
      {
        icon: 'wallet',
        title: 'Высокая стоимость поддержки',
        text: 'Чтобы закрыть поток переписок, приходится нанимать десять операторов вместо двух: фонд оплаты труда растёт быстрее выручки.',
        metric: '2 оператора вместо 10',
      },
    ],
  },

  solution: {
    index: '02',
    label: 'Как это работает',
    title: 'От первого сообщения до готового лида.',
    lead: 'Три шага: подключить каналы, обучить агента на ваших данных и передать горячие заявки менеджерам.',
    steps: [
      {
        step: '01',
        icon: 'plug',
        title: 'Подключение',
        text: 'Подключаем WhatsApp, Telegram и чат на сайте к одному контуру: все диалоги сходятся в общий inbox, и ни один канал не остаётся в стороне.',
      },
      {
        step: '02',
        icon: 'book',
        title: 'Обучение',
        text: 'Агент учится на вашей базе знаний — прайс, сценарии, скрипты и ответы поддержки — и отвечает в тон бренда, а не шаблоном.',
      },
      {
        step: '03',
        icon: 'send',
        title: 'Передача',
        text: 'Квалифицированный лид с контекстом уходит менеджеру в CRM или Telegram: в работу попадают только готовые к покупке заявки.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Тарифы',
    title: 'Пилот за $5,000, внедрение — от $15,000.',
    lead: 'Фиксированный пилот: один месяц, один канал. Полное внедрение запускаем после замера результата.',
    plans: [
      {
        title: 'Пилот',
        pricePrefix: 'Пилот:',
        price: '$5,000',
        text: '1 месяц, 1 канал. Подключение канала, обучение на вашей базе и квалификация лидов.',
        features: ['1 канал', 'Обучение на базе знаний', 'Квалификация и передача в CRM'],
        cta: { label: 'Запустить пилот', href: TELEGRAM },
        featured: true,
      },
      {
        title: 'Полное внедрение',
        pricePrefix: 'Внедрение:',
        price: 'от $15,000',
        text: 'Все каналы, интеграции CRM и Telegram, панель диалогов.',
        features: ['Все каналы: WhatsApp, Telegram, сайт', 'Интеграции CRM и Telegram', 'Панель диалогов и поддержка'],
        cta: { label: 'Обсудить проект', href: TELEGRAM },
      },
    ],
    note: 'Пилот продаётся отдельно от внедрения: сначала результат, потом масштаб.',
  },

  finalCta: {
    eyebrow: 'Следующий шаг',
    title: 'Один канал. Один месяц. Ни одного потерянного диалога.',
    subtext:
      'Запустим пилот и покажем, сколько диалогов агент закрыл и сколько лидов дошло до менеджеров. Дальше — решение по полному внедрению.',
    cta: { label: 'Запустить пилот', href: TELEGRAM },
    meta: ['Пилот $5,000', '1 канал', '1 месяц'],
  },
};

const EN: OmnichannelCopy = {
  meta: {
    title: 'Omnichannel AI — no lost conversations',
    description:
      'Omnichannel AI unites WhatsApp, Telegram and your website in one inbox: it replies in 3 seconds, 24/7, qualifies leads and hands your reps purchase-ready requests. Pilot $5,000, full implementation from $15,000.',
  },

  hero: {
    badge: 'Omnichannel AI',
    titleLead: 'Stop losing customers',
    titleRest: 'in chats.',
    subtext:
      'Omnichannel AI unites WhatsApp, Telegram and your website into one system. It replies in 3 seconds, 24/7, qualifies leads and hands your reps only purchase-ready requests.',
    cta: {
      label: 'Start pilot',
      href: TELEGRAM,
    },
    note: 'Pilot: 1 month, 1 channel. $5,000, fixed scope.',
    proof: ['3-second replies', 'One inbox', 'Leads in the CRM'],
  },

  visual: {
    sr: 'Omnichannel AI mockup: WhatsApp, Telegram and website conversations in one inbox; the AI replies in 3 seconds; a notification says the new lead is qualified and handed to the CRM.',
    product: 'Omnichannel AI',
    plane: 'INBOX',
    live: 'live',
    time: '21:18',
    inboxTitle: 'Inbox',
    inboxCount: '9',
    channels: [
      { name: 'WhatsApp', meta: '4', tone: 'violet' },
      { name: 'Telegram', meta: '3', tone: 'cyan' },
      { name: 'Website', meta: '2', tone: 'up' },
    ],
    threadTitle: 'Conversation',
    threadMeta: 'AI · 3 sec',
    messages: [
      {
        from: 'client',
        channel: 'WhatsApp',
        text: 'Hi! How much does implementation cost for three reps?',
        time: '21:18',
      },
      {
        from: 'ai',
        channel: 'AI',
        text: 'Good evening! For a team of up to five — the $5,000 pilot: one channel, one month. Shall I walk you through it?',
        time: '21:18',
        speed: '3 sec',
      },
      {
        from: 'client',
        channel: 'Telegram',
        text: 'Yes please. Can it reply to every chat?',
        time: '21:18',
      },
      {
        from: 'ai',
        channel: 'AI',
        text: 'I reply instantly and work 24/7. I will hand the request to your rep in the CRM or Telegram.',
        time: '21:19',
        speed: '2 sec',
      },
    ],
    toast: {
      title: 'New lead qualified and handed to the CRM',
      meta: 'Rep · Telegram · 21:19',
    },
    caption:
      'Interface illustration: WhatsApp, Telegram and website conversations in one inbox, answered by AI. Not client telemetry.',
  },

  problem: {
    index: '01',
    label: 'Problem',
    title: 'Customers go where the reply comes first.',
    lead: 'While a rep switches between chats, the customer is already writing to a competitor. The more channels you run, the more a fast reply costs.',
    cards: [
      {
        icon: 'clock',
        title: 'Slow replies',
        text: 'A customer waits for an answer while already writing to a competitor. Qualification dies in the message queue, and the request cools down before anyone sees it.',
        metric: 'First reply in 3 seconds',
      },
      {
        icon: 'inbox',
        title: 'Scattered channels',
        text: 'WhatsApp, Telegram and the website live in separate windows: reps cannot see which chat is where and lose requests between tabs.',
        metric: 'One inbox for every channel',
      },
      {
        icon: 'wallet',
        title: 'High support cost',
        text: 'To carry the volume of conversations you hire ten operators instead of two: payroll grows faster than revenue.',
        metric: '2 operators instead of 10',
      },
    ],
  },

  solution: {
    index: '02',
    label: 'How it works',
    title: 'From the first message to a sales-ready lead.',
    lead: 'Three steps: connect the channels, train the agent on your data and hand the hot requests to your reps.',
    steps: [
      {
        step: '01',
        icon: 'plug',
        title: 'Connect',
        text: 'We connect WhatsApp, Telegram and the website chat into one loop: every conversation lands in a shared inbox and no channel is left behind.',
      },
      {
        step: '02',
        icon: 'book',
        title: 'Train',
        text: 'The agent learns from your knowledge base — pricing, scenarios, scripts and support answers — and replies in your brand voice, not a template.',
      },
      {
        step: '03',
        icon: 'send',
        title: 'Hand off',
        text: 'A qualified lead with context goes to the rep in the CRM or Telegram: only purchase-ready requests reach the team.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Pricing',
    title: 'Pilot at $5,000, implementation from $15,000.',
    lead: 'A fixed pilot: one month, one channel. Full implementation starts after measuring the result.',
    plans: [
      {
        title: 'Pilot',
        pricePrefix: 'Pilot:',
        price: '$5,000',
        text: '1 month, 1 channel. Channel connection, training on your knowledge base and lead qualification.',
        features: ['1 channel', 'Training on your knowledge base', 'Qualification and CRM handoff'],
        cta: { label: 'Start pilot', href: TELEGRAM },
        featured: true,
      },
      {
        title: 'Full implementation',
        pricePrefix: 'Implementation:',
        price: 'from $15,000',
        text: 'All channels, CRM and Telegram integrations, a conversation panel.',
        features: ['All channels: WhatsApp, Telegram, website', 'CRM and Telegram integrations', 'Conversation panel and support'],
        cta: { label: 'Discuss project', href: TELEGRAM },
      },
    ],
    note: 'The pilot is a separate purchase: result first, scale next.',
  },

  finalCta: {
    eyebrow: 'Next step',
    title: 'One channel. One month. Not a single lost conversation.',
    subtext:
      'We will run the pilot and show how many conversations the agent closed and how many leads reached your reps. Then you decide on full implementation.',
    cta: { label: 'Start pilot', href: TELEGRAM },
    meta: ['$5,000 pilot', '1 channel', '1 month'],
  },
};

export const OMNICHANNEL_COPY: Record<OmnichannelLang, OmnichannelCopy> = {
  ru: RU,
  en: EN,
};

export function omnichannelCopy(lang: OmnichannelLang): OmnichannelCopy {
  return OMNICHANNEL_COPY[lang];
}
