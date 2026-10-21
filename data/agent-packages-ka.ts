/**
 * Packages for AI agent integration: single catalog for /agents and /en/agents.
 * Prices are 'from' only - exact quote after call.
 */
/* translators: do not modify the structure, only translate the text fields */
import type { AgentsLang } from '@/lib/locale';

/* translators: do not modify the structure, only translate the text fields */
export const AGENT_PRICE_RANGE = {
  currency: 'RUB',
  lowPrice: '50000',
  highPrice: '350000',
  offerCount: '4',
  ogLine: 'Пилот от 50 000 ₽ · стандарт от 150 000 ₽ · enterprise от 350 000 ₽',
} as const;

/* translators: do not modify the structure, only translate the text fields */
export interface AgentPackage {
  id: 'pilot' | 'standard' | 'enterprise' | 'support';
  title: string;
  price: string;
  /* translators: do not modify the structure, only translate the text fields */
  term?: string;
  points: string[];
  cta: string;
  featured?: boolean;
  badge?: string;
}

/* translators: do not modify the structure, only translate the text fields */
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
      cta: 'Start a pilot',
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
      cta: 'Discuss the project',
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
        'Complex integrations (SAP, custom APIs)',
        'SLA and monitoring',
        'Team training',
      ],
      cta: 'Discuss the task',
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

/* translators: do not modify the structure, only translate the text fields */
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

/* translators: do not modify the structure, only translate the text fields */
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