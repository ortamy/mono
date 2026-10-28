/**
 * Пакеты внедрения AI-агентов: один каталог для /agents и /en/agents.
 * Цены только «от» — точный чек после созвона.
 */
import type { AgentsLang } from '@/lib/locale';

/** Единый диапазон оффера: JSON-LD, OG и /agents читают отсюда, не из строк. */
export const AGENT_PRICE_RANGE = {
  currency: 'RUB',
  lowPrice: '50000',
  highPrice: '350000',
  offerCount: '4',
  ogLine: 'Пилот от 50 000 ₽ · стандарт от 150 000 ₽ · enterprise от 350 000 ₽',
} as const;

export interface AgentPackage {
  id: 'pilot' | 'standard' | 'enterprise' | 'support';
  title: string;
  price: string;
  /** Срок внедрения; у ретейнера может отсутствовать. */
  term?: string;
  points: string[];
  cta: string;
  featured?: boolean;
  badge?: string;
}

/**
 * Тариф подписки на AI-консьержа (mini-SaaS), а не пакет внедрения: их читают
 * главная и /product. `free_messages` — сколько сообщений тариф даёт бесплатно,
 * без карты, до первого платежа. Пока это единственное место, где живёт лимит:
 * из него собираются и промо-блок на сайте, и прогресс-бар в кабинете.
 *
 * Цены — в USD: продукт продаётся на западный рынок (US/EU), поэтому лари здесь
 * быть не должно. Символ валюты уже в `price`, `term` — только период.
 */
export interface WidgetPlan {
  id: 'start' | 'growth' | 'enterprise';
  title: string;
  /** Цена с символом валюты: лендинг печатает её крупно, период — в term. */
  price: string;
  term: string;
  desc: string;
  free_messages?: number;
  features: string[];
  cta: { label: string; href: string };
  popular?: boolean;
}

export const WIDGET_PLANS: WidgetPlan[] = [
  {
    id: 'start',
    title: 'Старт',
    price: '$49',
    term: '/ месяц',
    desc: 'Для одного сайта и первых заявок.',
    // Freemium: 200 сообщений без карты — дальше «Подключите тариф».
    free_messages: 200,
    features: [
      '1 сайт',
      '200 диалогов в месяц',
      'Базовая база знаний',
      'Заявки в Telegram',
      'Поддержка по email',
    ],
    cta: { label: 'Начать', href: '/demo/dental-house/' },
  },
  {
    id: 'growth',
    title: 'Рост',
    price: '$99',
    term: '/ месяц',
    desc: 'Для бизнеса с потоком обращений.',
    features: [
      'Безлимит диалогов',
      'ICS-календарь',
      'Вебхуки',
      'Приоритетная поддержка',
    ],
    cta: { label: 'Начать', href: '/demo/dental-house/' },
    popular: true,
  },
  {
    id: 'enterprise',
    title: 'Премиум',
    price: '$199',
    term: '/ месяц',
    desc: 'Для сетей и команд с SLA.',
    features: [
      'White-label',
      'Кастомные интеграции',
      'Безлимит диалогов',
      'SLA',
    ],
    cta: { label: 'Связаться', href: '/contact' },
  },
];

const START_PLAN = WIDGET_PLANS.find((plan) => plan.id === 'start');

/**
 * Бесплатный лимит сообщений. Выводится из тарифа «Старт», а не дублируется:
 * кабинет, промо-блок и тесты обязаны показывать одну и ту же цифру.
 */
export const FREE_TRIAL_MESSAGES = START_PLAN?.free_messages ?? 0;

/**
 * Английский каталог подписки для /en/concierge и /en/pricing.
 *
 * Отдельный массив, а не перевод WIDGET_PLANS на месте: русский каталог читают
 * кабинет, промо-блок и тесты, и подмешивать в него английские подписи нельзя.
 * Продукт один, поэтому цены те же ($49 / $99 / $199), а лимит бесплатных
 * диалогов берётся из FREE_TRIAL_MESSAGES — цифра не может разъехаться с
 * русской версией.
 *
 * CTA ведут в /register (бесплатный старт) и /en/contact (ручная активация
 * тарифа): английского кабинета и самостоятельного checkout пока нет, поэтому
 * обе страницы описывают оплату счётом, а не оплату картой на сайте.
 */
export const WIDGET_PLANS_EN: WidgetPlan[] = [
  {
    id: 'start',
    title: 'Start',
    price: '$49',
    term: '/ month',
    desc: 'For one website and the first leads.',
    free_messages: FREE_TRIAL_MESSAGES,
    features: [
      '1 website',
      '200 dialogues per month',
      'Basic knowledge base',
      'Leads to Telegram',
      'Email support',
    ],
    cta: { label: 'Start free', href: '/register' },
  },
  {
    id: 'growth',
    title: 'Growth',
    price: '$99',
    term: '/ month',
    desc: 'For a business with a steady flow of requests.',
    features: [
      'Unlimited dialogues',
      'ICS calendar',
      'Webhooks',
      'Priority support',
    ],
    cta: { label: 'Start free', href: '/register' },
    popular: true,
  },
  {
    id: 'enterprise',
    title: 'Premium',
    price: '$199',
    term: '/ month',
    desc: 'For chains and teams with an SLA.',
    features: [
      'White-label',
      'Custom integrations',
      'Unlimited dialogues',
      'SLA',
    ],
    cta: { label: 'Contact us', href: '/en/contact' },
  },
];

