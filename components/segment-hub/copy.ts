/**
 * Словари сегментных хабов /for-mid-market и /for-enterprise.
 *
 * 2026-11-05 единый /solutions разделён по размеру бизнеса: клиент приходит из
 * поиска или рекламы на «AI-агенты для среднего/крупного бизнеса», а не на
 * абстрактный «хаб решений». У каждого сегмента теперь свой адрес, свой первый
 * экран и свой набор продуктов, но одна раскладка (components/segment-hub/
 * segment-hub.tsx), поэтому страницы не разъезжаются по структуре.
 *
 * Пивот позиционирования 2026-11-05: в шапке средний и крупный сегменты больше
 * не открываются «ИИ-аудитом» — аудит остался лид-магнитом малого бизнеса. Эти
 * два хаба теперь продают «ИИ-консалтинг» (высокий чек, стратегия, внедрение):
 * первые карточки — услуги AX-внедрение и CRO-оптимизация (средний сегмент) и
 * ИИ-стратегия (крупный), дальше идут платформа и продукты сегмента. Поэтому
 * заголовки и первые экраны начинаются с консалтинга, а не с «AI-агентов».
 *
 * Цены здесь не печатаются намеренно: их единственный источник — офферная
 * лестница (data/offers.ts), которую рендерит PricingLadder. Карточки продукта
 * называют, ЧТО продаётся, а сколько — решает лестница. Иначе на хабе появится
 * четвёртый прайс, и он снова разойдётся с лендингами.
 *
 * Ссылки ведут на своего языкового двойника: с /en/for-mid-market англоязычный
 * клиент не должен попадать на русский /agent-os — то же правило, что в
 * lib/header-nav.ts и components/site-footer.tsx.
 */

export type HubLang = 'ru' | 'en';
export type SegmentId = 'mid-market' | 'enterprise';

/** Карточка продукта: что продаём и куда ведём. */
export interface HubProduct {
  title: string;
  description: string;
  /** Подпись-статус: «Пилот», «Бета», «По запросу». Не тариф. */
  badge?: string;
  href: string;
  cta: string;
}

/** Ссылка на соседний сегмент — переключатель внутри хабов. */
export interface HubSibling {
  label: string;
  description: string;
  href: string;
  cta: string;
}

export interface HubCopy {
  meta: { title: string; description: string };
  eyebrow: string;
  title: string;
  lead: string;
  products: { label: string; title: string; lead: string; items: HubProduct[] };
  ladder: { label: string; title: string; lead: string };
  siblings: { label: string; title: string; items: HubSibling[] };
  finalCta: { title: string; text: string; href: string; cta: string };
}

