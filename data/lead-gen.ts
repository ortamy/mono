/**
 * AI Search (AEO) — видимость бизнеса в ответах ChatGPT, Perplexity, Gemini
 * и Google AI Overviews.
 *
 * Это единственный источник текстов для пары `/ai-search` ↔ `/en/ai-search`:
 * страницы отличаются только словарём, разметка — в
 * components/lead-gen/landing.tsx.
 *
 * Позиционирование после Phase 3: бесплатная AEO-оценка за 10 секунд —
 * вход, пакеты Starter/Pro/Agency — исполнение. Hero продаёт не «купите
 * аудит», а «проверьте сайт»: заголовок бьёт в боль потери клиентов, бейджи
 * дают три факта за один взгляд, а единственное действие первого экрана —
 * поле URL (components/lead-gen/audit-widget.tsx).
 *
 * Правила, которые держат файл честным:
 *  - EN-словарь не содержит кириллицы: tests/lead-gen.test.mts это проверяет;
 *  - hero и подзаголовок зафиксированы заказчиком дословно (см. RU_HERO/EN_HERO
 *    в тесте) — не «улучшать» пунктуацию;
 *  - три шага всегда Аудит → Счёт → Внедрение за 48 часов;
 *  - оплата по счёту до внедрения: модалка аудита (data/ai-audit.ts) говорит
 *    то же самое, расхождению условий на одной странице здесь не место;
 *  - обещания измеримые: никаких гарантий «первого места в ChatGPT»;
 *  - тарифы этого лендинга живут только здесь: SMB-оффер в data/offers.ts —
 *    другой продукт, синхронизировать «на глаз» нельзя;
 *  - подписи кнопок — не длиннее двух слов (docs/ui/RULES.md §1).
 */

export type LeadGenLang = 'ru' | 'en';

/** Карточка пакета: разовый платёж и/или подписка. */
export interface LeadGenPriceCard {
  /** Название пакета: Starter / Pro / Agency. */
  label: string;
  /** Цена одной строкой: «$199», «$499». */
  price: string;
  /** Характер платежа: «разово», «разово + $99/мес». */
  priceNote: string;
  /** Что входит: три пункта, чтобы карточка не стала прайсом. */
  features: readonly string[];
  cta: string;
  href: string;
  /** Плашка над ценой, например «Популярный». */
  badge?: string;
}

/** Одна группа проверок в блоке «Методика». */
export interface LeadGenMethodItem {
  title: string;
  desc: string;
  /** Сколько проверок в группе — сумма по группам даёт 24. */
  count: string;
}

export interface LeadGenCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    /** Заголовок зафиксирован заказчиком дословно. */
    title: string;
    lead: string;
    /** Две статичные пилюли под заголовком. */
    badges: readonly string[];
    /** Третья пилюля: средний балл калибровки, `{score}` подставляет компонент. */
    marketBadge: string;
    /**
     * Декоративный пример ответа AI. Это не данные клиента: подпись под
     * карточкой прямо говорит «демо-данные».
     */
    mockup: {
      label: string;
      badge: string;
      query: string;
      note: string;
      rows: readonly { label: string; value: string; width: number }[];
    };
  };
  problem: {
    label: string;
    title: string;
    items: readonly string[];
  };
  /** Что проверяет оценка: 24 параметра в 7 категориях. */
  method: {
    label: string;
    title: string;
    lead: string;
    items: readonly LeadGenMethodItem[];
    note: string;
  };
  how: {
    label: string;
    title: string;
    lead: string;
    /** Ровно три шага: аудит → оплата → внедрение файлов. */
    steps: readonly {
      num: string;
      title: string;
      desc: string;
      bullets: readonly string[];
    }[];
  };
  /** Реальные цифры калибровки и client zero. */
  proof: {
    label: string;
    title: string;
    lead: string;
    calibrationLabel: string;
    sitesLabel: string;
    readableLabel: string;
    averageLabel: string;
    medianLabel: string;
    clientZeroLabel: string;
    clientZeroNote: string;
    methodTitle: string;
    methodDesc: string;
    disclaimer: string;
  };
  pricing: {
    label: string;
    /** Переход из результата аудита к пакетам — заголовок секции тарифов. */
    transition: string;
    lead: string;
    tiers: readonly LeadGenPriceCard[];
    footnote: string;
  };
  faq: {
    label: string;
    title: string;
    items: readonly { q: string; a: string }[];
  };
  finalCta: {
    title: string;
    lead: string;
    primary: string;
    primaryHref: string;
    secondary: string;
    secondaryHref: string;
  };
}

