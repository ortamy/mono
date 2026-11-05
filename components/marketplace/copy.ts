/**
 * Copy for the Agent Marketplace (RU / EN).
 *
 * Every visible string of `/marketplace`, `/en/marketplace` and the «Готовые
 * агенты» home block lives here so the two locales cannot drift: both routes are
 * the same structure with a translated dictionary. Client components (catalog,
 * product modal, request form) import the same dictionary instead of receiving
 * copy as props — functions are not serializable across the server/client
 * boundary.
 *
 * Product names stay close to their product identity in both locales: they are
 * names, not interface copy.
 */

export type MarketplaceLang = 'ru' | 'en';

export type AgentIcon = 'sales' | 'hr' | 'support';

export interface MarketplaceAgentCard {
  icon: AgentIcon;
  category: string;
  name: string;
  desc: string;
  points: readonly string[];
  status: string;
}

export interface MarketplaceStep {
  num: string;
  title: string;
  text: string;
}

export interface MarketplaceCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    title: string;
    titleMuted: string;
    subtext: string;
    primary: string;
    note: string;
    mock: {
      label: string;
      search: string;
      status: string;
      footer: string;
    };
  };
  agents: {
    eyebrow: string;
    title: string;
    lead: string;
    cards: readonly MarketplaceAgentCard[];
  };
  /** Секция «Рекомендуемые» над сеткой каталога. */
  featured: {
    eyebrow: string;
    title: string;
    lead: string;
  };
  /** Блок «Готовые агенты» на главной странице сайта. */
  landing: {
    eyebrow: string;
    title: string;
    lead: string;
    cta: string;
    note: string;
  };
  steps: {
    eyebrow: string;
    title: string;
    lead: string;
    items: readonly MarketplaceStep[];
  };
  /** Форма заявки для товаров без цены («По запросу»). */
  request: MarketplaceRequestCopy;
  /** Витрина: заголовок, поиск, фильтры, состояния загрузки/пустоты/ошибки. */
  catalog: MarketplaceCatalogCopy;
  /** Карточка товара в сетке. */
  card: MarketplaceCardCopy;
  /** Модалка товара и заказ. */
  product: MarketplaceProductCopy;
  /** Подписи лимитов тарифа. */
  limits: MarketplaceLimitCopy;
  /** «Мои агенты» в кабинете. */
  myAgents: MarketplaceMyAgentsCopy;
}

/**
 * Заявка на агента без цены.
 *
 * Поля минимума: имя и один контакт. Телефон не требуем — товар B2B, и лишний
 * вопрос на витрине стоит дороже, чем сэкономленный лид. Тариф спрашиваем
 * списком, чтобы в заявке было видно, какой уровень доступа человек выбрал.
 */
export interface MarketplaceRequestCopy {
  formTitle: string;
  formLead: string;
  nameLabel: string;
  namePlaceholder: string;
  contactLabel: string;
  contactPlaceholder: string;
  contactHint: string;
  commentLabel: string;
  commentPlaceholder: string;
  tierLabel: string;
  submit: string;
  sending: string;
  successTitle: string;
  successText: (contact: string) => string;
  close: string;
  errorRequired: string;
  errorContact: string;
  errorGeneric: string;
  serviceDown: string;
}


/**
 * Категории каталога.
 *
 * Ключ — `category` из БД (слаг), значение — подпись. Неизвестная категория
 * печатается как есть: лучше показать `payments`, чем «Другое» и потерять
 * смысл. Список пополняется вместе с каталогом, а не в компоненте.
 */