export const SEGMENT_COPY: Record<SegmentId, Record<HubLang, HubCopy>> = {
  'mid-market': {
    ru: {
      meta: {
        title: 'ИИ-консалтинг для среднего бизнеса — AX-внедрение, CRO-оптимизация и Agent OS',
        description:
          'ИИ-консалтинг для среднего бизнеса: стратегия внедрения, AX-внедрение процессов, CRO-оптимизация воронки и Agent OS как платформа для агентов. Пилот от $5,000, запуск за 2–3 недели.',
      },
      eyebrow: '/ Средний бизнес',
      title: 'ИИ-консалтинг для среднего бизнеса',
      lead: 'Идём от стратегии до работающего контура: находим, где ИИ окупится, перестраиваем процессы и ставим Agent OS. Не отчёт в стол — внедрение с метриками и владельцем в команде.',
      products: {
        label: '/ Что входит',
        title: 'Стратегия, внедрение и платформа',
        lead: 'Начните с одного процесса или сразу со всей воронки: пакет услуг собирается под задачу, а цена фиксируется до старта.',
        items: [
          {
            title: 'AX-внедрение',
            description:
              'Перестраиваем процессы под агентов: роли, границы решений, интеграции с CRM и обучение команды. Сопровождаем до первых измеримых результатов.',
            badge: 'По запросу',
            href: '/contact',
            cta: 'Обсудить',
          },
          {
            title: 'CRO-оптимизация',
            description:
              'Разбираем воронку и выручку: где теряются лиды и что стоит дороже, чем приносит. План действий на квартал и агенты, которые держат его сами.',
            badge: 'По запросу',
            href: '/contact',
            cta: 'Обсудить',
          },
          {
            title: 'Agent OS',
            description:
              'Операционная система для агентов: роли, интеграции с CRM, контроль действий и отчётность. Пилот от $5,000.',
            badge: 'Пилот',
            href: '/agent-os',
            cta: 'Открыть',
          },
          {
            title: 'Движок выручки',
            description:
              'ИИ-команда квалифицирует входящие лиды, делает фоллоу-ап и записывает встречи в календарь.',
            badge: 'Бета',
            href: '/revenue-engine',
            cta: 'Открыть',
          },
          {
            title: 'Омниканальный ИИ',
            description:
              'Один inbox для WhatsApp, Telegram и сайта: ответ за 3 секунды, квалификация и передача горячих лидов в CRM.',
            badge: 'Бета',
            href: '/omnichannel-ai',
            cta: 'Открыть',
          },
          {
            title: 'AI Audience',
            description:
              'Сегменты и портреты клиентов из ваших данных: кому продавать и что предлагать, без гипотез на глаз.',
            href: '/ai-audience',
            cta: 'Открыть',
          },
        ],
      },
      ladder: {
        label: '/ Уровни',
        title: 'Выберите уровень автоматизации',
        lead: 'Пилот среднего уровня, полное внедрение — отдельная покупка. Лестница общая для всех сегментов, поэтому цифры совпадают с лендингами.',
      },
      siblings: {
        label: '/ Другие сегменты',
        title: 'Если размер бизнеса другой',
        items: [
          {
            label: 'Малый бизнес',
            description: 'Готовый сайт с AI-консьержем, голосовой администратор и AI-поиск под ключ.',
            href: '/for-small-business',
            cta: 'Смотреть',
          },
          {
            label: 'Крупный бизнес',
            description: 'Мульти-агентные сети, HITL и безопасность, собственная архитектура и A.R.G.U.S.',
            href: '/for-enterprise',
            cta: 'Смотреть',
          },
        ],
      },
      finalCta: {
        title: 'Обсудим ваш процесс',
        text: 'Разберём, где агент окупится первым, и скажем, что можно запустить на пилоте.',
        href: '/contact',
        cta: 'Обсудить проект',
      },
    },
    en: {
      meta: {
        title: 'AI consulting for mid-market — AX implementation, CRO optimisation and Agent OS',
        description:
          'AI consulting for the mid-market: implementation strategy, AX process redesign, CRO optimisation of the funnel and Agent OS as the agent platform. Pilot from $5,000, live in 2–3 weeks.',
      },
      eyebrow: '/ Mid-market',
      title: 'AI consulting for mid-market',
      lead: 'We go from strategy to a working system: find where AI pays off, redesign the processes and stand up Agent OS. Not a report on a shelf — implementation with metrics and an owner in your team.',
      products: {
        label: '/ What is included',
        title: 'Strategy, implementation and platform',
        lead: 'Start with one process or with the whole funnel: the package is scoped to the task and the price is fixed before we start.',
        items: [
          {
            title: 'AX implementation',
            description:
              'We redesign processes around agents: roles, decision boundaries, CRM integrations and team enablement. We stay until the first measurable results.',
            badge: 'On request',
            href: '/en/contact',
            cta: 'Discuss',
          },
          {
            title: 'CRO optimisation',
            description:
              'We take the funnel and the revenue apart: where leads leak and what costs more than it earns. A quarterly action plan and agents that keep it on track.',
            badge: 'On request',
            href: '/en/contact',
            cta: 'Discuss',
          },
          {
            title: 'Agent OS',
            description:
              'An operating system for agents: roles, CRM integrations, action control and reporting. Pilot from $5,000.',
            badge: 'Pilot',
            href: '/en/agent-os',
            cta: 'Open',
          },
          {
            title: 'Revenue Engine',
            description:
              'An AI team that qualifies inbound leads, follows up and books meetings into the calendar.',
            badge: 'Beta',
            href: '/en/revenue-engine',
            cta: 'Open',
          },
          {
            title: 'Omnichannel AI',
            description:
              'One inbox for WhatsApp, Telegram and the website: a reply in 3 seconds, qualification and hot-lead handoff to the CRM.',
            badge: 'Beta',
            href: '/en/omnichannel-ai',
            cta: 'Open',
          },
          {
            title: 'AI Audience',
            description:
              'Segments and customer portraits from your own data: who to sell to and what to offer, without guesswork.',
            href: '/en/ai-audience',
            cta: 'Open',
          },
        ],
      },
      ladder: {
        label: '/ Levels',
        title: 'Choose your level of automation',
        lead: 'The mid-market pilot and the full implementation are different purchases. The ladder is shared across segments, so the numbers match the landings.',
      },
      siblings: {
        label: '/ Other segments',
        title: 'If your business size differs',
        items: [
          {
            label: 'Small business',
            description: 'A turnkey website with an AI concierge, a voice administrator and AI search.',
            href: '/en/for-small-business',
            cta: 'See more',
          },
          {
            label: 'Enterprise',
            description: 'Multi-agent networks, HITL and security, custom architecture and A.R.G.U.S.',
            href: '/en/for-enterprise',
            cta: 'See more',
          },
        ],
      },
      finalCta: {
        title: 'Let us look at your process',
        text: 'We will find where an agent pays off first and say what can ship as a pilot.',
        href: '/en/contact',
        cta: 'Discuss project',
      },
    },
  },
  enterprise: {
    ru: {
      meta: {
        title: 'ИИ-консалтинг для крупного бизнеса — стратегия, AX-внедрение и Enterprise OS',
        description:
          'ИИ-консалтинг для крупного бизнеса: стратегия ИИ, AX-внедрение в ваш контур, Enterprise OS с HITL и SLA, собственная архитектура и A.R.G.U.S. для защиты ИИ.',
      },
      eyebrow: '/ Крупный бизнес',
      title: 'ИИ-консалтинг для крупного бизнеса',
      lead: 'Сначала стратегия: где ИИ даёт результат в вашем контуре и что нельзя автоматизировать. Потом внедрение — Enterprise OS, собственная архитектура и безопасность ИИ, с планом, сроками и SLA.',
      products: {
        label: '/ Что входит',
        title: 'Стратегия, внедрение и платформа',
        lead: 'Один контур: стратегия, внедрение, готовая платформа и защита ИИ. Пакет собирается под задачу, цена фиксируется до старта.',
        items: [
          {
            title: 'ИИ-стратегия',
            description:
              'Карта возможностей и ограничений: где ИИ окупится, какие данные нужны и что оставляем человеку. Результат — план внедрения с приоритетами и сметой.',
            badge: 'По запросу',
            href: '/contact',
            cta: 'Обсудить',
          },
          {
            title: 'AX-внедрение',
            description:
              'Перестраиваем процессы и орг-структуру под агентов: роли, согласования, границы доступа и обучение. Ведём до работающего контура с метриками.',
            badge: 'По запросу',
            href: '/contact',
            cta: 'Обсудить',
          },
          {
            title: 'Enterprise OS',
            description:
              'Мульти-агентная операционная система: сети агентов, HITL-согласования, разграничение доступа и выделенный SLA.',
            badge: 'Бета',
            href: '/enterprise-os',
            cta: 'Открыть',
          },
          {
            title: 'Custom Architecture',
            description:
              'Собственный контур под ваши системы: discovery, архитектура, внедрение и поддержка. От $100,000.',
            badge: 'Бета',
            href: '/enterprise',
            cta: 'Открыть',
          },
          {
            title: 'A.R.G.U.S.',
            description:
              'Безопасность ИИ: утечки PII в промптах, подмена инструкций и контроль того, что агент отдаёт наружу.',
            badge: 'Бета',
            href: '/enterprise/argus',
            cta: 'Открыть',
          },
          {
            title: 'AI Audience',
            description:
              'Enterprise-план AI Audience: сегменты и портреты клиентов поверх корпоративных данных.',
            href: '/ai-audience',
            cta: 'Открыть',
          },
        ],
      },
      ladder: {
        label: '/ Уровни',
        title: 'Выберите уровень автоматизации',
        lead: 'Enterprise — это собственная архитектура, а не тариф на платформу. Лестница показывает, где заканчивается пилот и начинается внедрение.',
      },
      siblings: {
        label: '/ Другие сегменты',
        title: 'Если размер бизнеса другой',
        items: [
          {
            label: 'Малый бизнес',
            description: 'Готовый сайт с AI-консьержем, голосовой администратор и AI-поиск под ключ.',
            href: '/for-small-business',
            cta: 'Смотреть',
          },
          {
            label: 'Средний бизнес',
            description: 'Agent OS, Движок выручки и Омниканальный ИИ — пилот от $5,000.',
            href: '/for-mid-market',
            cta: 'Смотреть',
          },
        ],
      },
      finalCta: {
        title: 'Обсудим архитектуру',
        text: 'Покажите контур и ограничения — вернёмся с планом внедрения, сроками и SLA.',
        href: '/contact',
        cta: 'Обсудить проект',
      },
    },
    en: {
      meta: {
        title: 'AI consulting for enterprise — strategy, AX implementation and Enterprise OS',
        description:
          'AI consulting for enterprise: AI strategy, AX implementation in your environment, Enterprise OS with HITL and SLA, a custom architecture and A.R.G.U.S. for AI security.',
      },
      eyebrow: '/ Enterprise',
      title: 'AI consulting for enterprise',
      lead: 'Strategy first: where AI delivers inside your environment and what must stay human. Then implementation — Enterprise OS, a custom architecture and AI security, with a plan, timeline and SLA.',
      products: {
        label: '/ What is included',
        title: 'Strategy, implementation and platform',
        lead: 'One system: strategy, implementation, the ready platform and AI security. The package is scoped to the task and the price is fixed before we start.',
        items: [
          {
            title: 'AI strategy',
            description:
              'A map of opportunities and constraints: where AI pays off, which data it needs and what stays with people. The output is an implementation plan with priorities and a budget.',
            badge: 'On request',
            href: '/en/contact',
            cta: 'Discuss',
          },
          {
            title: 'AX implementation',
            description:
              'We redesign processes and the operating model around agents: roles, approvals, access boundaries and enablement. We stay until the system works and the metrics move.',
            badge: 'On request',
            href: '/en/contact',
            cta: 'Discuss',
          },
          {
            title: 'Enterprise OS',
            description:
              'A multi-agent operating system: agent networks, HITL approvals, access boundaries and a dedicated SLA.',
            badge: 'Beta',
            href: '/en/enterprise-os',
            cta: 'Open',
          },
          {
            title: 'Custom Architecture',
            description:
              'A custom system for your stack: discovery, architecture, implementation and support. From $100,000.',
            badge: 'Beta',
            href: '/en/enterprise',
            cta: 'Open',
          },
          {
            title: 'A.R.G.U.S.',
            description:
              'AI security: PII leaks in prompts, instruction smuggling and control over what the agent exposes.',
            badge: 'Beta',
            href: '/en/enterprise/argus',
            cta: 'Open',
          },
          {
            title: 'AI Audience',
            description:
              'The enterprise plan of AI Audience: segments and customer portraits over corporate data.',
            href: '/en/ai-audience',
            cta: 'Open',
          },
        ],
      },
      ladder: {
        label: '/ Levels',
        title: 'Choose your level of automation',
        lead: 'Enterprise means a custom architecture, not a platform plan. The ladder shows where the pilot ends and implementation begins.',
      },
      siblings: {
        label: '/ Other segments',
        title: 'If your business size differs',
        items: [
          {
            label: 'Small business',
            description: 'A turnkey website with an AI concierge, a voice administrator and AI search.',
            href: '/en/for-small-business',
            cta: 'See more',
          },
          {
            label: 'Mid-market',
            description: 'Agent OS, Revenue Engine and Omnichannel AI — pilot from $5,000.',
            href: '/en/for-mid-market',
            cta: 'See more',
          },
        ],
      },
      finalCta: {
        title: 'Let us discuss the architecture',
        text: 'Show us the environment and the constraints — we will come back with a plan, timeline and SLA.',
        href: '/en/contact',
        cta: 'Discuss project',
      },
    },
  },
};

export function segmentCopy(segment: SegmentId, lang: HubLang): HubCopy {
  return SEGMENT_COPY[segment][lang];
}

/**
 * CTA хаба → форма заявки с сегментом в query.
 *
 * Форма живёт на /contact (RU) и /en/contact (EN), поэтому Referer при сабмите
 * уже не содержит хаб. Сегмент передаём в ссылке: `/contact?segment=mid` или
 * `?segment=enterprise`. Остальные ссылки (продукты, соседний хаб) не трогаем —
 * у них свой смысл и своя страница.
 *
 * `mid-market` → `mid`: канон сегмента в БД (`landing_leads.segment`) и в
 * `LEAD_SEGMENTS` — `mid`, а не `mid-market` (см. миграцию 090).
 */
export function hubContactHref(href: string, segment: SegmentId): string {
  if (href !== '/contact' && href !== '/en/contact') return href;
  const value = segment === 'mid-market' ? 'mid' : 'enterprise';
  return `${href}?segment=${value}`;
}