const RU: LeadGenCopy = {
  meta: {
    title: 'AEO-аудит сайта за 10 секунд — видимость в ChatGPT и AI Overviews',
    description:
      'Сколько клиентов вы теряете в ChatGPT? Бесплатный AEO-аудит за 10 секунд: 24 проверки и три главные проблемы. Пакеты от $199: llms.txt, JSON-LD и внедрение.',
  },
  hero: {
    title: 'Сколько клиентов вы теряете в ChatGPT?',
    lead: 'Бесплатный AEO-аудит за 10 секунд. Проверим 24 параметра вашего сайта.',
    badges: ['Без регистрации', '24 проверки'],
    marketBadge: 'Средний балл рынка: {score}/100',
    mockup: {
      label: 'Карта AI-ответов',
      badge: 'AI',
      query: '«Кто лучший отель в Тбилиси?»',
      note: 'Демо-данные: видимость бизнеса в ответах AI до начала работы.',
      rows: [
        { label: 'Крупный конкурент', value: '82%', width: 82 },
        { label: 'Локальный конкурент', value: '61%', width: 61 },
        { label: 'Ваш бизнес', value: '0%', width: 2 },
      ],
    },
  },
  problem: {
    label: '/ Проблема',
    title: 'Клиент ещё не открыл сайт — AI уже выбрал конкурента',
    items: [
      'Клиент спрашивает модель, а не поисковую строку: ответ без вашего бизнеса — это потерянная заявка.',
      'Модели цитируют источники, которые им удобно читать. Если ваших страниц, отзывов и упоминаний нет в этом наборе, заявки уходят к конкурентам.',
      'Обычное SEO не закрывает разрыв: без schema, llms.txt и цитируемых страниц AI просто не знает о вашем бренде — и вы теряете выручку каждый месяц.',
    ],
  },
  method: {
    label: '/ Методика',
    title: 'Что проверяет AEO-оценка',
    lead: '24 параметра в 7 категориях. Оценку считает код по открытой рубрике aeo-readiness-v1 — без LLM и без «магии».',
    items: [
      {
        title: 'Доступ AI-ботов',
        desc: 'robots.txt, GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot и sitemap.xml.',
        count: '4 проверки',
      },
      {
        title: 'JSON-LD',
        desc: 'Organization, Service/Offer, FAQPage, sameAs и валидность блоков.',
        count: '5 проверок',
      },
      {
        title: 'llms.txt',
        desc: 'Файл-карта для языковых моделей: есть ли он и что внутри.',
        count: '1 проверка',
      },
      {
        title: 'Контент и структура',
        desc: 'H1, вопросные заголовки, ответ в первых 60 словах, объём и alt у изображений.',
        count: '5 проверок',
      },
      {
        title: 'Мета, доверие и техника',
        desc: 'Title, description, canonical, язык, контакты, соцпрофили, отзывы, HTTPS и читаемый HTML.',
        count: '9 проверок',
      },
    ],
    note: 'Оценка технической готовности к чтению и цитированию. Она не гарантирует упоминание в ChatGPT/Perplexity/Gemini.',
  },
  how: {
    label: '/ Как это работает',
    title: 'Аудит → счёт → внедрение за 48 часов',
    lead: 'Сначала бесплатно показываем оценку и три главные проблемы. Дальше — счёт, фиксированный пакет и внедрение за 48 часов.',
    steps: [
      {
        num: '01',
        title: 'Аудит',
        desc: 'Проверяем 24 параметра за 10 секунд. Показываем оценку, три главные проблемы и сколько баллов вернёт фикс.',
        bullets: ['Оценка 0–100', 'Три главные проблемы', 'Полный отчёт по e-mail'],
      },
      {
        num: '02',
        title: 'Счёт',
        desc: 'Выбираете пакет и получаете счёт. Условия и объём фиксируем до старта, без скрытых подписок.',
        bullets: ['Оплата в USDT (TRC20) до внедрения', 'Starter — $199', 'Pro — $499 + $99/мес', 'Agency — $999 + $299/мес'],
      },
      {
        num: '03',
        title: 'Внедрение за 48 часов',
        desc: 'После оплаты счёта за 48 часов генерируем llms.txt и JSON-LD, даём инструкцию по внедрению и проверяем сайт после изменений.',
        bullets: ['llms.txt и JSON-LD', 'Инструкция по внедрению', 'Проверка после внедрения'],
      },
    ],
  },
  proof: {
    label: '/ Proof',
    title: 'Проверено на реальных сайтах',
    lead: 'Мы прогнали через аудит публичные сайты и собственный домен. Никаких выдуманных логотипов и отзывов.',
    calibrationLabel: 'Калибровка',
    sitesLabel: 'публичных сайтов',
    readableLabel: 'прочитано {readable} из {total}',
    averageLabel: 'средний балл',
    medianLabel: 'медиана',
    clientZeroLabel: 'Client zero',
    clientZeroNote: 'Наш собственный сайт: оценили себя тем же кодом, что и клиентов.',
    methodTitle: 'Открытая методика',
    methodDesc: '24 проверки в 7 категориях. Рубрика и веса — в блоке «Методика».',
    disclaimer: 'Выборка: публичные сайты, не клиенты. Без имён; дата замера — {date}.',
  },
  pricing: {
    label: '/ Тарифы',
    transition: 'Узнали оценку? Теперь давайте её исправим.',
    lead: 'Три пакета: разовый фикс, ведение и портфель из нескольких сайтов. Выберите тот, что закроет найденные проблемы.',
    tiers: [
      {
        label: 'Starter',
        price: '$199',
        priceNote: 'разово',
        features: ['Полный отчёт 24 проверок', 'llms.txt и JSON-LD', 'Инструкция по внедрению'],
        cta: 'Купить',
        href: '/contact?plan=starter',
      },
      {
        label: 'Pro',
        price: '$499',
        priceNote: 'разово + $99/мес',
        features: [
          'Всё из Starter',
          'Мониторинг упоминаний в ChatGPT и Perplexity раз в месяц',
          'Ежемесячный отчёт и рекомендации',
        ],
        cta: 'Купить',
        href: '/contact?plan=pro',
        badge: 'Популярный',
      },
      {
        label: 'Agency',
        price: '$999',
        priceNote: 'разово + $299/мес',
        features: ['До 5 сайтов', 'White-label отчёты', 'Приоритетная поддержка'],
        cta: 'Купить',
        href: '/contact?plan=agency',
      },
    ],
    footnote:
      'Setup — разово. Подписка отменяется в любой момент. Оплата в USDT (TRC20) перед внедрением; точная смета — после аудита.',
  },
  faq: {
    label: '/ FAQ',
    title: 'Коротко о главном',
    items: [
      {
        q: 'Что такое AEO и чем это отличается от SEO?',
        a: 'AEO (Answer Engine Optimization) — это видимость в ответах AI: ChatGPT, Perplexity, Gemini и Google AI Overviews. SEO борется за ссылку в выдаче, AEO — за упоминание и цитату в самом ответе.',
      },
      {
        q: 'Оценка действительно за 10 секунд?',
        a: 'Да, мини-аудит читает четыре публичных файла и HTML главной страницы. Обычно это занимает несколько секунд. Полный отчёт, файлы и внедрение — отдельный пакет.',
      },
      {
        q: 'Почему подписка $99 в месяц?',
        a: 'Модели обновляют ответы и цитируют новые страницы. Подписка — это ежемесячный мониторинг упоминаний в ChatGPT и Perplexity, реаудит и отчёт. Никаких гарантий «первого места»: только измеримая работа.',
      },
      {
        q: 'Вы гарантируете первое место в ChatGPT?',
        a: 'Нет. Никто не управляет ответами модели напрямую. Мы гарантируем измеримую работу: базовую линию, рост упоминаний и цитирований, прозрачный отчёт по каждому запросу.',
      },
      {
        q: 'Что входит в Starter за $199?',
        a: 'Полный отчёт по 24 параметрам, готовый llms.txt, JSON-LD для организации и услуги, а также инструкция по внедрению. Это разовый пакет, без подписки.',
      },
      {
        q: 'С какими нишами вы работаете?',
        a: 'С клиниками, отелями, B2B и сферой услуг. У каждой ниши свои запросы и источники, методика одна: аудит, файлы, внедрение и мониторинг в AI-поиске.',
      },
      {
        q: 'Чем это отличается от GeoReady или HubSpot?',
        a: 'Инструменты дают оценку и мониторинг. Мы идём дальше: генерируем llms.txt и JSON-LD, даём инструкцию по внедрению и проверяем результат. Оценка бесплатна, пакеты — от $199.',
      },
      {
        q: 'Что нужно от бизнеса?',
        a: 'Доступ к сайту, факты о компании, услуги и отзывы. Технической команды не нужно: размеченные файлы и инструкцию берём на себя.',
      },
    ],
  },
  finalCta: {
    title: 'Узнайте, кого AI советует вместо вас',
    lead: 'Бесплатная оценка — сразу. Пакеты — когда будете готовы.',
    primary: 'Выбрать тариф',
    primaryHref: '#pricing',
    secondary: 'Задать вопрос',
    secondaryHref: '/contact',
  },
};

