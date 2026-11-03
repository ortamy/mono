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

/**
 * Данные корпоративного мокапа в hero. Лежат в словаре, а не в JSX, по тому же
 * правилу, что и остальные строки страницы: RU ↔ EN не расходятся, а мокап
 * остаётся «продуктовым скриншотом» с переведёнными подписями.
 */
export interface EnterpriseOsVisual {
  /** Текст для скринридера: весь мокап — один role="img". */
  sr: string;
  product: string;
  plane: string;
  live: string;
  time: string;
  fleet: { label: string; value: string; note: string };
  security: { label: string; value: string; note: string; checks: readonly string[] };
  cost: { label: string; value: string; note: string };
  sla: { label: string; value: string; note: string };
  queue: { label: string; value: string; note: string };
  stats: readonly { label: string; value: string }[];
  caption: string;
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
  visual: EnterpriseOsVisual;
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
      'Enterprise OS для компаний от 100 сотрудников: автономная сеть ИИ-агентов, нулевой риск и комплаенс, SLA 99,99%. Меньше операционных расходов — полный контроль.',
  },

  hero: {
    badge: 'Enterprise OS',
    titleLead: 'Операционная система,',
    titleRest: 'а не набор инструментов.',
    subtext:
      'Разверните автономную сеть ИИ-агентов с гарантией безопасности и SLA уровня Enterprise. Сократите операционные расходы, сохранив полный контроль.',
    cta: {
      label: 'Обсудить проект',
      href: TELEGRAM,
    },
    proof: ['Для компаний от 100 сотрудников', 'Нулевой риск и комплаенс', 'SLA 99,99%'],
    note: 'Платный discovery, фиксированный скоуп. Без бесплатных пилотов.',
  },

  visual: {
    sr: 'Мокап панели руководителя Enterprise OS: 142 активных агента, 100% комплаенс, экономия $124 500 в месяц, SLA 99,99% и ноль блокеров в очереди действий.',
    product: 'Enterprise OS',
    plane: 'C-SUITE',
    live: 'live',
    time: '09:41',
    fleet: {
      label: 'Парк агентов',
      value: '142 активных',
      note: '6 регионов · 24/7',
    },
    security: {
      label: 'Безопасность и аудит',
      value: '100% комплаенс',
      note: 'SOC 2 · SSO · журнал аудита',
      checks: ['SOC 2 Type II', 'SSO / SCIM', 'append-only audit'],
    },
    cost: {
      label: 'Экономия операционных расходов',
      value: '$124 500 / мес',
      note: '+18,4% к прошлому кварталу',
    },
    sla: {
      label: 'SLA',
      value: '99,99% uptime',
      note: 'окно реакции 15 мин',
    },
    queue: {
      label: 'Очередь действий',
      value: '0 блокеров',
      note: 'все подтверждения в срок',
    },
    stats: [
      { label: 'Регионы', value: '6' },
      { label: 'Политики', value: '24' },
      { label: 'Подтверждения', value: '312' },
    ],
    caption: 'Панель руководителя: парк агентов, комплаенс, экономия и SLA в одном экране.',
  },

  pillars: {
    index: '01',
    label: 'Платформа',
    title: 'Три опоры Enterprise OS',
    lead: 'Сеть, контроль и ответственность — не три модуля, а один контур: агенты работают, человек решает, SLA фиксирует результат.',
    cards: [
      {
        icon: 'network',
        title: 'Масштабирование без найма',
        text: 'Агентная сеть выполняет объём работы целого отдела: оркестратор декомпозирует цели, специализированные агенты работают в ваших системах 24/7.',
        metric: 'Работа отдела · 0 найма',
      },
      {
        icon: 'shield',
        title: 'Нулевой риск и комплаенс',
        text: 'Все необратимые действия проходят проверку человека, права изолированы, RLS и журнал аудита фиксируют каждое решение.',
        metric: '100% комплаенс',
      },
      {
        icon: 'sla',
        title: 'Гарантия отказоустойчивости',
        text: 'SLA уровня Enterprise с фиксированным скоупом, согласованные окна реакции и измеряемый эффект. Никаких неожиданных сбоев.',
        metric: '99.99% доступность',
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
      'Enterprise OS for 100+ employee companies: an autonomous AI-agent network, zero risk and compliance, 99.99% SLA. Lower operating costs — full control.',
  },

  hero: {
    badge: 'Enterprise OS',
    titleLead: 'An operating system,',
    titleRest: 'not another tool stack.',
    subtext:
      'Deploy an autonomous AI-agent network with enterprise-grade security and SLA guarantees. Cut operational costs while retaining full control.',
    cta: {
      label: 'Discuss project',
      href: TELEGRAM,
    },
    proof: ['For 100+ employee companies', 'Zero risk & compliance', '99.99% SLA'],
    note: 'Paid discovery, fixed scope. No free pilots.',
  },

  visual: {
    sr: 'Enterprise OS executive dashboard mockup: 142 active agents, 100% compliance, $124,500 monthly savings, 99.99% SLA uptime and zero queue blockers.',
    product: 'Enterprise OS',
    plane: 'C-SUITE',
    live: 'live',
    time: '09:41',
    fleet: {
      label: 'Global Agent Fleet',
      value: '142 Active',
      note: '6 regions · 24/7',
    },
    security: {
      label: 'Security & Audit',
      value: '100% Compliant',
      note: 'SOC 2 · SSO · audit trail',
      checks: ['SOC 2 Type II', 'SSO / SCIM', 'append-only audit'],
    },
    cost: {
      label: 'Operational Cost Saved',
      value: '$124,500 / mo',
      note: '+18.4% vs last quarter',
    },
    sla: {
      label: 'SLA Status',
      value: '99.99% Uptime',
      note: '15 min response window',
    },
    queue: {
      label: 'Action Queue',
      value: '0 Blockers',
      note: 'all approvals on time',
    },
    stats: [
      { label: 'Regions', value: '6' },
      { label: 'Policies', value: '24' },
      { label: 'Approvals', value: '312' },
    ],
    caption: 'One screen for the C-suite: agent fleet, compliance, savings and SLA.',
  },

  pillars: {
    index: '01',
    label: 'Platform',
    title: 'Three pillars of Enterprise OS',
    lead: 'Network, control and accountability — not three modules but one loop: agents execute, humans decide, the SLA records the outcome.',
    cards: [
      {
        icon: 'network',
        title: 'Scale without hiring',
        text: 'Agent network delivers an entire department’s volume: orchestrator breaks down goals, specialized agents operate 24/7 in your systems.',
        metric: 'Department workload · 0 hires',
      },
      {
        icon: 'shield',
        title: 'Zero risk & compliance',
        text: 'All irreversible actions pass human review: isolated permissions, RLS and audit trail record every decision.',
        metric: '100% compliance',
      },
      {
        icon: 'sla',
        title: 'Guaranteed uptime',
        text: 'Enterprise SLA with fixed scope, agreed response windows and measurable impact. No surprise outages.',
        metric: '99.99% uptime',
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
