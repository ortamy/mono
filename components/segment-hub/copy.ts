/**
 * Словари сегментных хабов /for-mid-market и /for-enterprise.
 *
 * 2026-11-05 единый /solutions разделён по размеру бизнеса: клиент приходит из
 * поиска или рекламы на «AI-агенты для среднего/крупного бизнеса», а не на
 * абстрактный «хаб решений». У каждого сегмента теперь свой адрес, свой первый
 * экран и свой набор продуктов, но одна раскладка (components/segment-hub/
 * segment-hub.tsx), поэтому страницы не разъезжаются по структуре.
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
        title: 'AI-агенты для среднего бизнеса — Agent OS, Движок выручки и Омниканальный ИИ',
        description:
          'Agent OS для среднего бизнеса: агенты продаж и поддержки, интеграция с CRM и панель управления. Пилот от $5,000, три готовых сценария и запуск за 2–3 недели.',
      },
      eyebrow: '/ Средний бизнес',
      title: 'AI-агенты для среднего бизнеса',
      lead: 'Agent OS — платформа, на которой работают агенты продаж, поддержки и бэк-офиса. Один контур, панель управления и три готовых сценария вместо зоопарка интеграций.',
      products: {
        label: '/ Что продаём',
        title: 'Три сценария на одной платформе',
        lead: 'Начните с платформы или с конкретного процесса — цена пилота одна, и она не зависит от того, с какой карточки вы зашли.',
        items: [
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
        title: 'AI agents for mid-market — Agent OS, Revenue Engine and Omnichannel AI',
        description:
          'Agent OS for the mid-market: sales and support agents, CRM integration and a control plane. Pilot from $5,000, three ready scenarios, live in 2–3 weeks.',
      },
      eyebrow: '/ Mid-market',
      title: 'AI agents for mid-market',
      lead: 'Agent OS is the platform behind sales, support and back-office agents. One control plane and three ready scenarios instead of a zoo of integrations.',
      products: {
        label: '/ What we sell',
        title: 'Three scenarios on one platform',
        lead: 'Start with the platform or with one process — the pilot price is the same whichever card brought you here.',
        items: [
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
        title: 'AI-агенты для крупного бизнеса — Enterprise OS, Custom Architecture и A.R.G.U.S.',
        description:
          'Enterprise OS: мульти-агентные сети, HITL и безопасность, выделенный SLA. Собственная архитектура под ваш контур и A.R.G.U.S. для защиты ИИ от утечек.',
      },
      eyebrow: '/ Крупный бизнес',
      title: 'AI-агенты для крупного бизнеса',
      lead: 'Enterprise OS — операционная система для сетей агентов: роли, согласования, границы доступа и SLA. Плюс собственная архитектура и отдельный контур безопасности ИИ.',
      products: {
        label: '/ Что продаём',
        title: 'Платформа, архитектура и защита',
        lead: 'Три входа в один контур: готовая мульти-агентная платформа, архитектура под ваши системы и аудит безопасности ИИ.',
        items: [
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
        title: 'AI agents for enterprise — Enterprise OS, Custom Architecture and A.R.G.U.S.',
        description:
          'Enterprise OS: multi-agent networks, HITL and security, dedicated SLA. A custom architecture for your environment and A.R.G.U.S. for AI security.',
      },
      eyebrow: '/ Enterprise',
      title: 'AI agents for enterprise',
      lead: 'Enterprise OS is an operating system for agent networks: roles, approvals, access boundaries and SLA. Plus a custom architecture and a dedicated AI security layer.',
      products: {
        label: '/ What we sell',
        title: 'Platform, architecture and security',
        lead: 'Three doors into one system: the ready multi-agent platform, an architecture for your stack, and an AI security review.',
        items: [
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
