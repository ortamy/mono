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
    /**
     * Поиск в центрированном hero (визуал — как поле аудита на `/ai-search`).
     *
     * Значение `q` живёт в URL (`/marketplace?q=…`), поэтому ссылку на выдачу
     * можно переслать, а кнопки «назад/вперёд» возвращают прошлый запрос.
     */
    search: {
      /** sr-only подпись поля: плейсхолдер не заменяет label. */
      label: string;
      placeholder: string;
      /** Кнопка внутри поля — не длиннее двух слов (RULES §1). */
      submit: string;
      /** Подсказка под полем: что произойдёт по Enter. */
      hint: string;
      /** Мелкий дисклеймер под формой. */
      disclaimer: string;
      /** Подпись строки быстрых запросов под полем. */
      quickLabel: string;
      /** Быстрые запросы: ссылки в каталог с `?q=`. */
      quick: readonly string[];
      /** Заголовок списка подсказок в дропдауне. */
      suggestions: string;
      /** Пустой результат автокомплита. */
      empty: string;
      /** Ссылка «все результаты» в дропдауне. */
      all: string;
    };
    /**
     * Пилюли доверия под заголовком. Числа приходят из каталога, а не из
     * литералов: витрина не должна обещать агентов, которых уже нет.
     */
    trust: {
      noSignup: string;
      agents: (count: number) => string;
      fromPrice: (price: string) => string;
    };
  };
  agents: {
    eyebrow: string;
    title: string;
    lead: string;
    cards: readonly MarketplaceAgentCard[];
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
  /** Checkout: сводка, методы оплаты, промокод, счёт. */
  checkout: MarketplaceCheckoutCopy;
  /** Подписи лимитов тарифа. */
  limits: MarketplaceLimitCopy;
  /** «Мои агенты» в кабинете. */
  myAgents: MarketplaceMyAgentsCopy;
  /** Детальная страница агента/связки. */
  detail: MarketplaceDetailCopy;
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
  badgeBundle: string;
  /** Ранний доступ: бейдж рядом с названием товара. */
  badgeBeta: string;
  /** Анонс: «В разработке» — карточка есть, покупки нет (`STUB_AGENT_SLUGS`). */
  badgeStub: string;
  /** Действие карточки-анонса вместо «Купить»: цена видна, кнопка выключена. */
  comingSoon: string;
  /** Бейдж подписки Agent OS (`kind: 'subscription'`). */
  subscription: string;
  /** Период подписки для цены: «/мес». */
  perMonth: string;
  /** Как товар доводится до клиента (`delivery_mode`, миграция 103). */
  deliverySelf: string;
  deliveryAssisted: string;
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
  /** Подпись Super Smart: продаётся только через отдел продаж (этап 3). */
  priceContactSales: string;
  term: (days: number | null) => string;
}

export interface MarketplaceDetailCopy {
  breadcrumbHome: string;
  breadcrumbCatalog: string;
  aboutTitle: string;
  featuresTitle: string;
  howTitle: string;
  howSteps: readonly { title: string; text: string }[];
  /**
   * Шаги «Как это работает» для разового товара (`isOneTime`): покупка не
   * начинается с подключения Agent OS, поэтому общий сценарий здесь был бы
   * инструкцией к другому продукту.
   */
  howStepsOneTime: readonly { title: string; text: string }[];
  bundleTitle: string;
  bundleLead: string;
  bundleTotal: string;
  bundleSave: (save: string, percent: number) => string;
  tiersTitle: string;
  tiersLead: string;
  faqTitle: string;
  faq: readonly { q: string; a: string }[];
  /**
   * FAQ для разового товара (`isOneTime`): отвечает «подписка не нужна» вместо
   * правила «Agent OS — обязательная база». Остальные SKU используют `faq`.
   */
  faqOneTime: readonly { q: string; a: string }[];
  relatedTitle: string;
  buy: string;
  /** Плашка раннего доступа в заголовке детальной страницы. */
  betaNote: string;
  /** Хвост плашки-ссылка: «… — напишите нам». */
  betaContact: string;
  /** Плашка анонса: карточка опубликована, но покупки ещё нет. */
  stubNote: string;
  /** Подсказка у выключенной кнопки «Купить» на карточке-анонсе. */
  stubHint: string;
  connectOs: string;
  osPrice: string;
  osGateTitle: string;
  osGateText: string;
  osCredits: string;
  /**
   * Срок для разового товара (`isOneTime`): у отчёта нет подписки, поэтому
   * «Доступ 30 дней» здесь было бы неправдой.
   */
  oneTime: string;
  conflictTitle: string;
  conflictText: (name: string) => string;
  ownedTitle: string;
  ownedText: string;
  openDashboard: string;
  backToCatalog: string;
}