export interface MarketplaceCatalogCopy {
  eyebrow: string;
  /** Заголовок hero. */
  title: string;
  titleMuted: string;
  lead: string;
  /** Заголовок и лид секции каталога: hero уже сказал позиционирование. */
  sectionTitle: string;
  sectionLead: string;
  searchLabel: string;
  searchPlaceholder: string;
  categoryLabel: string;
  allCategories: string;
  sortLabel: string;
  sorts: Record<'popular' | 'price-asc' | 'price-desc', string>;
  resultCount: (shown: number, total: number) => string;
  loading: string;
  emptyTitle: string;
  emptyText: string;
  emptyCta: string;
  filterEmptyTitle: string;
  filterEmptyText: string;
  resetFilters: string;
  errorTitle: string;
  errorText: string;
  retry: string;
  categories: Record<string, string>;
}

export interface MarketplaceCardCopy {
  more: string;
  /** aria-label карточки: «Открыть карточку: AX-дизайнер». */
  open: (name: string) => string;
  from: string;
  onRequest: string;
  /** Действие на карточке, когда у товара есть цена. */
  buy: string;
  /** Действие на карточке, когда цена не назначена. */
  request: string;
  badgeNew: string;
  badgeHit: string;
  terms: (days: number | null) => string;
}

export interface MarketplaceProductCopy {
  descriptionTitle: string;
  featuresTitle: string;
  tiersTitle: string;
  tiersLead: string;
  noTiers: string;
  connect: string;
  sending: string;
  authRequired: string;
  loginCta: string;
  orderError: string;
  rateLimited: string;
  sentTitle: string;
  sentText: (orderId: string) => string;
  sentClose: string;
}

export interface MarketplaceLimitCopy {
  runs: (value: number | null) => string;
  safetyRuns: (value: number | null) => string;
  pages: (value: number | null) => string;
  modes: (items: string[]) => string;
  artifacts: (items: string[]) => string;
  priceOnRequest: string;
  term: (days: number | null) => string;
}

export interface MarketplaceMyAgentsCopy {
  title: string;
  lead: string;
  back: string;
  loading: string;
  emptyTitle: string;
  emptyText: string;
  emptyCta: string;
  launch: string;
  expired: string;
  expiresOn: (date: string) => string;
  forever: string;
  usedLabel: string;
  usedOf: (used: number, limit: number) => string;
  unlimitedLabel: string;
  tierLabel: string;
  statuses: Record<'active' | 'suspended' | 'expired' | 'revoked', string>;
  /** «5 возможностей» — что даёт тариф, без перечисления в карточке. */
  capabilities: (count: number) => string;
  errorTitle: string;
  errorText: string;
  retry: string;
}

