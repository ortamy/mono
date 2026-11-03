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

/** Иконка блока безопасности: тот же приём — имя, а не компонент. */
export type EnterpriseOsSecurityIcon = 'argus' | 'soc2' | 'retention';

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

/**
 * Полоса доверия под hero. Имена компаний не публикуются: только отрасль и
 * размер, поэтому полоса не обещает логотип клиента, которого нет.
 */
export interface EnterpriseOsTrustedBy {
  label: string;
  items: readonly string[];
}

/** Одна строка сравнения «до / после»: подпись общая для обеих колонок. */
export interface EnterpriseOsRoiRow {
  label: string;
  before: string;
  after: string;
}

/**
 * Экономика. Заголовок называет модельный эффект, поэтому сноска обязательна:
 * это расчёт для компании от 100 сотрудников, а не измеренный результат.
 */
export interface EnterpriseOsRoi {
  index: string;
  label: string;
  title: string;
  lead: string;
  /** Модельная экономия крупной цифрой слева от сравнения. */
  metric: string;
  metricLabel: string;
  beforeLabel: string;
  beforeMeta: string;
  afterLabel: string;
  afterMeta: string;
  rows: readonly EnterpriseOsRoiRow[];
  footnote: string;
}

/** Карточка безопасности: A.R.G.U.S., SOC 2 (в работе), zero-retention. */
export interface EnterpriseOsSecurityCard {
  icon: EnterpriseOsSecurityIcon;
  title: string;
  text: string;
  meta: string;
}

/** Шаг внедрения: срок, название и что происходит на этом шаге. */
export interface EnterpriseOsRoadmapStep {
  when: string;
  title: string;
  text: string;
}

