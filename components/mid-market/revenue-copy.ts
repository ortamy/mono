import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for /mid-market/growth-ai-team (RU) and /en/mid-market/growth-ai-team
 * (EN) — the «Движок выручки» / Revenue Engine landing.
 *
 * Both routes render one component tree (`revenue-landing.tsx`) and differ only
 * by dictionary, so the pair cannot drift: the route picks a language,
 * `revenueCopy(lang)` returns that language's strings, and `RevenueLanding`
 * renders them.
 *
 * All visible strings live here, not in JSX — including mockup labels and
 * button labels (docs/ui/RULES.md §1 caps button text at two words, so the
 * price never becomes the button: CTA is «Запустить пилот» / "Start pilot" and
 * $5,000 stands in the note and in the pricing section).
 *
 * Positioning (2026-11-04): the product is an inbound sales engine — an AI team
 * that qualifies leads, runs personalized follow-up and books only sales-ready
 * meetings into the reps' calendars. It is not the growth/content engine the old
 * in-development summary described; the menu label «Движок выручки» / Revenue
 * Engine is kept. Prices match /agent-os (`components/agent-os/copy.ts`:
 * pilot $5,000, full implementation from $15,000) and the mid tier of the offer
 * ladder (data/offers.ts), so the funnel does not show two different numbers.
 */

/** Язык страницы: у пары RU ↔ EN один компонент и один словарь. */
export type RevenueLang = 'ru' | 'en';

/** Иконка секции: имя, а не компонент, чтобы словарь оставался сериализуемым. */
export type RevenueIcon = 'clock' | 'timer' | 'wallet' | 'inbox' | 'send' | 'calendar';

export interface RevenueCta {
  label: string;
  href: string;
}

/** Карточка проблемы: боль → чем она оборачивается. */
export interface RevenueProblemCard {
  icon: RevenueIcon;
  title: string;
  text: string;
  /** Короткий факт под текстом: что именно теряется. */
  metric: string;
}

/** Шаг решения: номер, иконка и одно предложение. */
export interface RevenueStep {
  step: string;
  icon: RevenueIcon;
  title: string;
  text: string;
}

/** Тариф: пилот продаётся отдельно от полного внедрения. */
export interface RevenuePlan {
  title: string;
  pricePrefix: string;
  price: string;
  text: string;
  features: readonly string[];
  cta: RevenueCta;
  /** Пилот — рекомендуемый вход: рамка темнее, как средняя карточка прайса. */
  featured?: boolean;
}

/** Лид в мокапе воронки. Подписи — иллюстрация интерфейса, не телеметрия. */
export interface RevenueVisualLead {
  name: string;
  company: string;
  tag: string;
  score: string;
}

export interface RevenueVisualColumn {
  title: string;
  count: string;
}

/**
 * Данные мокапа в hero. Живут в словаре по тому же правилу, что и остальные
 * строки: RU ↔ EN не расходятся, а сам мокап остаётся продуктовым скриншотом
 * с переведёнными подписями (role="img" + подпись «иллюстрация»).
 */
export interface RevenueVisual {
  /** Текст для скринридера: весь мокап — один role="img". */
  sr: string;
  product: string;
  plane: string;
  live: string;
  time: string;
  columns: readonly RevenueVisualColumn[];
  leads: readonly RevenueVisualLead[];
  toast: { title: string; meta: string };
  caption: string;
}

export interface RevenueCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    titleLead: string;
    titleRest: string;
    subtext: string;
    cta: RevenueCta;
    note: string;
    proof: readonly string[];
  };
  visual: RevenueVisual;
  problem: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly RevenueProblemCard[];
  };
  solution: {
    index: string;
    label: string;
    title: string;
    lead: string;
    steps: readonly RevenueStep[];
  };
  pricing: {
    index: string;
    label: string;
    title: string;
    lead: string;
    plans: readonly RevenuePlan[];
    note: string;
  };
  finalCta: {
    eyebrow: string;
    title: string;
    subtext: string;
    cta: RevenueCta;
    meta: readonly string[];
  };
}