const COPY: Record<MarketplaceLang, MarketplaceCopy> = {
  ru: {
    meta: {
      title: 'Магазин AI-агентов',
      description:
        'Готовые AI-агенты для аудита, маркетинга, поддержки и HR: подключаются как приложения, без сборки с нуля. AX-дизайнер по подписке, остальные агенты — по заявке.',
    },
    hero: {
      badge: 'Бета · каталог',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      subtext:
        'Готовые агенты для вашего бизнеса: подключаются как приложения и запускаются в тот же день.',
      primary: 'Смотреть агентов',
      note: 'AX-дизайнер подключается по подписке, остальные агенты — по заявке: выберите тариф в карточке.',
      mock: {
        label: 'Каталог',
        search: 'Найти агента',
        status: 'Бета',
        footer: '8 агентов · 3 тарифа',
      },
    },
    agents: {
      eyebrow: '/ Каталог',
      title: 'Первые три агента.',
      lead: 'Собираем то, что чаще всего просят у студии. Каталог откроется по приглашениям — ниже то, что уже в работе.',
      cards: [
        {
          icon: 'sales',
          category: '5 запусков в месяц',
          name: 'Standard',
          desc: 'DOM-снимок и карта действий',
          points: ['DOM-снимок и карта действий'],
          status: '',
        },
        {
          icon: 'hr',
          category: 'Безлимит запусков',
          name: 'Mindful',
          desc: 'Правки семантики и приёмка',
          points: ['Правки семантики и приёмка'],
          status: '',
        },
        {
          icon: 'support',
          category: 'Артефакты и приоритет',
          name: 'Super Smart',
          desc: 'JSON-LD, llms.txt и capability-манифест',
          points: ['JSON-LD, llms.txt и capability-манифест'],
          status: '',
        },
      ],
    },
    steps: {
      eyebrow: '/ Как это работает',
      title: 'Три шага до запуска.',
      lead: 'Без разработки и интеграций на старте.',
      items: [
        {
          num: '01',
          title: 'Выберите агента',
          text: 'Каталог, категории и три тарифа: цена и лимиты видны до заявки.',
        },
        {
          num: '02',
          title: 'Оставьте заявку',
          text: 'Если цена не назначена — пришлём счёт и подключим после оплаты.',
        },
        {
          num: '03',
          title: 'Подключите каналы',
          text: 'Сайт, Telegram, CRM. Агент работает, вы видите отчёты.',
        },
      ],
    },
    featured: {
      eyebrow: '/ Рекомендуемые',
      title: 'С чего начать.',
      lead: 'Три агента, которые чаще всего закрывают первый сценарий.',
    },
    landing: {
      eyebrow: '/ Готовые агенты',
      title: 'Магазин AI-агентов',
      lead: 'Готовые агенты вместо разработки с нуля: аудит сайта под AI-агентов, AEO-видимость, соответствие требованиям, поддержка и HR-аутрич.',
      cta: 'В магазин',
      note: 'AX-дизайнер — по подписке от $99 в месяц. Остальные агенты — по заявке.',
    },
    request: {
      formTitle: 'Оставьте заявку',
      formLead: 'Цена этого агента согласуется индивидуально. Напишите, и мы вернёмся с расчётом.',
      nameLabel: 'Имя',
      namePlaceholder: 'Как к вам обращаться',
      contactLabel: 'Email или Telegram',
      contactPlaceholder: 'you@company.com или @username',
      contactHint: 'Один контакт — туда и ответим.',
      commentLabel: 'Задача',
      commentPlaceholder: 'Что хотите проверить или автоматизировать',
      tierLabel: 'Интересующий тариф',
      submit: 'Отправить заявку',
      sending: 'Отправляем',
      successTitle: 'Заявка отправлена',
      successText: (contact) => `Ответим на ${contact} — обычно в течение рабочего дня.`,
      close: 'Закрыть',
      errorRequired: 'Заполните имя и контакт.',
      errorContact: 'Укажите email или Telegram.',
      errorGeneric: 'Не удалось отправить заявку. Попробуйте ещё раз.',
      serviceDown: 'Сервис временно недоступен.',
    },
    catalog: {
      eyebrow: '/ Каталог',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      lead: 'Готовые агенты для аудита, маркетинга, поддержки и HR: подключаются как приложения и запускаются в тот же день.',
      sectionTitle: 'Агенты в каталоге',
      sectionLead: 'Фильтруйте по категории и сортируйте по цене — карточка откроет тарифы и лимиты.',
      searchLabel: 'Поиск по каталогу',
      searchPlaceholder: 'Найти агента',
      categoryLabel: 'Категория',
      allCategories: 'Все',
      sortLabel: 'Сортировка',
      sorts: {
        popular: 'Популярные',
        'price-asc': 'Сначала дешевле',
        'price-desc': 'Сначала дороже',
      },
      resultCount: (shown, total) => (shown === total ? `${shown} агентов` : `${shown} из ${total}`),
      loading: 'Загружаем каталог',
      emptyTitle: 'Каталог наполняется',
      emptyText:
        'Агенты уже собраны, но карточки ещё не опубликованы. Оставьте заявку — расскажем, что подойдёт под вашу задачу.',
      emptyCta: 'Оставить заявку',
      filterEmptyTitle: 'Ничего не найдено',
      filterEmptyText: 'Сбросьте фильтры или измените запрос.',
      resetFilters: 'Сбросить',
      errorTitle: 'Каталог не ответил',
      errorText: 'Сервис временно недоступен. Обновите страницу через минуту.',
      retry: 'Повторить',
      categories: {
        audit: 'Аудит',
        sales: 'Продажи',
        support: 'Поддержка',
        marketing: 'Маркетинг',
        hr: 'HR',
        ops: 'Операции',
        analytics: 'Аналитика',
        security: 'Безопасность',
        other: 'Другое',
      },
    },
    card: {
      more: 'Подробнее',
      open: (name) => `Открыть карточку: ${name}`,
      from: 'от',
      onRequest: 'По запросу',
      buy: 'Купить',
      request: 'Оставить заявку',
      badgeNew: 'NEW',
      badgeHit: 'ХИТ',
      terms: (days) => (days === null ? 'Бессрочно' : `${days} дней`),
    },
    product: {
      descriptionTitle: 'Что делает',
      featuresTitle: 'Что входит',
      tiersTitle: 'Тарифы',
      tiersLead: 'Один агент, три уровня доступа. Тариф можно повысить в любой момент.',
      noTiers: 'Тарифы ещё не опубликованы',
      connect: 'Подключить',
      sending: 'Отправляем',
      authRequired: 'Войдите в кабинет, чтобы отправить заявку на подключение.',
      loginCta: 'Войти',
      orderError: 'Не удалось отправить заявку. Попробуйте ещё раз.',
      rateLimited: 'Слишком много заявок подряд. Попробуйте позже.',
      sentTitle: 'Заявка отправлена',
      sentText: (orderId) =>
        `Номер заявки ${orderId}. Ответим в Telegram или на почту — обычно в течение рабочего дня.`,
      sentClose: 'Понятно',
    },
    limits: {
      // Подпись впереди числа: «Запусков в месяц: 4» вместо «4 запусков в
      // месяц». Согласование числительных в русском не выводится из шаблона, а
      // лимиты приходят из БД любыми числами (1, 2, 5), поэтому форма с
      // двоеточием — единственная, которая не врёт ни на одном значении.
      runs: (value) => (value === null ? 'Безлимит запусков' : `Запусков в месяц: ${value}`),
      safetyRuns: (value) =>
        value === null ? 'Безлимит безопасных прогонов' : `Безопасных прогонов в день: ${value}`,
      pages: (value) => (value === null ? 'Безлимит страниц' : `Страниц за запуск: ${value}`),
      modes: (items) => `Режимы: ${items.join(', ')}`,
      artifacts: (items) => `Артефакты: ${items.join(', ')}`,
      priceOnRequest: 'По запросу',
      term: (days) => (days === null ? 'Бессрочный доступ' : `Доступ ${days} дней`),
    },
    myAgents: {
      title: 'Мои агенты',
      lead: 'Купленные и подключённые агенты: тариф, срок действия и остаток лимита.',
      back: 'В кабинет',
      loading: 'Загружаем агентов',
      emptyTitle: 'Пока нет агентов',
      emptyText: 'Выберите агента в магазине — после подключения он появится здесь.',
      emptyCta: 'Открыть магазин',
      launch: 'Запустить',
      expired: 'Доступ истёк',
      expiresOn: (date) => `До ${date}`,
      forever: 'Бессрочный доступ',
      usedLabel: 'Использовано',
      usedOf: (used, limit) => `${used} из ${limit}`,
      unlimitedLabel: 'Безлимит',
      tierLabel: 'Тариф',
      statuses: {
        active: 'Активен',
        suspended: 'Приостановлен',
        expired: 'Истёк',
        revoked: 'Отозван',
      },
      capabilities: (count) => {
        const mod10 = count % 10;
        const mod100 = count % 100;
        const word =
          mod10 === 1 && mod100 !== 11
            ? 'возможность'
            : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
              ? 'возможности'
              : 'возможностей';
        return `${count} ${word}`;
      },
      errorTitle: 'Не удалось загрузить агентов',
      errorText: 'Сервис временно недоступен. Попробуйте ещё раз.',
      retry: 'Повторить',
    },
  },
  en: {
    meta: {
      title: 'AI Agent Marketplace',
      description:
        'Ready-made AI agents for audit, marketing, support and HR — installed like apps, without building from scratch. AX Designer by subscription, other agents by request.',
    },
    hero: {
      badge: 'Beta · catalog',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      subtext:
        'Plug and play agents for your business — installed like apps and live the same day.',
      primary: 'Browse agents',
      note: 'AX Designer is sold by subscription, other agents by request: pick a plan in the product card.',
      mock: {
        label: 'Catalog',
        search: 'Find an agent',
        status: 'Beta',
        footer: '8 agents · 3 plans',
      },
    },
    agents: {
      eyebrow: '/ Catalog',
      title: 'The first three agents.',
      lead: 'We are building what businesses ask for most. The catalog opens by invitation — here is what is already in progress.',
      cards: [
        {
          icon: 'sales',
          category: '5 runs per month',
          name: 'Standard',
          desc: 'DOM snapshot and action map',
          points: ['DOM snapshot and action map'],
          status: '',
        },
        {
          icon: 'hr',
          category: 'Unlimited runs',
          name: 'Mindful',
          desc: 'Semantic fixes and acceptance',
          points: ['Semantic fixes and acceptance'],
          status: '',
        },
        {
          icon: 'support',
          category: 'Artifacts and priority',
          name: 'Super Smart',
          desc: 'JSON-LD, llms.txt and capability manifest',
          points: ['JSON-LD, llms.txt and capability manifest'],
          status: '',
        },
      ],
    },
    steps: {
      eyebrow: '/ How it works',
      title: 'Three steps to launch.',
      lead: 'No development or integrations at the start.',
      items: [
        {
          num: '01',
          title: 'Pick an agent',
          text: 'Catalogue, categories and three plans: price and limits are visible before the request.',
        },
        {
          num: '02',
          title: 'Send a request',
          text: 'If no price is set, we send an invoice and connect the agent after payment.',
        },
        {
          num: '03',
          title: 'Connect channels',
          text: 'Website, Telegram, CRM. The agent works, you see the reports.',
        },
      ],
    },
    featured: {
      eyebrow: '/ Recommended',
      title: 'Where to start.',
      lead: 'Three agents that cover the first scenario most often.',
    },
    landing: {
      eyebrow: '/ Ready-made agents',
      title: 'AI agent store',
      lead: 'Ready-made agents instead of building from scratch: an AI-agent site audit, AEO visibility, compliance, support quality and HR outreach.',
      cta: 'Open store',
      note: 'AX Designer by subscription from $99 a month. Other agents by request.',
    },
    request: {
      formTitle: 'Send a request',
      formLead: 'This agent is priced individually. Tell us about the task and we will come back with a quote.',
      nameLabel: 'Name',
      namePlaceholder: 'How should we address you',
      contactLabel: 'Email or Telegram',
      contactPlaceholder: 'you@company.com or @username',
      contactHint: 'One contact — that is where we reply.',
      commentLabel: 'Task',
      commentPlaceholder: 'What you want to check or automate',
      tierLabel: 'Plan of interest',
      submit: 'Send request',
      sending: 'Sending',
      successTitle: 'Request sent',
      successText: (contact) => `We will reply to ${contact} — usually within one business day.`,
      close: 'Close',
      errorRequired: 'Fill in your name and contact.',
      errorContact: 'Add an email or Telegram.',
      errorGeneric: 'Could not send the request. Please try again.',
      serviceDown: 'The service is temporarily unavailable.',
    },
    catalog: {
      eyebrow: '/ Catalog',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      lead: 'Ready-made agents for audit, marketing, support and HR — installed like apps and live the same day.',
      sectionTitle: 'Agents in the catalog',
      sectionLead: 'Filter by category and sort by price — a card opens plans and limits.',
      searchLabel: 'Search the catalog',
      searchPlaceholder: 'Find an agent',
      categoryLabel: 'Category',
      allCategories: 'All',
      sortLabel: 'Sort',
      sorts: {
        popular: 'Popular',
        'price-asc': 'Cheapest first',
        'price-desc': 'Most expensive',
      },
      resultCount: (shown, total) => (shown === total ? `${shown} agents` : `${shown} of ${total}`),
      loading: 'Loading the catalog',
      emptyTitle: 'The catalog is filling up',
      emptyText:
        'The agents are built, but the cards are not published yet. Send a request and we will tell you what fits your task.',
      emptyCta: 'Send request',
      filterEmptyTitle: 'Nothing found',
      filterEmptyText: 'Reset the filters or change the query.',
      resetFilters: 'Reset',
      errorTitle: 'The catalog did not respond',
      errorText: 'The service is temporarily unavailable. Refresh the page in a minute.',
      retry: 'Retry',
      categories: {
        audit: 'Audit',
        sales: 'Sales',
        support: 'Support',
        marketing: 'Marketing',
        hr: 'HR',
        ops: 'Operations',
        analytics: 'Analytics',
        security: 'Security',
        other: 'Other',
      },
    },
    card: {
      more: 'Details',
      open: (name) => `Open the product card: ${name}`,
      from: 'from',
      onRequest: 'On request',
      buy: 'Buy',
      request: 'Send request',
      badgeNew: 'NEW',
      badgeHit: 'HIT',
      terms: (days) => (days === null ? 'Perpetual' : `${days} days`),
    },
    product: {
      descriptionTitle: 'What it does',
      featuresTitle: "What's included",
      tiersTitle: 'Plans',
      tiersLead: 'One agent, three levels of access. You can upgrade at any time.',
      noTiers: 'Plans are not published yet',
      connect: 'Connect',
      sending: 'Sending',
      authRequired: 'Sign in to your account to request this agent.',
      loginCta: 'Sign in',
      orderError: 'Could not send the request. Please try again.',
      rateLimited: 'Too many requests in a row. Please try later.',
      sentTitle: 'Request sent',
      sentText: (orderId) =>
        `Request ${orderId}. We will reply on Telegram or by email — usually within one business day.`,
      sentClose: 'Got it',
    },
    limits: {
      runs: (value) => (value === null ? 'Unlimited runs' : `${value} runs per month`),
      safetyRuns: (value) =>
        value === null ? 'Unlimited safety runs' : `${value} safety runs per day`,
      pages: (value) => (value === null ? 'Unlimited pages' : `${value} pages per run`),
      modes: (items) => `Modes: ${items.join(', ')}`,
      artifacts: (items) => `Artifacts: ${items.join(', ')}`,
      priceOnRequest: 'On request',
      term: (days) => (days === null ? 'Perpetual access' : `${days} days of access`),
    },
    myAgents: {
      title: 'My agents',
      lead: 'Purchased and connected agents: plan, access period and remaining quota.',
      back: 'Back to dashboard',
      loading: 'Loading agents',
      emptyTitle: 'No agents yet',
      emptyText: 'Pick an agent in the marketplace — it will appear here after it is connected.',
      emptyCta: 'Open marketplace',
      launch: 'Launch',
      expired: 'Access expired',
      expiresOn: (date) => `Until ${date}`,
      forever: 'Perpetual access',
      usedLabel: 'Used',
      usedOf: (used, limit) => `${used} of ${limit}`,
      unlimitedLabel: 'Unlimited',
      tierLabel: 'Plan',
      statuses: {
        active: 'Active',
        suspended: 'Suspended',
        expired: 'Expired',
        revoked: 'Revoked',
      },
      capabilities: (count) => `${count} ${count === 1 ? 'capability' : 'capabilities'}`,
      errorTitle: 'Could not load agents',
      errorText: 'The service is temporarily unavailable. Please try again.',
      retry: 'Retry',
    },
  },
};

export function marketplaceCopy(lang: MarketplaceLang): MarketplaceCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
