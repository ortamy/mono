/**
 * Copy for the Agent Marketplace smoke-test landing (RU / EN).
 *
 * Every visible string of `/marketplace` and `/en/marketplace` lives here so the
 * two locales cannot drift: the page is English-first and the Russian route is
 * the same structure with a translated dictionary. The client-side waitlist form
 * imports the same dictionary instead of receiving copy as props — functions are
 * not serializable across the server/client boundary.
 *
 * Product names (Sales Agent, HR Agent, Support Agent) stay English in both
 * locales: they are product names, not interface copy.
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

export interface WaitlistCopy {
  label: string;
  placeholder: string;
  submit: string;
  sending: string;
  hint: string;
  invalid: string;
  failed: string;
  serviceDown: string;
  successTitle: string;
  successText: (email: string) => string;
  changeEmail: string;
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
    secondary: string;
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
  steps: {
    eyebrow: string;
    title: string;
    lead: string;
    items: readonly MarketplaceStep[];
  };
  waitlist: {
    eyebrow: string;
    title: string;
    lead: string;
    points: readonly string[];
    note: string;
  };
  form: WaitlistCopy;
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
        'Готовые AI-агенты для продаж, HR и поддержки: подключаются как приложения, без сборки с нуля. Оставьте email — пришлём приглашение, когда откроем каталог.',
    },
    hero: {
      badge: 'Бета · каталог',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      subtext:
        'Готовые агенты для вашего бизнеса: подключаются как приложения и запускаются в тот же день.',
      primary: 'Занять место',
      secondary: 'Смотреть агентов',
      note: 'Подключение — по заявке: выберите тариф и отправьте заявку из карточки.',
      mock: {
        label: 'Каталог',
        search: 'Найти агента',
        status: 'Бета',
        footer: '3 тарифа · подключение по заявке',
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
          title: 'Оставьте email',
          text: 'Напишем, когда каталог откроется, и пришлём приглашение.',
        },
        {
          num: '02',
          title: 'Выберите агента',
          text: 'Настройте под свою базу знаний и процессы — без разработки.',
        },
        {
          num: '03',
          title: 'Подключите каналы',
          text: 'Сайт, Telegram, CRM. Агент работает, вы видите отчёты.',
        },
      ],
    },
    waitlist: {
      eyebrow: '/ Ранний доступ',
      title: 'Ранний доступ.',
      lead: 'Открываем каталог по приглашениям. Оставьте email — напишем один раз, когда будет доступ.',
      points: ['Приглашение на почту', 'Доступ к каталогу', 'Поможем с настройкой'],
      note: 'Никакого спама: пишем только по делу и не передаём адрес третьим лицам.',
    },
    form: {
      label: 'Email для приглашения',
      placeholder: 'you@company.com',
      submit: 'Занять место',
      sending: 'Отправляем',
      hint: 'Одно письмо. Без рассылок и передачи адреса.',
      invalid: 'Проверьте адрес — в нём опечатка.',
      failed: 'Не удалось записать. Попробуйте ещё раз.',
      serviceDown: 'Сервис временно недоступен.',
      successTitle: 'Вы в списке',
      successText: (email) => `Напишем на ${email}, когда откроем каталог.`,
      changeEmail: 'Указать email',
    },
    catalog: {
      eyebrow: '/ Каталог',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      lead: 'Готовые агенты для аудита, продаж и поддержки: подключаются как приложения и запускаются в тот же день.',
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
      emptyTitle: 'Каталог открывается',
      emptyText:
        'Первый агент уже собран: AX-дизайнер проверяет, сможет ли внешний агент выполнить задачу на вашем сайте. Доступ открываем по приглашениям.',
      emptyCta: 'Лист ожидания',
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
      runs: (value) => (value === null ? 'Безлимит запусков' : `${value} запусков в месяц`),
      safetyRuns: (value) =>
        value === null ? 'Безлимит безопасных прогонов' : `${value} безопасных прогонов в день`,
      pages: (value) => (value === null ? 'Безлимит страниц' : `${value} страниц за запуск`),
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
        'Ready-made AI agents for sales, HR and support — installed like apps, without building from scratch. Leave your email and get an invitation when the catalog opens.',
    },
    hero: {
      badge: 'Beta · catalog',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      subtext:
        'Plug and play agents for your business — installed like apps and live the same day.',
      primary: 'Join waitlist',
      secondary: 'Browse agents',
      note: 'Access by request: pick a plan and send a request from the product card.',
      mock: {
        label: 'Catalog',
        search: 'Find an agent',
        status: 'Beta',
        footer: '3 plans · access by request',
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
          title: 'Leave your email',
          text: 'We will write when the catalog opens and send an invitation.',
        },
        {
          num: '02',
          title: 'Pick an agent',
          text: 'Configure it around your knowledge base and processes — no code.',
        },
        {
          num: '03',
          title: 'Connect channels',
          text: 'Website, Telegram, CRM. The agent works, you see the reports.',
        },
      ],
    },
    waitlist: {
      eyebrow: '/ Early access',
      title: 'Early access.',
      lead: 'We are opening the catalog by invitation. Leave your email — we will write once when access is ready.',
      points: ['Invitation by email', 'Access to the catalog', 'Help with setup'],
      note: 'No spam: we only write when it matters and never share your address.',
    },
    form: {
      label: 'Email for an invitation',
      placeholder: 'you@company.com',
      submit: 'Join waitlist',
      sending: 'Sending',
      hint: 'One email. No newsletter, no sharing your address.',
      invalid: 'Check the address — there is a typo in it.',
      failed: 'Could not save your spot. Please try again.',
      serviceDown: 'The service is temporarily unavailable.',
      successTitle: 'You are on the list',
      successText: (email) => `We will write to ${email} when the catalog opens.`,
      changeEmail: 'Change email',
    },
    catalog: {
      eyebrow: '/ Catalog',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      lead: 'Ready-made agents for audit, sales and support — installed like apps and live the same day.',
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
      emptyTitle: 'The catalog is opening',
      emptyText:
        'The first agent is already built: the AX designer checks whether an external agent can complete a task on your site. Access opens by invitation.',
      emptyCta: 'Join waitlist',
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
      open: (name) => `Open the product page: ${name}`,
      from: 'from',
      onRequest: 'On request',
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