const RU: RevenueCopy = {
  meta: {
    title: 'Движок выручки — ИИ-команда продаж',
    description:
      'ИИ-команда сама квалифицирует входящие лиды, делает персонализированный фоллоу-ап и записывает только готовые к покупке встречи в календарь ваших менеджеров. Пилот — $5,000, полное внедрение — от $15,000.',
  },

  hero: {
    badge: 'Движок выручки',
    titleLead: 'Замените холодные звонки',
    titleRest: 'автономным движком продаж.',
    subtext:
      'ИИ-команда сама квалифицирует входящие лиды, делает персонализированный фоллоу-ап и записывает только готовые к покупке встречи в календарь ваших менеджеров.',
    cta: {
      label: 'Запустить пилот',
      href: TELEGRAM,
    },
    note: 'Пилот: 1 месяц, 1 воронка. $5,000, фиксированный скоуп.',
    proof: ['Входящие лиды 24/7', 'Фоллоу-ап без задержек', 'Только готовые встречи'],
  },

  visual: {
    sr: 'Мокап воронки Revenue Engine: 12 лидов квалифицированы ИИ, 4 встречи назначены; уведомление «Новая встреча синхронизирована с CRM».',
    product: 'Revenue Engine',
    plane: 'PIPELINE',
    live: 'live',
    time: '09:41',
    columns: [
      { title: 'Квалифицирован ИИ', count: '12' },
      { title: 'Встреча назначена', count: '4' },
    ],
    leads: [
      { name: 'Анна К.', company: 'B2B SaaS · 120 человек', tag: 'Запросила демо', score: '92' },
      { name: 'Отель «Приморье»', company: 'Гостеприимство', tag: 'Нужна интеграция с CRM', score: '81' },
      { name: 'Давид М.', company: 'Агентство · 40 человек', tag: 'Готов на встречу в чт', score: '74' },
    ],
    toast: {
      title: 'Новая встреча синхронизирована с CRM',
      meta: 'Календарь менеджера · 15:40',
    },
    caption:
      'Иллюстрация интерфейса: лиды проходят стадии «Квалифицирован ИИ» и «Встреча назначена». Не телеметрия клиента.',
  },

  problem: {
    index: '01',
    label: 'Проблема',
    title: 'Холодные звонки съедают маржу.',
    lead: 'Менеджеры тратят день на лиды, которые никогда не купят, а сделки теряются в очереди на фоллоу-ап.',
    cards: [
      {
        icon: 'clock',
        title: 'Менеджеры тратят время на плохие лиды',
        text: 'Квалификация происходит на звонке, а не до него: менеджер узнаёт, что лид нецелевой, уже потратив час.',
        metric: 'Квалификация до звонка',
      },
      {
        icon: 'timer',
        title: 'Медленный фоллоу-ап теряет сделки',
        text: 'Пока лид ждёт ответа, он уже пишет конкуренту. Очередь ответов растёт быстрее, чем штат.',
        metric: 'Ответ без очереди',
      },
      {
        icon: 'wallet',
        title: 'Высокая стоимость привлечения',
        text: 'Каждый лид оплачен рекламой, но конвертируется вручную: стоимость сделки растёт вместе с потоком.',
        metric: 'Тот же поток, меньше ручной работы',
      },
    ],
  },

  solution: {
    index: '02',
    label: 'Как это работает',
    title: 'От входящего лида до встречи в календаре.',
    lead: 'Агенты работают внутри вашей воронки: приём, квалификация, фоллоу-ап и передача менеджеру.',
    steps: [
      {
        step: '01',
        icon: 'inbox',
        title: 'Приём и квалификация',
        text: 'Агент принимает лид из формы, чата или почты и задаёт вопросы по вашему ICP, отсекая нецелевые до звонка.',
      },
      {
        step: '02',
        icon: 'send',
        title: 'Персональный фоллоу-ап',
        text: 'Каждый ответ — по контексту лида: кейс под отрасль, цена и следующий шаг. Без шаблонной рассылки.',
      },
      {
        step: '03',
        icon: 'calendar',
        title: 'Передача в CRM и календарь',
        text: 'Готовая встреча с контекстом уходит в CRM и календарь менеджера — в работе остаются тёплые сделки.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Тарифы',
    title: 'Пилот за $5,000, внедрение — от $15,000.',
    lead: 'Фиксированная цена пилота: один месяц, одна воронка. Внедрение запускаем после замера результата.',
    plans: [
      {
        title: 'Пилот',
        pricePrefix: 'Пилот:',
        price: '$5,000',
        text: '1 месяц, 1 воронка. Квалификация, фоллоу-ап и встречи в календаре.',
        features: ['1 воронка', 'Квалификация и фоллоу-ап', 'Встречи в календаре менеджеров'],
        cta: { label: 'Запустить пилот', href: TELEGRAM },
        featured: true,
      },
      {
        title: 'Полное внедрение',
        pricePrefix: 'Внедрение:',
        price: 'от $15,000',
        text: 'Все воронки, интеграции CRM и календаря, панель управления.',
        features: ['Все воронки', 'Интеграции CRM и календаря', 'Панель и поддержка'],
        cta: { label: 'Обсудить проект', href: TELEGRAM },
      },
    ],
    note: 'Пилот продаётся отдельно от внедрения: сначала результат, потом масштаб.',
  },

  finalCta: {
    eyebrow: 'Следующий шаг',
    title: 'Одна воронка. Один месяц. Встречи в календаре.',
    subtext:
      'Запустим пилот и покажем, сколько встреч приносят агенты. Дальше — решение по полному внедрению.',
    cta: { label: 'Запустить пилот', href: TELEGRAM },
    meta: ['Пилот $5,000', '1 воронка', '1 месяц'],
  },
};

const EN: RevenueCopy = {
  meta: {
    title: 'Revenue Engine — an AI sales team',
    description:
      'An AI team qualifies inbound leads, runs personalized follow-up and books only sales-ready meetings into your reps’ calendars. Pilot $5,000, full implementation from $15,000.',
  },

  hero: {
    badge: 'Revenue Engine',
    titleLead: 'Replace cold calls',
    titleRest: 'with an autonomous revenue engine.',
    subtext:
      'An AI team qualifies inbound leads on its own, runs personalized follow-up and books only sales-ready meetings into your reps’ calendars.',
    cta: {
      label: 'Start pilot',
      href: TELEGRAM,
    },
    note: 'Pilot: 1 month, 1 funnel. $5,000, fixed scope.',
    proof: ['Inbound leads 24/7', 'Follow-up without delays', 'Sales-ready meetings only'],
  },

  visual: {
    sr: 'Revenue Engine pipeline mockup: 12 leads AI-qualified, 4 meetings booked; a notification says the new meeting is synced to the CRM.',
    product: 'Revenue Engine',
    plane: 'PIPELINE',
    live: 'live',
    time: '09:41',
    columns: [
      { title: 'AI Qualified', count: '12' },
      { title: 'Meeting Booked', count: '4' },
    ],
    leads: [
      { name: 'Anna K.', company: 'B2B SaaS · 120 seats', tag: 'Requested a demo', score: '92' },
      { name: 'Primorye Hotel', company: 'Hospitality', tag: 'Needs CRM integration', score: '81' },
      { name: 'David M.', company: 'Agency · 40 people', tag: 'Free on Thursday', score: '74' },
    ],
    toast: {
      title: 'New meeting synced to CRM',
      meta: 'Rep calendar · 15:40',
    },
    caption:
      'Interface illustration: leads move from AI Qualified to Meeting Booked. Not client telemetry.',
  },

  problem: {
    index: '01',
    label: 'Problem',
    title: 'Cold calls eat your margin.',
    lead: 'Reps spend the day on leads that will never buy, while deals die in the follow-up queue.',
    cards: [
      {
        icon: 'clock',
        title: 'Reps waste time on bad leads',
        text: 'Qualification happens on the call, not before it: reps discover a lead is a dead end after an hour of work.',
        metric: 'Qualified before the call',
      },
      {
        icon: 'timer',
        title: 'Slow follow-ups lose deals',
        text: 'While a lead waits, they are already talking to a competitor. The reply queue grows faster than the team.',
        metric: 'No reply queue',
      },
      {
        icon: 'wallet',
        title: 'High cost per acquisition',
        text: 'Every lead is paid for, yet converted by hand: cost per deal grows with the volume.',
        metric: 'Same volume, less manual work',
      },
    ],
  },

  solution: {
    index: '02',
    label: 'How it works',
    title: 'From an inbound lead to a booked meeting.',
    lead: 'Agents work inside your funnel: capture, qualification, follow-up and a clean handoff to your reps.',
    steps: [
      {
        step: '01',
        icon: 'inbox',
        title: 'Capture and qualify',
        text: 'The agent picks up a lead from a form, chat or email and asks ICP questions, filtering dead ends before the call.',
      },
      {
        step: '02',
        icon: 'send',
        title: 'Personalized outreach',
        text: 'Every reply follows the lead’s context: an industry case, pricing and the next step. No template blast.',
      },
      {
        step: '03',
        icon: 'calendar',
        title: 'Handoff to CRM and calendar',
        text: 'A sales-ready meeting with context lands in the CRM and the rep’s calendar — only warm deals stay in play.',
      },
    ],
  },

  pricing: {
    index: '03',
    label: 'Pricing',
    title: 'Pilot at $5,000, implementation from $15,000.',
    lead: 'A fixed pilot price: one month, one funnel. Implementation starts after measuring the result.',
    plans: [
      {
        title: 'Pilot',
        pricePrefix: 'Pilot:',
        price: '$5,000',
        text: '1 month, 1 funnel. Qualification, follow-up and meetings in the calendar.',
        features: ['1 funnel', 'Qualification and follow-up', 'Meetings in reps’ calendars'],
        cta: { label: 'Start pilot', href: TELEGRAM },
        featured: true,
      },
      {
        title: 'Full implementation',
        pricePrefix: 'Implementation:',
        price: 'from $15,000',
        text: 'All funnels, CRM and calendar integrations, a control panel.',
        features: ['All funnels', 'CRM and calendar integrations', 'Dashboard and support'],
        cta: { label: 'Discuss project', href: TELEGRAM },
      },
    ],
    note: 'The pilot is a separate purchase: result first, scale next.',
  },

  finalCta: {
    eyebrow: 'Next step',
    title: 'One funnel. One month. Meetings on the calendar.',
    subtext:
      'We will run the pilot and show how many meetings the agents bring in. Then you decide on full implementation.',
    cta: { label: 'Start pilot', href: TELEGRAM },
    meta: ['$5,000 pilot', '1 funnel', '1 month'],
  },
};

export const REVENUE_COPY: Record<RevenueLang, RevenueCopy> = {
  ru: RU,
  en: EN,
};

export function revenueCopy(lang: RevenueLang): RevenueCopy {
  return REVENUE_COPY[lang];
}