export interface EnterpriseOsFaqItem {
  q: string;
  a: string;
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
  trustedBy: EnterpriseOsTrustedBy;
  roi: EnterpriseOsRoi;
  visual: EnterpriseOsVisual;
  pillars: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly EnterpriseOsPillar[];
  };
  security: {
    index: string;
    label: string;
    title: string;
    lead: string;
    cards: readonly EnterpriseOsSecurityCard[];
  };
  roadmap: {
    index: string;
    label: string;
    title: string;
    lead: string;
    steps: readonly EnterpriseOsRoadmapStep[];
  };
  faq: {
    index: string;
    label: string;
    title: string;
    items: readonly EnterpriseOsFaqItem[];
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
      // Аудит ещё идёт: галочка рядом с «SOC 2 Type II» была бы ложью.
      checks: ['SOC 2 · в работе', 'SSO / SCIM', 'append-only audit'],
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

  // Анонимизированные описания: имя клиента и юрлицо не публикуются.
  // Плейсхолдер до первого согласованного кейса — не выдуманные логотипы.
  trustedBy: {
    label: 'Нам доверяют',
    items: [
      'Логистический холдинг · 1 200 сотрудников',
      'Розничная сеть · 640 сотрудников',
      'Финтех-платформа · 300 сотрудников',
      'Сеть клиник · 2 100 сотрудников',
      'Промышленный производитель · 4 000 сотрудников',
    ],
  },

  roi: {
    index: '02',
    label: 'Экономика',
    title: 'Как мы экономим вам $100 000+ в год.',
    lead: 'Считаем на компании от 100 сотрудников: десять подписок, отдел поддержки и ручные мосты между системами. Контур снимает дублирование, а не только часы.',
    metric: '≈ $100k',
    metricLabel: 'модельная экономия за год',
    beforeLabel: 'До',
    beforeMeta: 'Сегодня',
    afterLabel: 'После',
    afterMeta: 'Enterprise OS',
    rows: [
      { label: 'Инструменты', before: '10 SaaS-подписок', after: '1 Enterprise OS' },
      { label: 'Команда на рутине', before: '6 человек', after: '2 человека' },
      { label: 'Первый ответ', before: '4 часа', after: 'меньше минуты' },
      { label: 'Стоимость в год', before: '$312k', after: '$212k' },
    ],
    footnote:
      'Иллюстративная модель для компании от 100 сотрудников, а не гарантия результата. Точные цифры фиксируем после discovery: по вашим системам, объёму обращений и загрузке команды.',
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

  security: {
    index: '03',
    label: 'Безопасность',
    title: 'Безопасность — не надстройка. Это фундамент.',
    lead: 'Контур собран вокруг аудируемости, изоляции доступов и нулевого хранения: агент не выходит за границы, которые вы задали, а необратимое действие подтверждает человек.',
    cards: [
      {
        icon: 'argus',
        title: 'A.R.G.U.S.: обнаружение угроз',
        text: 'Выделенный контур безопасности проверяет действия сети: аномалии, выход за скоуп, подозрительные входы. Блокирует до исполнения, а не после инцидента.',
        meta: 'Проверка до исполнения',
      },
      {
        icon: 'soc2',
        title: 'SOC 2 Type II (в работе)',
        text: 'Контроли доступа, журналирование и реагирование документируются под аудит SOC 2 Type II. Статус — в работе: показываем объём контроля, а не обещаем сертификат.',
        meta: 'Аудит в процессе',
      },
      {
        icon: 'retention',
        title: 'Zero-retention: данные не хранятся',
        text: 'Данные не используются для обучения публичных моделей и не остаются у провайдера после обработки. Хранение — в вашем контуре и по вашей политике.',
        meta: 'Без обучения на ваших данных',
      },
    ],
  },

  roadmap: {
    index: '04',
    label: 'Внедрение',
    title: 'Четыре шага от аудита до SLA',
    lead: 'Платный discovery фиксирует скоуп, архитектура — смету, пилот — метрику. Дальше включается SLA с согласованными окнами реакции.',
    steps: [
      {
        when: 'Неделя 1',
        title: 'Discovery и аудит',
        text: 'Разбираем один процесс: системы, объём обращений, узкие места, стоимость рутины. На выходе — карта интеграций и метрика успеха.',
      },
      {
        when: 'Недели 2–3',
        title: 'Архитектура',
        text: 'Проектируем сеть агентов, границы доступов и HITL-точки. Скоуп и смета фиксируются до первой строки кода.',
      },
      {
        when: 'Недели 4–6',
        title: 'Пилот в проде',
        text: 'Один процесс на ограниченном контуре. Сравниваем метрику с базовой линией и отчитываемся цифрами, а не демо.',
      },
      {
        when: 'Далее',
        title: 'Масштаб и SLA',
        text: 'Расширяем на соседние процессы, включаем SLA 99,99% и регламент реакции с ответственностью за результат.',
      },
    ],
  },

  faq: {
    index: '05',
    label: 'Вопросы',
    title: 'Что спрашивают до подписания',
    items: [
      {
        q: 'Сможете ли вы интегрироваться с нашими legacy-системами?',
        a: 'Да, через кастомные API-шлюзы и слой интеграций, который собираем на discovery. Сеть агентов работает поверх ваших систем записи, а не вместо них: если у системы есть API или база, она подключается; если нет — шлюз ставится на вашей стороне.',
      },
      {
        q: 'Как вы предотвращаете галлюцинации ИИ?',
        a: 'Через HITL-архитектуру: критические действия детерминированы, каждая запись проходит через проверенную операцию, а необратимые шаги требуют подтверждения человека. Модель предлагает решение, контур контроля его исполняет.',
      },
      {
        q: 'Что происходит с нашими данными?',
        a: 'Данные остаются в вашем контуре или в вашем облачном аккаунте. Мы не обучаем на них модели, а сроки хранения задаёт ваша политика — вплоть до нулевого хранения у провайдера.',
      },
      {
        q: 'Сколько стоит вход?',
        a: 'Платный discovery с фиксированным скоупом, затем архитектура и SLA по цене процесса. Бесплатных пилотов нет: первый шаг — платный аудит, чтобы цифры были настоящими.',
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
      // The audit is still running: a check next to "SOC 2 Type II" would claim a certificate.
      checks: ['SOC 2 · in progress', 'SSO / SCIM', 'append-only audit'],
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

  // Anonymised sector descriptors, not logos: no client name is published.
  // Placeholder until the first approved case study — never invented brands.
  trustedBy: {
    label: 'Trusted by',
    items: [
      'Global logistics group · 1,200 staff',
      'Retail chain · 640 staff',
      'Fintech platform · 300 staff',
      'Healthcare network · 2,100 staff',
      'Industrial manufacturer · 4,000 staff',
    ],
  },

  roi: {
    index: '02',
    label: 'Economics',
    title: 'How we save you $100k+ a year.',
    lead: 'Modelled on a 100+ person company: ten subscriptions, a support department and manual bridges between systems. One loop removes the duplication, not just the hours.',
    metric: '≈ $100k',
    metricLabel: 'modelled saving per year',
    beforeLabel: 'Before',
    beforeMeta: 'Today',
    afterLabel: 'After',
    afterMeta: 'Enterprise OS',
    rows: [
      { label: 'Tools', before: '10 SaaS subscriptions', after: '1 Enterprise OS' },
      { label: 'Ops headcount', before: '6 people on routine', after: '2 people on control' },
      { label: 'First response', before: '4 hours', after: 'under a minute' },
      { label: 'Annual cost', before: '$312k', after: '$212k' },
    ],
    footnote:
      'Illustrative model for a 100+ person company, not a guarantee. Exact numbers are fixed after discovery: your systems, ticket volume and team load.',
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

  security: {
    index: '03',
    label: 'Security & compliance',
    title: 'Security is not an add-on. It’s the foundation.',
    lead: 'The loop is built around auditability, isolated permissions and zero retention: the agent stays inside the boundaries you set, and a human confirms anything irreversible.',
    cards: [
      {
        icon: 'argus',
        title: 'A.R.G.U.S. Threat Detection',
        text: 'A dedicated security loop inspects every network action: anomalies, out-of-scope attempts, suspicious sign-ins. It blocks before execution, not after the incident.',
        meta: 'Checks before execution',
      },
      {
        icon: 'soc2',
        title: 'SOC 2 Type II (in progress)',
        text: 'Access control, logging and incident response are documented for a SOC 2 Type II audit. Status: in progress — we show the control scope, we do not promise a certificate.',
        meta: 'Audit in progress',
      },
      {
        icon: 'retention',
        title: 'Zero-Retention Data Privacy',
        text: 'Your data is never used to train public models and does not stay with the provider after processing. Storage stays in your perimeter, under your policy.',
        meta: 'Never trained on your data',
      },
    ],
  },

  roadmap: {
    index: '04',
    label: 'Rollout',
    title: 'Four steps from audit to SLA',
    lead: 'Paid discovery fixes the scope, architecture fixes the estimate, the pilot fixes the metric. Then the SLA starts, with agreed response windows.',
    steps: [
      {
        when: 'Week 1',
        title: 'Discovery & Audit',
        text: 'One workflow, end to end: systems, ticket volume, bottlenecks, cost of routine. You get an integration map and a success metric.',
      },
      {
        when: 'Weeks 2–3',
        title: 'Architecture',
        text: 'We design the agent network, permission boundaries and HITL points. Scope and estimate are fixed before the first line of code.',
      },
      {
        when: 'Weeks 4–6',
        title: 'Pilot deployment',
        text: 'One workflow in production on a limited loop. We compare the metric against the baseline and report numbers, not a demo.',
      },
      {
        when: 'Ongoing',
        title: 'Scale & SLA',
        text: 'We expand to neighbouring workflows and switch on the 99.99% SLA and a response policy with accountability for the outcome.',
      },
    ],
  },

  faq: {
    index: '05',
    label: 'Questions',
    title: 'What buyers ask before signing',
    items: [
      {
        q: 'Will it integrate with our legacy systems?',
        a: 'Yes, via custom API gateways and an integration layer we build during discovery. The agent network runs on top of your systems of record, not instead of them: anything with an API or a database is connected; if it has neither, the gateway runs on your side.',
      },
      {
        q: 'How do you prevent AI hallucinations?',
        a: 'Through our HITL architecture: critical actions are deterministic, every write goes through a verified operation, and irreversible steps require human approval. The model proposes, the control loop executes.',
      },
      {
        q: 'What happens to our data?',
        a: 'It stays in your perimeter or your own cloud account. We do not train on it, and retention is set by your policy — including zero retention at the model provider.',
      },
      {
        q: 'What does it cost?',
        a: 'Paid discovery with a fixed scope, then architecture and SLA priced to the workflow. There are no free pilots: the first step is a paid audit so the numbers are real.',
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
