import { TELEGRAM } from '@/lib/header-nav';

/**
 * Copy for /enterprise-os (RU) and /en/enterprise-os (EN).
 *
 * Both routes render the same component tree and differ only by dictionary, so
 * the pair cannot drift: the route picks a language, `enterpriseOsCopy(lang)`
 * returns that language's strings, and `EnterpriseOsLanding` renders them.
 *
 * All visible strings live here, not in JSX. That includes the button labels:
 * «Обсудить проект» / "Discuss project" are the two-word CTA the rest of the
 * site already uses (docs/ui/RULES.md §1), so the page never invents its own.
 *
 * The product is the large-segment one from the offer ladder (data/offers.ts):
 * multi-agent network, HITL & security, dedicated SLA. The page is deliberately
 * short — it is the landing that the menu links to while the full enterprise
 * offer keeps living on /enterprise (Custom Architecture).
 */

/** Язык страницы: у пары /enterprise-os ↔ /en/enterprise-os один компонент. */
export type EnterpriseOsLang = 'ru' | 'en';

/** Иконка опоры: имя, а не компонент, чтобы словарь оставался сериализуемым. */
export type EnterpriseOsPillarIcon = 'network' | 'shield' | 'sla';

export interface EnterpriseOsCta {
  label: string;
  href: string;
}

export interface EnterpriseOsPillar {
  icon: EnterpriseOsPillarIcon;
  title: string;
  text: string;
  /** Короткий факт под текстом: что именно даёт опора. */
  metric: string;
}

export interface EnterpriseOsCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    titleLead: string;
    titleRest: string;
    subtext: string;
    cta: EnterpriseOsCta;
    proof: readonly string[];
    note: string;
  };
  pillars: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly EnterpriseOsPillar[];
  };
  finalCta: {
    eyebrow: string;
    title: string;
    subtext: string;
    cta: EnterpriseOsCta;
    meta: readonly string[];
  };
}

const RU: EnterpriseOsCopy = {
  meta: {
    title: 'Enterprise OS — мульти-агентная операционная система',
    description:
      'Enterprise OS для компаний от 100 сотрудников: мульти-агентные сети, HITL и безопасность, выделенный SLA. Контур, который выполняет работу, а не изображает её.',
  },

  hero: {
    badge: 'Enterprise OS',
    titleLead: 'Операционная система,',
    titleRest: 'а не набор инструментов.',
    subtext:
      'Мульти-агентная сеть выполняет работу в ваших системах: оркестратор декомпозирует цель, специализированные агенты действуют в рамках выданных прав, а человек подтверждает каждое необратимое действие.',
    cta: {
      label: 'Обсудить проект',
      href: TELEGRAM,
    },
    proof: ['Для компаний от 100 сотрудников', 'HITL на каждое действие', 'Выделенный SLA'],
    note: 'Платный discovery, фиксированный скоуп. Без бесплатных пилотов.',
  },

  pillars: {
    index: '01',
    label: 'Платформа',
    title: 'Три опоры Enterprise OS',
    lead: 'Сеть, контроль и ответственность — не три модуля, а один контур: агенты работают, человек решает, SLA фиксирует результат.',
    cards: [
      {
        icon: 'network',
        title: 'Мульти-агентные сети',
        text: 'Оркестратор декомпозирует цель и распределяет работу между специализированными агентами: продажи, финансы, QA и поддержка действуют в одном контуре.',
        metric: '4 агента · 1 оркестратор',
      },
      {
        icon: 'shield',
        title: 'HITL и безопасность',
        text: 'Необратимые действия останавливаются на подтверждение человеком: изолированные права, RLS и журнал аудита на каждое решение.',
        metric: 'Подтверждение на каждую запись',
      },
      {
        icon: 'sla',
        title: 'Выделенный SLA',
        text: 'Персональная команда внедрения, согласованные окна реакции и отчёт об эффекте — а не поддержка «по почте».',
        metric: 'Команда · окна реакции · отчёт',
      },
    ],
  },

  finalCta: {
    eyebrow: 'Следующий шаг',
    title: 'Принесите один процесс.',
    subtext:
      'Покажем, где уходят часы и что заберёт агентная сеть: discovery, архитектура и SLA с фиксированным скоупом.',
    cta: {
      label: 'Обсудить проект',
      href: TELEGRAM,
    },
    meta: ['Discovery', 'Архитектура', 'SLA'],
  },
};

const EN: EnterpriseOsCopy = {
  meta: {
    title: 'Enterprise OS — multi-agent operating system',
    description:
      'Enterprise OS for 100+ employee companies: multi-agent networks, HITL & security, and a dedicated SLA. An operating loop that does the work instead of describing it.',
  },

  hero: {
    badge: 'Enterprise OS',
    titleLead: 'An operating system,',
    titleRest: 'not another tool stack.',
    subtext:
      'A multi-agent network executes inside your systems: the orchestrator decomposes the goal, specialized agents act within scoped permissions, and a human approves every irreversible action.',
    cta: {
      label: 'Discuss project',
      href: TELEGRAM,
    },
    proof: ['For 100+ employee companies', 'HITL on every action', 'Dedicated SLA'],
    note: 'Paid discovery, fixed scope. No free pilots.',
  },

  pillars: {
    index: '01',
    label: 'Platform',
    title: 'Three pillars of Enterprise OS',
    lead: 'Network, control and accountability — not three modules but one loop: agents execute, humans decide, the SLA records the outcome.',
    cards: [
      {
        icon: 'network',
        title: 'Multi-agent networks',
        text: 'The orchestrator decomposes the goal and routes work across specialized agents: sales, finance, QA and support execute in one loop.',
        metric: '4 agents · 1 orchestrator',
      },
      {
        icon: 'shield',
        title: 'HITL & security',
        text: 'Irreversible actions pause for human approval: scoped permissions, RLS and an audit trail for every decision.',
        metric: 'Approval on every write',
      },
      {
        icon: 'sla',
        title: 'Dedicated SLA',
        text: 'A named implementation team, agreed response windows and an impact report — not support over email.',
        metric: 'Team · response windows · report',
      },
    ],
  },

  finalCta: {
    eyebrow: 'Next step',
    title: 'Bring one workflow.',
    subtext:
      'We will show where the hours go and what the agent network takes over: discovery, architecture and an SLA with fixed scope.',
    cta: {
      label: 'Discuss project',
      href: TELEGRAM,
    },
    meta: ['Discovery', 'Architecture', 'SLA'],
  },
};

export const ENTERPRISE_OS_COPY: Record<EnterpriseOsLang, EnterpriseOsCopy> = {
  ru: RU,
  en: EN,
};

export function enterpriseOsCopy(lang: EnterpriseOsLang): EnterpriseOsCopy {
  return ENTERPRISE_OS_COPY[lang];
}