/** Копия freemium-блока: рядом с лимитом, чтобы текст и цифра не разъезжались. */
export const FREEMIUM_COPY = {
  eyebrow: 'Freemium',
  title: `Попробуйте бесплатно: ${FREE_TRIAL_MESSAGES} бесплатных сообщений, без карты`,
  lead: 'Зарегистрируйтесь и проверьте консьержа на живых вопросах. Платить начинаете только после лимита — он виден в кабинете.',
  bullet: `${FREE_TRIAL_MESSAGES} бесплатных сообщений, без карты`,
  dashboardHint: 'Лимит и остаток видны в кабинете: «Обзор → Бесплатные сообщения».',
  cta: { label: 'Начать бесплатно', href: '/dashboard/' },
  exhausted: 'Подключите тариф',
} as const;

export const AGENT_PACKAGES: Record<AgentsLang, AgentPackage[]> = {
  ru: [
    {
      id: 'pilot',
      title: 'Пилот',
      price: 'от 50 000 ₽',
      term: '5–7 дней',
      points: [
        'Аудит базы знаний',
        'Сборка RAG-бота на Dify',
        'Тест на 50 вопросах',
        'Отчет с метриками',
      ],
      cta: 'Запустить пилот',
    },
    {
      id: 'standard',
      title: 'Стандарт',
      price: 'от 150 000 ₽',
      term: '2–3 недели',
      points: [
        'Все из «Пилот»',
        'Интеграция с 1С/CRM/Telegram',
        'Настройка Jev (Rerank + Gate)',
        'Кастомный интерфейс (если нужен)',
        'Запуск и обучение',
      ],
      cta: 'Обсудить проект',
      featured: true,
      badge: 'Популярный',
    },
    {
      id: 'enterprise',
      title: 'Enterprise',
      price: 'от 350 000 ₽',
      term: '4–6 недель',
      points: [
        'Все из «Стандарт»',
        'Мульти-агентная система',
        'Строгий контроль правил (Parlant) и защита от галлюцинаций',
        'Сложные интеграции (SAP, кастомные API)',
        'SLA и мониторинг',
        'Обучение команды',
      ],
      cta: 'Обсудить задачу',
    },
    {
      id: 'support',
      title: 'Поддержка',
      price: 'от 30 000 ₽/мес',
      points: [
        'Мониторинг качества',
        'Обновление базы знаний',
        'Добавление 1–2 сценариев в месяц',
        'Отчет по метрикам',
      ],
      cta: 'Подключить поддержку',
    },
  ],
  en: [
    {
      id: 'pilot',
      title: 'Pilot',
      price: 'from $600',
      term: '5–7 days',
      points: [
        'Knowledge-base audit',
        'RAG bot on Dify',
        'Test on 50 questions',
        'Report with metrics',
      ],
      cta: 'Start pilot',
    },
    {
      id: 'standard',
      title: 'Standard',
      price: 'from $1,800',
      term: '2–3 weeks',
      points: [
        'Everything in Pilot',
        '1C / CRM / Telegram integration',
        'Jev setup (Rerank + Gate)',
        'Custom UI if needed',
        'Launch and training',
      ],
      cta: 'Contact us',
      featured: true,
      badge: 'Popular',
    },
    {
      id: 'enterprise',
      title: 'Enterprise',
      price: 'from $4,000',
      term: '4–6 weeks',
      points: [
        'Everything in Standard',
        'Multi-agent system',
        'Strict rule enforcement (Parlant) and hallucination protection',
        'Complex integrations (SAP, custom APIs)',
        'SLA and monitoring',
        'Team training',
      ],
      cta: 'Contact us',
    },
    {
      id: 'support',
      title: 'Support',
      price: 'from $400/mo',
      points: [
        'Quality monitoring',
        'Knowledge-base updates',
        '1–2 new scenarios per month',
        'Metrics report',
      ],
      cta: 'Add support',
    },
  ],
};

export const AGENT_PRICING_COPY: Record<AgentsLang, { eyebrow: string; title: string; lead: string; termLabel: string }> = {
  ru: {
    eyebrow: 'Пакеты внедрения',
    title: 'Сколько стоит внедрение',
    lead: 'Цены стартовые: точный чек фиксирую после 15-минутного созвона, чтобы не гадать по чужому ТЗ.',
    termLabel: 'Срок',
  },
  en: {
    eyebrow: 'Pricing',
    title: 'Implementation packages',
    lead: 'Starting prices: the exact quote comes after a 15-minute call, so we do not guess from someone else’s brief.',
    termLabel: 'Timeline',
  },
};

export const AGENT_PRICING_FAQ: Record<AgentsLang, { q: string; a: string }> = {
  ru: {
    q: 'Сколько стоит внедрение?',
    a: 'Стоимость зависит от сложности. Пилот — от 50 000 ₽, стандартный проект — от 150 000 ₽, enterprise — от 350 000 ₽. Точную цену скажу после 15-минутного созвона, чтобы не гадать.',
  },
  en: {
    q: 'How much does implementation cost?',
    a: 'It depends on complexity. Pilot — from $600, a standard project — from $1,800, enterprise — from $4,000. I give an exact quote after a 15-minute call instead of guessing.',
  },
};

export function getAgentPackages(lang: AgentsLang = 'ru'): AgentPackage[] {
  return AGENT_PACKAGES[lang];
}
