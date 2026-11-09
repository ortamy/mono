/**
 * Офферная лестница студии: один источник цен для хаба /for-small-business.
 *
 * До этого файла одна и та же лестница жила строкой в вёрстке, а рядом стояли
 * ещё четыре прайса: $1,000 setup в data/site.json (system_offer), «от $800» на
 * /concierge, «от $300/$900/$1,700» на /web и «$10k → от $100k → $10k/мес» на
 * /agent-os. Клиент видел разные цифры на разных страницах, и починить это
 * правкой одного компонента было нельзя: цифры не были связаны ни с чем.
 *
 * Здесь лежит ровно три уровня и только три: SMB (готовый сайт с консьержем),
 * Mid-Market (Agent OS) и Enterprise (собственная архитектура). Порядок и
 * наличие уровней — часть оффера, поэтому массив, а не объект: карточки идут
 * в порядке продажи, а не в порядке ключей.
 *
 * Правило правки: цена, ссылка и состав меняются ЗДЕСЬ, а компонент
 * (components/solutions/pricing-ladder.tsx на хабе) только рендерит. Поэтому
 * «$5,000» не может снова разъехаться с лендингом Agent OS: если цифра
 * меняется, она меняется в одном месте, а расхождение с /agent-os ловит
 * tests/solutions.test.mts.
 *
 * На главной этой лестницы больше нет: с редизайна 2026-11 она продаёт
 * маркетплейс, и уровни там другие (Agent OS $29/мес → агенты от $49/мес →
 * Enterprise) — см. components/home/automation-levels.tsx. Смешивать два
 * прайса на одном экране нельзя, поэтому у главной свой словарь.
 *
 * Решение по Agent OS (2026-10-31): карточка продаёт ПИЛОТ за «от $5,000», а
 * полное внедрение Enterprise за «от $100,000» живёт в сноске под карточками.
 * Так снимается старый конфликт: в лестнице стояло «$5,000», а на самом
 * лендинге /agent-os — «$10k аудит → от $100k → $10k/мес».
 */

/** Уровни автоматизации: от готового сайта до собственной архитектуры. */
export type OfferTierId = 'smb' | 'mid' | 'enterprise';

export interface OfferTier {
  id: OfferTierId;
  /** Кому продаём: «Малый бизнес (SMB)» и т. д. */
  target: string;
  title: string;
  /** Цена одной строкой: setup + подписка или вилка внедрения. */
  price: string;
  /** Что входит: 3 пункта — больше не влезает в карточку на 375px. */
  features: readonly string[];
  cta: string;
  href: string;
  /** Средняя карточка: рамка темнее и полоса «Популярный» сверху. */
  popular?: boolean;
}

export interface OfferLadderCopy {
  eyebrow: string;
  title: string;
  lead: string;
  popular: string;
  /**
   * Сноска под карточками. Нужна из-за Agent OS: пилот за $5,000 и полное
   * внедрение за $100,000 — разные покупки, и без сноски карточка Enterprise
   * читалась бы как дубль, а пилот — как вся система целиком.
   */
  footnote: string;
  tiers: readonly OfferTier[];
}

/**
 * Ссылки в карточках ведут на страницы своего языка: с /en/for-small-business нельзя
 * уводить англоязычного клиента на русский /agent-os (это то же правило, по
 * которому собран EN-подвал, см. components/site-footer.tsx).
 *
 * SMB ведёт на сам хаб: /for-small-business — и есть эта покупка. На хабе
 * PricingLadder подменяет ссылку на якорь #offer, чтобы клиент не перезагружал
 * страницу с нуля.
 */
export const OFFER_LADDER: Record<'ru' | 'en', OfferLadderCopy> = {
  ru: {
    eyebrow: '/ Продукты',
    title: 'Выберите уровень автоматизации',
    lead: 'От готового сайта с консьержем до полноценной операционной системы для корпорации.',
    popular: 'Популярный',
    footnote:
      'Пилот Agent OS — от $5,000. Полное внедрение Enterprise — от $100,000: Discovery, архитектура и SLA.',
    tiers: [
      {
        id: 'smb',
        target: 'Малый бизнес (SMB)',
        // Бывший Lead Gen System: тот же оффер и та же цена, переименован в
        // «Клиентский поток», чтобы убрать SaaS-жаргон. Меню использует это же
        // имя, а лендинг /ai-search продаёт AI Search (data/lead-gen.ts).
        title: 'Клиентский поток',
        price: '$1,000 setup + $300/mo',
        features: ['Сайт под ключ', 'AI-консьерж 24/7', 'Заявки в Telegram'],
        cta: 'Запустить',
        href: '/for-small-business',
      },
      {
        id: 'mid',
        target: 'Средний бизнес (Mid-Market)',
        title: 'Agent OS',
        price: 'от $5,000 (Пилот)',
        features: [
          'Кастомные агенты (Sales, Support)',
          'Интеграция с CRM (Bitrix, Altegio)',
          'Панель управления (Control Plane)',
        ],
        cta: 'Запустить пилот',
        href: '/agent-os',
        popular: true,
      },
      {
        id: 'enterprise',
        target: 'Крупный бизнес (Enterprise)',
        title: 'Enterprise AI',
        price: 'от $100,000',
        features: ['Мульти-агентная сеть', 'HITL & Безопасность (RLS)', 'Выделенная поддержка (SLA)'],
        cta: 'Обсудить',
        href: '/enterprise',
      },
    ],
  },
  en: {
    eyebrow: '/ Products',
    title: 'Choose your level of automation',
    lead: 'From a turnkey website with a concierge to a full operating system for the enterprise.',
    popular: 'Popular',
    footnote:
      'Agent OS pilot — from $5,000. Full Enterprise implementation — from $100,000: discovery, architecture and SLA.',
    tiers: [
      {
        id: 'smb',
        target: 'Small business (SMB)',
        // Formerly Lead Gen System: same offer and price, renamed to Client Flow
        // to drop the SaaS jargon. The menu and /en/ai-search use the same name.
        title: 'Client Flow',
        price: '$1,000 setup + $300/mo',
        features: ['Turnkey website', 'AI concierge 24/7', 'Leads to Telegram'],
        cta: 'Start',
        href: '/en/for-small-business',
      },
      {
        id: 'mid',
        target: 'Mid-market',
        title: 'Agent OS',
        price: 'from $5,000 (Pilot)',
        features: ['Custom agents (Sales, Support)', 'CRM integration (Bitrix, Altegio)', 'Control Plane dashboard'],
        cta: 'Start pilot',
        href: '/en/agent-os',
        popular: true,
      },
      {
        id: 'enterprise',
        target: 'Large business (Enterprise)',
        title: 'Enterprise AI',
        price: 'from $100,000',
        features: ['Multi-agent network', 'HITL & security (RLS)', 'Dedicated support (SLA)'],
        cta: 'Discuss',
        href: '/en/enterprise',
      },
    ],
  },
};