const EN: LeadGenCopy = {
  meta: {
    title: 'AEO audit in 10 seconds — visibility in ChatGPT and AI Overviews',
    description:
      'How many customers are you losing in ChatGPT? A free AEO audit in 10 seconds: 24 checks and the biggest issues. Plans from $199: llms.txt, JSON-LD and implementation.',
  },
  hero: {
    title: 'How many customers are you losing in ChatGPT?',
    lead: 'Free AEO audit in 10 seconds. We check 24 parameters of your site.',
    badges: ['No sign-up', '24 checks'],
    marketBadge: 'Market average: {score}/100',
    mockup: {
      label: 'AI answer map',
      badge: 'AI',
      query: '“Who is the best hotel in Tbilisi?”',
      note: 'Demo data: business visibility in AI answers before the work starts.',
      rows: [
        { label: 'Large competitor', value: '82%', width: 82 },
        { label: 'Local competitor', value: '61%', width: 61 },
        { label: 'Your business', value: '0%', width: 2 },
      ],
    },
  },
  problem: {
    label: '/ The problem',
    title: 'Your customer has not opened your site yet — AI has already picked a competitor',
    items: [
      'Customers ask the model, not the search bar: an answer without your business is a lost lead.',
      'Models cite sources that are easy to read. If your pages, reviews and mentions are not in that set, the leads go to competitors.',
      'Plain SEO does not close the gap: without schema, llms.txt and citable pages, AI does not know your brand — and you lose revenue every month.',
    ],
  },
  method: {
    label: '/ Methodology',
    title: 'What the AEO score checks',
    lead: '24 checks in 7 categories. The score is calculated by code against the public aeo-readiness-v1 rubric — no LLM, no magic.',
    items: [
      {
        title: 'AI crawler access',
        desc: 'robots.txt, GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot and sitemap.xml.',
        count: '4 checks',
      },
      {
        title: 'JSON-LD',
        desc: 'Organization, Service/Offer, FAQPage, sameAs and block validity.',
        count: '5 checks',
      },
      {
        title: 'llms.txt',
        desc: 'A site map for language models: whether it exists and what is inside.',
        count: '1 check',
      },
      {
        title: 'Content and structure',
        desc: 'H1, question headings, an answer in the first 60 words, depth and image alt text.',
        count: '5 checks',
      },
      {
        title: 'Meta, trust and technical',
        desc: 'Title, description, canonical, language, contacts, social profiles, reviews, HTTPS and readable HTML.',
        count: '9 checks',
      },
    ],
    note: 'A technical readiness score for crawling and citation. It does not guarantee a mention in ChatGPT, Perplexity or Gemini.',
  },
  how: {
    label: '/ How it works',
    title: 'Audit → invoice → implementation in 48 hours',
    lead: 'We show the score and the three biggest issues for free. Then comes the invoice, a fixed plan and implementation in 48 hours.',
    steps: [
      {
        num: '01',
        title: 'Audit',
        desc: 'We check 24 parameters in 10 seconds and show the score, the three biggest issues and the points each fix returns.',
        bullets: ['0–100 score', 'Top three issues', 'Full report by email'],
      },
      {
        num: '02',
        title: 'Invoice',
        desc: 'Choose a plan and receive the invoice. Scope and terms are fixed before we start — no surprise subscriptions.',
        bullets: [
          'Pay in USDT (TRC20) before implementation',
          'Starter — $199',
          'Pro — $499 + $99/mo',
          'Agency — $999 + $299/mo',
        ],
      },
      {
        num: '03',
        title: 'Implementation in 48 hours',
        desc: 'Within 48 hours after the invoice is paid we generate llms.txt and JSON-LD, provide an implementation guide and re-check the site.',
        bullets: ['llms.txt and JSON-LD', 'Implementation guide', 'Post-implementation check'],
      },
    ],
  },
  proof: {
    label: '/ Proof',
    title: 'Tested on real sites',
    lead: 'We ran the audit on public sites and our own domain. No invented logos or testimonials.',
    calibrationLabel: 'Calibration',
    sitesLabel: 'public sites',
    readableLabel: '{readable} of {total} readable',
    averageLabel: 'average score',
    medianLabel: 'median',
    clientZeroLabel: 'Client zero',
    clientZeroNote: 'Our own site: scored with the same code we use for clients.',
    methodTitle: 'Open methodology',
    methodDesc: '24 checks in 7 categories. The rubric and weights are in the Methodology block.',
    disclaimer: 'Sample: public sites, not clients. No names; measured on {date}.',
  },
  pricing: {
    label: '/ Pricing',
    transition: 'Got your score? Now let us fix it.',
    lead: 'Three plans: a one-time fix, ongoing work and a multi-site portfolio. Choose the one that closes the issues we found.',
    tiers: [
      {
        label: 'Starter',
        price: '$199',
        priceNote: 'one-time',
        features: ['Full 24-check report', 'llms.txt and JSON-LD', 'Implementation guide'],
        cta: 'Buy',
        href: '/en/contact?plan=starter',
      },
      {
        label: 'Pro',
        price: '$499',
        priceNote: 'one-time + $99/mo',
        features: [
          'Everything in Starter',
          'Monthly mention monitoring in ChatGPT and Perplexity',
          'Monthly report and recommendations',
        ],
        cta: 'Buy',
        href: '/en/contact?plan=pro',
        badge: 'Popular',
      },
      {
        label: 'Agency',
        price: '$999',
        priceNote: 'one-time + $299/mo',
        features: ['Up to 5 sites', 'White-label reports', 'Priority support'],
        cta: 'Buy',
        href: '/en/contact?plan=agency',
      },
    ],
    footnote:
      'Setup is one-time. Cancel the subscription anytime. Payment in USDT (TRC20) before implementation; the final quote follows the audit.',
  },
  faq: {
    label: '/ FAQ',
    title: 'The short version',
    items: [
      {
        q: 'What is AEO, and how is it different from SEO?',
        a: 'AEO (Answer Engine Optimization) is visibility in AI answers: ChatGPT, Perplexity, Gemini and Google AI Overviews. SEO competes for a link in the results; AEO competes for a mention and a citation inside the answer itself.',
      },
      {
        q: 'Is the score really generated in 10 seconds?',
        a: 'Yes. The mini-audit reads four public files and the homepage HTML. It usually takes a few seconds. The full report, files and implementation are a separate plan.',
      },
      {
        q: 'Why is the subscription $99 per month?',
        a: 'Models refresh answers and cite new pages. The subscription covers monthly mention monitoring in ChatGPT and Perplexity, a re-audit and a report. No “top spot” guarantees — just measurable work.',
      },
      {
        q: 'Do you guarantee the top spot in ChatGPT?',
        a: 'No. Nobody controls model answers directly. We guarantee measurable work: a baseline, growing mentions and citations, and a transparent report for every prompt.',
      },
      {
        q: 'What is included in Starter for $199?',
        a: 'A full 24-check report, a ready llms.txt, JSON-LD for the organization and service, and an implementation guide. It is a one-time plan with no subscription.',
      },
      {
        q: 'Which industries do you work with?',
        a: 'Clinics, hotels, B2B and service businesses. Each niche has its own prompts and sources; the method is the same: audit, files, implementation and monitoring in AI search.',
      },
      {
        q: 'How is this different from GeoReady or HubSpot?',
        a: 'Tools give you a score and monitoring. We go further: generate llms.txt and JSON-LD, provide an implementation guide and verify the result. The score is free; plans start at $199.',
      },
      {
        q: 'What do you need from the business?',
        a: 'Site access, company facts, services and reviews. No technical team is needed: we build the marked-up files and the guide ourselves.',
      },
    ],
  },
  finalCta: {
    title: 'See who AI recommends instead of you',
    lead: 'The free score is right here. Plans are here when you are ready.',
    primary: 'Choose plan',
    primaryHref: '#pricing',
    secondary: 'Ask a question',
    secondaryHref: '/en/contact',
  },
};

/** RU — канонический язык, EN — двойник под /en/ai-search. */
export const LEAD_GEN: Record<LeadGenLang, LeadGenCopy> = { ru: RU, en: EN };

export function leadGenCopy(lang: LeadGenLang): LeadGenCopy {
  return LEAD_GEN[lang];
}