export interface MarketplaceCheckoutCopy {
  title: (name: string) => string;
  description: string;
  summaryTitle: string;
  limitsTitle: string;
  featuresTitle: string;
  methodsTitle: string;
  methodCrypto: string;
  methodCryptoHint: string;
  methodBank: string;
  methodBankHint: string;
  cryptoUnavailable: string;
  promoLink: string;
  promoLabel: string;
  promoPlaceholder: string;
  promoApply: string;
  promoApplied: (code: string, percent: number) => string;
  promoRemove: string;
  promoError: string;
  subtotal: string;
  discount: (percent: number) => string;
  total: string;
  pay: string;
  paying: string;
  /** Мелкий дисклеймер в checkout для товаров в раннем доступе. */
  betaDisclaimer: string;
  activateNote: string;
  bankNote: string;
  invoiceTitle: string;
  addressLabel: string;
  copyAddress: string;
  copied: string;
  qrAlt: string;
  waiting: string;
  expiresIn: (minutes: number) => string;
  cryptoWarning: string;
  bankRecipient: string;
  bankName: string;
  bankIban: string;
  bankSwift: string;
  bankReference: string;
  bankPurpose: (reference: string) => string;
  bankNoRequisites: string;
  bankWaiting: string;
  paidTitle: string;
  paidText: (date: string) => string;
  paidForever: string;
  doneCta: string;
  refresh: string;
  retry: string;
  back: string;
  authTitle: string;
  /**
   * Тот же экран входа, но для разового товара: человек покупает отчёт, а не
   * подписку на платформу — формулировка про «оплатить» здесь читалась бы как
   * подписка.
   */
  authReportTitle: string;
  loginCta: string;
  rateText: string;
  genericError: string;
  orderLabel: string;
  /** Нет активной Agent OS: покупка агента закрыта до подписки. */
  osRequiredTitle: string;
  osRequiredText: string;
  /** Кнопка ≤ 2 слов; цена идёт отдельной строкой. */
  connectOs: string;
  osPrice: string;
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
  /** Ссылка на историю прогонов. */
  history: string;
  /** Кнопка assisted-товара: бриф вместо self-serve запуска. */
  request: string;
  /** У AEO уже есть готовый отчёт: открыть его вместо новой заявки. */
  openReport: string;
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
        'Готовые AI-агенты для аудита, маркетинга, поддержки, продаж и HR: подключаются как приложения, без сборки с нуля. Подписка от $49 в месяц.',
    },
    hero: {
      badge: 'Бета · каталог',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      subtext:
        'Готовые агенты для вашего бизнеса: подключаются как приложения и запускаются в тот же день.',
      primary: 'Смотреть агентов',
      note: 'Подключение — по заявке: выберите тариф в карточке, Standard от $49 в месяц.',
      mock: {
        label: 'Каталог',
        search: 'Найти агента',
        status: 'Бета',
        footer: '9 агентов · 3 тарифа',
      },
      search: {
        label: 'Поиск по каталогу агентов',
        placeholder: 'Найти агента: аудит, продажи, поддержка...',
        submit: 'Найти',
        hint: 'Начните вводить — покажем подходящих агентов.',
        disclaimer: 'Enter откроет весь каталог по вашему запросу.',
        quickLabel: 'Популярное',
        quick: ['аудит', 'продажи', 'поддержка', 'маркетинг'],
        suggestions: 'Подходящие агенты',
        empty: 'Ничего не найдено',
        all: 'Все результаты',
      },
      trust: {
        noSignup: 'Без регистрации',
        agents: (count) => `${count}+ агентов`,
        fromPrice: (price) => `от ${price}`,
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
      lead: 'От подписки до первого результата — без разработки и интеграций на старте.',
      items: [
        {
          num: '01',
          title: 'Подключите Agent OS',
          text: '$29/мес: кабинет, 1000 кредитов и доступ к покупке агентов.',
        },
        {
          num: '02',
          title: 'Выберите агента',
          text: 'В каталоге: аудит, продажи, поддержка и маркетинг. Агенты — от $49/мес.',
        },
        {
          num: '03',
          title: 'Запускайте',
          text: 'Агент работает 24/7, результат и артефакты — в кабинете.',
        },
      ],
    },
    landing: {
      eyebrow: '/ Готовые агенты',
      title: 'Топовые агенты',
      lead: 'С чего начинают: аудит видимости в AI, подписка Agent OS и контракт для внешних агентов.',
      cta: 'Все агенты',
      note: 'Agent OS — $29/мес, агенты — от $49/мес. Цены и лимиты — в карточках.',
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
        legal: 'Юридика',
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
      badgeBundle: 'Связка',
      badgeBeta: 'BETA',
      badgeStub: 'В разработке',
      comingSoon: 'Скоро',
      subscription: 'Подписка',
      perMonth: '/мес',
      deliverySelf: 'Сам в кабинете',
      deliveryAssisted: 'С менеджером',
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
    checkout: {
      title: (name) => `${name} · Подключение`,
      description: 'Оплата и доступ',
      summaryTitle: 'Что покупаете',
      limitsTitle: 'Лимиты тарифа',
      featuresTitle: 'Что входит',
      methodsTitle: 'Способ оплаты',
      methodCrypto: 'Крипта',
      methodCryptoHint: 'USDT TRC20 · 1–3 минуты',
      methodBank: 'Банк',
      methodBankHint: 'Перевод по счёту · до 1 дня',
      cryptoUnavailable: 'Оплата криптой недоступна — выберите банк.',
      promoLink: 'Есть промокод?',
      promoLabel: 'Промокод',
      promoPlaceholder: 'DENTAL50',
      promoApply: 'Применить',
      promoApplied: (code, percent) => `${code} · −${percent}%`,
      promoRemove: 'Убрать',
      promoError: 'Код не подошёл',
      subtotal: 'Подытог',
      discount: (percent) => `Скидка ${percent}%`,
      total: 'К оплате',
      pay: 'Оплатить',
      paying: 'Создаём счёт',
      betaDisclaimer:
        'Покупая бета-версию, вы соглашаетесь с тем, что продукт может содержать недочеты. Мы гарантируем поддержку и доработку.',
      activateNote: 'Доступ включится автоматически после подтверждения сети.',
      bankNote: 'Доступ включим после подтверждения перевода.',
      invoiceTitle: 'Счёт на оплату',
      addressLabel: 'Адрес',
      copyAddress: 'Копировать',
      copied: 'Скопировано',
      qrAlt: 'QR-код адреса оплаты',
      waiting: 'Ждём оплату — статус обновится сам.',
      expiresIn: (minutes) => `Счёт действует ${minutes} мин.`,
      cryptoWarning: 'Отправьте точную сумму в сети TRC20 — иначе платёж придёт как недоплата.',
      bankRecipient: 'Получатель',
      bankName: 'Банк',
      bankIban: 'IBAN',
      bankSwift: 'SWIFT',
      bankReference: 'Номер заказа',
      bankPurpose: (reference) => `Назначение: ${reference}`,
      bankNoRequisites: 'Реквизиты пришлём в Telegram или на почту в течение рабочего дня.',
      bankWaiting: 'После перевода админ включит доступ — обычно в течение рабочего дня.',
      paidTitle: 'Доступ активирован',
      paidText: (date) => `Доступ открыт до ${date}.`,
      paidForever: 'Доступ открыт бессрочно.',
      doneCta: 'Мои агенты',
      refresh: 'Проверить',
      retry: 'Повторить',
      back: 'Назад',
      authTitle: 'Войдите, чтобы оплатить.',
      authReportTitle: 'Войдите, чтобы получить отчёт.',
      loginCta: 'Войти',
      rateText: 'Слишком много счетов подряд. Попробуйте позже.',
      genericError: 'Не удалось выставить счёт. Попробуйте ещё раз.',
      orderLabel: 'Заказ',
      osRequiredTitle: 'Нужна подписка Agent OS',
      osRequiredText:
        'Агенты покупаются внутри Agent OS. Подключите подписку — кабинет и все агенты откроются сразу.',
      connectOs: 'Подключить ОС',
      osPrice: 'Agent OS · $29/мес',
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
      priceContactSales: 'Custom / Contact Sales',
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
      history: 'История',
      request: 'Оставить заявку',
      openReport: 'Открыть последний отчёт',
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
    detail: {
      breadcrumbHome: 'Главная',
      breadcrumbCatalog: 'Каталог',
      aboutTitle: 'Что решает',
      featuresTitle: 'Что входит',
      howTitle: 'Как это работает',
      howSteps: [
        { title: 'Подключите Agent OS', text: 'Кабинет и кредиты — база продукта.' },
        { title: 'Купите агента', text: 'Один SKU, один счёт, доступ сразу.' },
        { title: 'Запустите из кабинета', text: 'Результат и артефакты — в кабинете.' },
      ],
      howStepsOneTime: [
        { title: 'Проверьте сайт', text: 'Бесплатный скан покажет оценку и главные правки.' },
        { title: 'Оплатите отчёт', text: '$49 за один аудит — без подписки и кабинета.' },
        { title: 'Получите аудит', text: 'Студия пришлёт полный отчёт по вашему сайту.' },
      ],
      bundleTitle: 'Состав связки',
      bundleLead: 'Один заказ — все агенты сразу, по цене ниже суммы.',
      bundleTotal: 'По отдельности',
      bundleSave: (save, percent) => `Экономия ${save} (−${percent}%)`,
      tiersTitle: 'Тарифы',
      tiersLead: 'Цена и лимиты на период. Платите за результат, а не за место.',
      faqTitle: 'Частые вопросы',
      faq: [
        {
          q: 'Как это работает?',
          a: 'Подключите Agent OS, выберите агента и оплатите доступ. После оплаты агент появится в кабинете — запускайте его из карточки.',
        },
        {
          q: 'Что входит в Agent OS?',
          a: 'Кабинет, общие 1000 кредитов в месяц и доступ к купленным агентам. Один пул кредитов на все агенты, без отдельных счётчиков.',
        },
        {
          q: 'Можно ли купить агента без подписки?',
          a: 'Нет. Agent OS — обязательная база: она открывает кабинет, запуск и покупку агентов. Оформить её можно на этой странице.',
        },
      ],
      faqOneTime: [
        {
          q: 'Как это работает?',
          a: 'Проверьте сайт бесплатно, оплатите разовый отчёт — и студия пришлёт полный аудит по этому сайту.',
        },
        {
          q: 'Нужна ли подписка Agent OS?',
          a: 'Нет. AEO-аудитор продаётся разовым отчётом за $49; подписка Agent OS не требуется.',
        },
        {
          q: 'Что входит в отчёт?',
          a: 'Оценка видимости в AI, технический чек-лист и три главные правки в порядке приоритета.',
        },
      ],
      relatedTitle: 'Смотрите также',
      buy: 'Купить',
      betaNote:
        'Агент в раннем доступе. Мы активно улучшаем его логику. Если найдете ошибку —',
      betaContact: 'напишите нам',
      stubNote:
        'Агент в разработке. Карточка и цена опубликованы заранее — купить его пока нельзя.',
      stubHint: 'Купить пока нельзя: агент в разработке. Напишите нам, чтобы обсудить пилот.',
      connectOs: 'Подключить ОС',
      osPrice: 'Agent OS · $29/мес',
      osGateTitle: 'Нужна Agent OS',
      osGateText:
        'Агенты покупаются внутри Agent OS. Подключите подписку — кабинет и покупка откроются сразу.',
      osCredits: '1000 кредитов в месяц',
      oneTime: 'разовый отчёт',
      conflictTitle: 'Один из агентов уже куплен',
      conflictText: (name) =>
        `Компонент «${name}» уже активен. Связка не продаётся повторно — продлите его отдельно.`,
      ownedTitle: 'Уже подключено',
      ownedText: 'Доступ активен в кабинете.',
      openDashboard: 'В кабинет',
      backToCatalog: 'В каталог',
    },
  },
  en: {
    meta: {
      title: 'AI Agent Marketplace',
      description:
        'Ready-made AI agents for audit, marketing, support, sales and HR — installed like apps, without building from scratch. Plans from $49 a month.',
    },
    hero: {
      badge: 'Beta · catalog',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      subtext:
        'Plug and play agents for your business — installed like apps and live the same day.',
      primary: 'Browse agents',
      note: 'Access by request: pick a plan in the product card, Standard from $49 a month.',
      mock: {
        label: 'Catalog',
        search: 'Find an agent',
        status: 'Beta',
        footer: '9 agents · 3 plans',
      },
      search: {
        label: 'Search the agent catalog',
        placeholder: 'Find an agent: audit, sales, support...',
        submit: 'Find',
        hint: 'Start typing to see matching agents.',
        disclaimer: 'Press Enter to search the whole catalog.',
        quickLabel: 'Popular',
        quick: ['audit', 'sales', 'support', 'marketing'],
        suggestions: 'Matching agents',
        empty: 'Nothing found',
        all: 'All results',
      },
      trust: {
        noSignup: 'No sign-up',
        agents: (count) => `${count}+ agents`,
        fromPrice: (price) => `from ${price}`,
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
      lead: 'From subscription to the first result — no development or integrations to start.',
      items: [
        {
          num: '01',
          title: 'Connect Agent OS',
          text: '$29/mo: the dashboard, 1,000 credits and access to agent purchases.',
        },
        {
          num: '02',
          title: 'Pick an agent',
          text: 'Catalog: audit, sales, support and marketing. Agents from $49/mo.',
        },
        {
          num: '03',
          title: 'Launch',
          text: 'The agent runs 24/7; results and artifacts live in your dashboard.',
        },
      ],
    },
    landing: {
      eyebrow: '/ Ready-made agents',
      title: 'Top agents',
      lead: 'Where teams start: AI visibility audit, the Agent OS subscription and an agent-ready contract.',
      cta: 'All agents',
      note: 'Agent OS is $29/mo; agents start at $49/mo. Prices and limits live on each card.',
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
        legal: 'Legal',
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
      badgeBundle: 'Bundle',
      badgeBeta: 'BETA',
      badgeStub: 'In development',
      comingSoon: 'Soon',
      subscription: 'Subscription',
      perMonth: '/mo',
      deliverySelf: 'Self-serve',
      deliveryAssisted: 'With a manager',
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
    checkout: {
      title: (name) => `${name} · Checkout`,
      description: 'Payment and access',
      summaryTitle: 'What you buy',
      limitsTitle: 'Plan limits',
      featuresTitle: "What's included",
      methodsTitle: 'Payment method',
      methodCrypto: 'Crypto',
      methodCryptoHint: 'USDT TRC20 · 1–3 minutes',
      methodBank: 'Bank',
      methodBankHint: 'Bank transfer · up to 1 day',
      cryptoUnavailable: 'Crypto payment is unavailable — choose bank transfer.',
      promoLink: 'Have a promo code?',
      promoLabel: 'Promo code',
      promoPlaceholder: 'DENTAL50',
      promoApply: 'Apply',
      promoApplied: (code, percent) => `${code} · −${percent}%`,
      promoRemove: 'Remove',
      promoError: 'That code did not work',
      subtotal: 'Subtotal',
      discount: (percent) => `Discount ${percent}%`,
      total: 'Total',
      pay: 'Pay',
      paying: 'Creating invoice',
      betaDisclaimer:
        'By purchasing a beta version, you agree that the product may have rough edges. We guarantee support and further improvements.',
      activateNote: 'Access activates automatically after the network confirmation.',
      bankNote: 'Access is enabled after the transfer is confirmed.',
      invoiceTitle: 'Invoice',
      addressLabel: 'Address',
      copyAddress: 'Copy',
      copied: 'Copied',
      qrAlt: 'Payment address QR code',
      waiting: 'Waiting for payment — the status updates automatically.',
      expiresIn: (minutes) => `Invoice is valid for ${minutes} min.`,
      cryptoWarning: 'Send the exact amount on TRC20, otherwise the payment arrives underpaid.',
      bankRecipient: 'Recipient',
      bankName: 'Bank',
      bankIban: 'IBAN',
      bankSwift: 'SWIFT',
      bankReference: 'Order number',
      bankPurpose: (reference) => `Reference: ${reference}`,
      bankNoRequisites: 'We will send the bank details on Telegram or by email within one business day.',
      bankWaiting: 'After the transfer the admin enables access — usually within one business day.',
      paidTitle: 'Access activated',
      paidText: (date) => `Access is open until ${date}.`,
      paidForever: 'Access is open indefinitely.',
      doneCta: 'My agents',
      refresh: 'Refresh',
      retry: 'Retry',
      back: 'Back',
      authTitle: 'Sign in to pay.',
      authReportTitle: 'Sign in to get your report.',
      loginCta: 'Sign in',
      rateText: 'Too many invoices in a row. Please try later.',
      genericError: 'Could not create the invoice. Please try again.',
      orderLabel: 'Order',
      osRequiredTitle: 'Agent OS subscription required',
      osRequiredText:
        'Agents are bought inside Agent OS. Subscribe once — the dashboard and every agent open right away.',
      connectOs: 'Connect OS',
      osPrice: 'Agent OS · $29/mo',
    },
    limits: {
      runs: (value) => (value === null ? 'Unlimited runs' : `${value} runs per month`),
      safetyRuns: (value) =>
        value === null ? 'Unlimited safety runs' : `${value} safety runs per day`,
      pages: (value) => (value === null ? 'Unlimited pages' : `${value} pages per run`),
      modes: (items) => `Modes: ${items.join(', ')}`,
      artifacts: (items) => `Artifacts: ${items.join(', ')}`,
      priceOnRequest: 'On request',
      priceContactSales: 'Custom / Contact Sales',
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
      history: 'History',
      request: 'Request audit',
      openReport: 'Open last report',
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
    detail: {
      breadcrumbHome: 'Home',
      breadcrumbCatalog: 'Catalog',
      aboutTitle: 'What it solves',
      featuresTitle: 'What is included',
      howTitle: 'How it works',
      howSteps: [
        { title: 'Connect Agent OS', text: 'The dashboard and credits are the base.' },
        { title: 'Buy the agent', text: 'One SKU, one invoice, instant access.' },
        { title: 'Launch from the dashboard', text: 'Results and artifacts live there.' },
      ],
      howStepsOneTime: [
        { title: 'Check your site', text: 'The free scan shows the score and the main fixes.' },
        { title: 'Pay for the report', text: '$49 for one audit — no subscription or dashboard needed.' },
        { title: 'Get the audit', text: 'The studio sends the full report for your site.' },
      ],
      bundleTitle: 'Bundle composition',
      bundleLead: 'One order — every agent at once, below the sum of parts.',
      bundleTotal: 'Bought separately',
      bundleSave: (save, percent) => `You save ${save} (−${percent}%)`,
      tiersTitle: 'Plans',
      tiersLead: 'Price and limits per period. Pay for the result, not for a seat.',
      faqTitle: 'Common questions',
      faq: [
        {
          q: 'How does it work?',
          a: 'Connect Agent OS, pick an agent and pay for access. After payment the agent appears in your dashboard — launch it from its card.',
        },
        {
          q: 'What is included in Agent OS?',
          a: 'The dashboard, 1000 shared credits per month and access to purchased agents. One credit pool for every agent, no separate counters.',
        },
        {
          q: 'Can I buy an agent without a subscription?',
          a: 'No. Agent OS is the mandatory base: it unlocks the dashboard, launches and agent purchases. You can subscribe on this page.',
        },
      ],
      faqOneTime: [
        {
          q: 'How does it work?',
          a: 'Check your site for free, pay for a one-time report — and the studio sends the full audit for that site.',
        },
        {
          q: 'Do I need an Agent OS subscription?',
          a: 'No. The AEO auditor is sold as a one-time $49 report; an Agent OS subscription is not required.',
        },
        {
          q: 'What is in the report?',
          a: 'An AI visibility score, the technical checklist and the three most important fixes in priority order.',
        },
      ],
      relatedTitle: 'See also',
      buy: 'Buy',
      betaNote:
        'This agent is in early access. We are actively improving its logic. If you find a bug —',
      betaContact: 'let us know',
      stubNote:
        'This agent is in development. The card and the price are published ahead of time — it is not on sale yet.',
      stubHint: 'Not on sale yet: the agent is in development. Contact us to discuss a pilot.',
      connectOs: 'Connect OS',
      osPrice: 'Agent OS · $29/mo',
      osGateTitle: 'Agent OS is required',
      osGateText:
        'Agents are bought inside Agent OS. Subscribe once — the dashboard and purchases open right away.',
      osCredits: '1000 credits per month',
      oneTime: 'one-time report',
      conflictTitle: 'One agent is already purchased',
      conflictText: (name) =>
        `“${name}” is already active. The bundle is not sold again — renew that agent separately.`,
      ownedTitle: 'Already connected',
      ownedText: 'Access is active in the dashboard.',
      openDashboard: 'Open dashboard',
      backToCatalog: 'Back to catalog',
    },
  },
};

export function marketplaceCopy(lang: MarketplaceLang): MarketplaceCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
