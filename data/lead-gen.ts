/**
 * AI Search (AEO) — видимость бизнеса в ответах ChatGPT, Perplexity, Gemini
 * и Google AI Overviews.
 *
 * Это единственный источник текстов для пары `/ai-search` ↔ `/en/ai-search`:
 * страницы отличаются только словарём, разметка — в
 * components/lead-gen/landing.tsx.
 *
 * Позиционирование SaaS-модели (Agent OS + маркетплейс): бесплатный скан —
 * вход, подписка Agent OS $29/мес — кабинет и кредиты, AEO-агент $49/мес —
 * исполнение. Hero продаёт не «купите аудит», а «проверьте сайт»: заголовок
 * бьёт в боль потери клиентов, бейджи дают три факта за один взгляд, а
 * единственное действие первого экрана — поле URL
 * (components/lead-gen/audit-widget.tsx).
 *
 * Правила, которые держат файл честным:
 *  - EN-словарь не содержит кириллицы: tests/lead-gen.test.mts это проверяет;
 *  - hero и подзаголовок зафиксированы заказчиком дословно (см. RU_HERO/EN_HERO
 *    в тесте) — не «улучшать» пунктуацию;
 *  - три шага всегда Скан → Agent OS → агент; разовых пакетов и «внедрения
 *    за 48 часов» здесь больше нет;
 *  - цены подписок: Agent OS $29/мес, AEO-агент $49/мес. Другие цифры этому
 *    лендингу не принадлежат;
 *  - обещания измеримые: никаких гарантий «первого места в ChatGPT»;
 *  - подписи кнопок — не длиннее двух слов (docs/ui/RULES.md §1), кроме
 *    утверждённого оффера тарифной карточки (исключение описано там же).
 */

export type LeadGenLang = 'ru' | 'en';

/** Подписка SaaS-модели: Agent OS — база, агент — роль. */
export interface LeadGenPricingPlan {
  /** Название подписки: «Agent OS», «AEO-агент». */
  name: string;
  /** Цена одной строкой: «$29/мес», «$49/мес». */
  price: string;
  /** Что открывает подписка. */
  note: string;
  /** Куда ведёт подписка: кабинет или карточка агента. */
  href: string;
}

/** Одна широкая карточка вместо сетки разовых пакетов. */
export interface LeadGenPricingOffer {
  /** Надзаголовок с ценой агента. */
  eyebrow: string;
  /** Заголовок карточки — переход от аудита к исправлению. */
  title: string;
  text: string;
  primary: { label: string; href: string };
  secondary: { label: string; href: string };
  /** Две подписки предложения; schema.org берёт те же цифры. */
  plans: readonly LeadGenPricingPlan[];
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
    /** Ровно три шага: бесплатный скан → Agent OS → найм агента. */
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
    /** Переход из результата аудита к исправлению — заголовок секции. */
    transition: string;
    /** Единственное предложение: подписка вместо разовых пакетов. */
    offer: LeadGenPricingOffer;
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
    title: 'Рекомендует ли ChatGPT ваш бизнес? Проверка за 10 секунд',
    description:
      'Сколько клиентов вы теряете в ChatGPT? Бесплатная проверка за 10 секунд: покажем, рекомендует ли AI вас или конкурентов, и три причины, почему клиенты уходят. Дальше — Agent OS за $29/мес и AI-агент за $49/мес, который сам исправляет сайт.',
  },
  hero: {
    title: 'Сколько клиентов вы теряете в ChatGPT?',
    lead: 'Узнайте, рекомендует ли ChatGPT ваш бизнес или ваших конкурентов',
    badges: ['Без регистрации', '10 секунд'],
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
      'Обычное SEO не закрывает разрыв: если нейросети не понимают ваши услуги и не находят страницы, о вашем бренде просто не знают — и вы теряете выручку каждый месяц.',
    ],
  },
  method: {
    label: '/ Методика',
    title: 'Что показывает оценка',
    lead: '24 проверки в 7 категориях. Оценку считает алгоритм по открытой методике — без «магии» и выдуманных цифр.',
    items: [
      {
        title: 'Могут ли нейросети читать ваш сайт',
        desc: 'Смотрят ли AI-боты на ваши страницы, открыт ли доступ и видят ли они карту сайта. Это первое, что решает, попадёте ли вы в ответ.',
        count: '4 проверки',
      },
      {
        title: 'Понимает ли AI ваши услуги и цены',
        desc: 'Описаны ли ваши услуги, цены и компания так, чтобы нейросеть поняла их без догадок.',
        count: '5 проверок',
      },
      {
        title: 'Находит ли AI все ваши страницы',
        desc: 'Есть ли у сайта понятная карта для языковых моделей: видят ли они ключевые страницы и разделы.',
        count: '1 проверка',
      },
      {
        title: 'Поймёт ли AI ваш ответ',
        desc: 'Заголовки, прямой ответ в первых строках, объём и понятность текста — то, из чего модель делает цитату.',
        count: '5 проверок',
      },
      {
        title: 'Доверит ли AI вашему бизнесу',
        desc: 'Контакты, отзывы, соцпрофили, скорость и читаемость сайта — сигналы, по которым AI выбирает, кому верить.',
        count: '9 проверок',
      },
    ],
    note: 'Оценка показывает, насколько вероятно, что нейросети прочитают и процитируют ваш сайт. Она не гарантирует упоминание в ChatGPT, Perplexity или Gemini.',
  },
  how: {
    label: '/ Как это работает',
    title: 'От бесплатного скана до агента',
    lead: 'Сначала показываем балл бесплатно. Дальше — подписка Agent OS и AEO-агент, который сам исправляет сайт.',
    steps: [
      {
        num: '01',
        title: 'Бесплатный скан',
        desc: 'За 10 секунд показываем, видит ли AI ваш сайт, и три проблемы, которые забирают клиентов.',
        bullets: ['Балл 0–100', 'Три главные проблемы', 'Отчёт по e-mail'],
      },
      {
        num: '02',
        title: 'Подключение Agent OS',
        desc: 'Покупаете кабинет за $29/мес: 1000 кредитов, доступ к маркетплейсу и запуск агентов в одном месте.',
        bullets: ['Agent OS — $29/мес', '1000 кредитов', 'Кабинет и маркетплейс'],
      },
      {
        num: '03',
        title: 'Найм агента',
        desc: 'Покупаете AEO-агента за $49/мес. Он сам чинит сайт и следит за видимостью в ответах AI — без разовых аудитов и подрядчиков.',
        bullets: ['AEO-агент — $49/мес', 'Правки сайта под AI', 'Мониторинг 24/7'],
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
    transition: 'Узнали оценку? Теперь исправим.',
    offer: {
      eyebrow: 'AEO-агент · $49/мес',
      title: 'Хотите исправить это навсегда?',
      text: 'Больше не нужно платить за разовые аудиты. Наймите AEO-Агента, который будет следить за видимостью вашего сайта 24/7.',
      primary: { label: 'Купить AEO-агента за $49/мес', href: '/agents/aeo-auditor' },
      secondary: { label: 'Посмотреть все решения', href: '/agents' },
      plans: [
        {
          name: 'Agent OS',
          price: '$29/мес',
          note: 'Кабинет, 1000 кредитов и доступ к агентам.',
          href: '/pricing',
        },
        {
          name: 'AEO-агент',
          price: '$49/мес',
          note: 'Правки сайта и мониторинг видимости 24/7.',
          href: '/agents/aeo-auditor',
        },
      ],
    },
  },
  faq: {
    label: '/ FAQ',
    title: 'Коротко о главном',
    items: [
      {
        q: 'Чем AI-поиск отличается от обычного SEO?',
        a: 'В обычном поиске вы боретесь за ссылку в выдаче. В ChatGPT, Perplexity и Google AI Overviews — за упоминание и цитату в самом ответе. Мы делаем так, чтобы нейросеть называла ваш бизнес, а не конкурента.',
      },
      {
        q: 'Оценка действительно за 10 секунд?',
        a: 'Да, мини-аудит читает главную страницу и четыре публичных файла сайта. Обычно это занимает несколько секунд. Дальше вы подключаете Agent OS и нанимаете AEO-агента, который исправляет сайт.',
      },
      {
        q: 'Почему подписка, а не разовый аудит?',
        a: 'Видимость в AI не статична: модели обновляют ответы и цитируют новые страницы. AEO-агент за $49/мес следит за сайтом 24/7, вносит правки и показывает отчёт. Разовый аудит устаревает в тот же день.',
      },
      {
        q: 'Вы гарантируете первое место в ChatGPT?',
        a: 'Нет. Никто не управляет ответами модели напрямую. Мы гарантируем измеримую работу: базовую линию, рост упоминаний и цитирований, прозрачный отчёт по каждому запросу.',
      },
      {
        q: 'Сколько стоит начать?',
        a: 'Agent OS — $29/мес: кабинет, 1000 кредитов и доступ к агентам. AEO-агент — $49/мес. Подписки отменяются в любой момент, скрытых платежей нет.',
      },
      {
        q: 'С какими нишами вы работаете?',
        a: 'С клиниками, отелями, B2B и сферой услуг. У каждой ниши свои запросы и источники, методика одна: скан, подписка и агент, который работает с видимостью в AI-поиске.',
      },
      {
        q: 'Чем это отличается от GeoReady или HubSpot?',
        a: 'Инструменты дают оценку и мониторинг. Мы идём дальше: AEO-агент сам вносит правки в сайт и следит за видимостью 24/7. Скан бесплатный, Agent OS — $29/мес, агенты — от $49/мес.',
      },
      {
        q: 'Что нужно от бизнеса?',
        a: 'Доступ к сайту, факты о компании, услуги и отзывы. Технической команды не нужно: правки вносит агент, а кабинет и запуск уже включены в подписку.',
      },
    ],
  },
  finalCta: {
    title: 'Узнайте, кого AI советует вместо вас',
    lead: 'Бесплатная оценка — сразу. Кабинет и агенты — в маркетплейсе.',
    primary: 'Выбрать агента',
    primaryHref: '/agents',
    secondary: 'Задать вопрос',
    secondaryHref: '/contact',
  },
};

const EN: LeadGenCopy = {
  meta: {
    title: 'Does ChatGPT recommend your business? A 10-second check',
    description:
      'How many customers are you losing in ChatGPT? A free 10-second check: see whether AI recommends you or your competitors, and the three reasons customers leave. Then Agent OS at $29/mo and the AI agent at $49/mo, which fixes your site for you.',
  },
  hero: {
    title: 'How many customers are you losing in ChatGPT?',
    lead: 'Find out whether ChatGPT recommends your business or your competitors',
    badges: ['No sign-up', '10 seconds'],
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
      'Plain SEO does not close the gap: if AI does not understand your services and cannot find your pages, it does not know your brand — and you lose revenue every month.',
    ],
  },
  method: {
    label: '/ Methodology',
    title: 'What the score shows',
    lead: '24 checks in 7 categories. The score is calculated by an algorithm against an open methodology — no magic and no invented numbers.',
    items: [
      {
        title: 'Can AI read your site',
        desc: 'Whether AI bots can reach your pages, access is open and they can see your site map. This decides whether you get into the answer at all.',
        count: '4 checks',
      },
      {
        title: 'Does AI understand your services and prices',
        desc: 'Whether your services, prices and company are described so an AI understands them without guessing.',
        count: '5 checks',
      },
      {
        title: 'Can AI find all your pages',
        desc: 'Whether the site has a clear map for language models: can they see the key pages and sections.',
        count: '1 check',
      },
      {
        title: 'Will AI understand your answer',
        desc: 'Headings, a direct answer in the first lines, depth and clarity — what a model turns into a citation.',
        count: '5 checks',
      },
      {
        title: 'Will AI trust your business',
        desc: 'Contacts, reviews, social profiles, speed and readability — the signals AI uses to decide whom to trust.',
        count: '9 checks',
      },
    ],
    note: 'The score shows how likely AI is to read and cite your site. It does not guarantee a mention in ChatGPT, Perplexity or Gemini.',
  },
  how: {
    label: '/ How it works',
    title: 'From a free scan to an agent',
    lead: 'We show the score for free first. Then comes the Agent OS subscription and the AEO agent that fixes the site for you.',
    steps: [
      {
        num: '01',
        title: 'Free scan',
        desc: 'In 10 seconds we show whether AI sees your site, and the three issues that cost you customers.',
        bullets: ['0–100 score', 'Top three issues', 'Report by email'],
      },
      {
        num: '02',
        title: 'Connect Agent OS',
        desc: 'Buy the dashboard for $29/mo: 1000 credits, marketplace access and every agent launch in one place.',
        bullets: ['Agent OS — $29/mo', '1000 credits', 'Dashboard and marketplace'],
      },
      {
        num: '03',
        title: 'Hire an agent',
        desc: 'Buy the AEO agent for $49/mo. It fixes the site and monitors your visibility in AI answers — no one-off audits or contractors.',
        bullets: ['AEO agent — $49/mo', 'AI-ready site fixes', '24/7 monitoring'],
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
    transition: "Got your score? Now let's fix it.",
    offer: {
      eyebrow: 'AEO agent · $49/mo',
      title: 'Want to fix this for good?',
      text: 'No more paying for one-off audits. Hire the AEO agent to watch your site visibility 24/7.',
      primary: { label: 'Buy the AEO agent for $49/mo', href: '/en/agents/aeo-auditor' },
      secondary: { label: 'See all solutions', href: '/en/agents' },
      plans: [
        {
          name: 'Agent OS',
          price: '$29/mo',
          note: 'Dashboard, 1000 credits and access to agents.',
          href: '/en/pricing',
        },
        {
          name: 'AEO agent',
          price: '$49/mo',
          note: 'Site fixes and 24/7 visibility monitoring.',
          href: '/en/agents/aeo-auditor',
        },
      ],
    },
  },
  faq: {
    label: '/ FAQ',
    title: 'The short version',
    items: [
      {
        q: 'How is AI search different from plain SEO?',
        a: 'In classic search you compete for a link in the results. In ChatGPT, Perplexity and Google AI Overviews you compete for a mention and a citation inside the answer. We make AI name your business, not a competitor.',
      },
      {
        q: 'Is the score really generated in 10 seconds?',
        a: 'Yes. The mini-audit reads the homepage and four public site files. It usually takes a few seconds. Then you connect Agent OS and hire the AEO agent that fixes the site.',
      },
      {
        q: 'Why a subscription instead of a one-off audit?',
        a: 'AI visibility is not static: models refresh answers and cite new pages. The AEO agent at $49/mo watches the site 24/7, applies fixes and reports back. A one-off audit goes stale the same day.',
      },
      {
        q: 'Do you guarantee the top spot in ChatGPT?',
        a: 'No. Nobody controls model answers directly. We guarantee measurable work: a baseline, growing mentions and citations, and a transparent report for every prompt.',
      },
      {
        q: 'How much does it cost to start?',
        a: 'Agent OS is $29/mo: the dashboard, 1000 credits and access to agents. The AEO agent is $49/mo. Subscriptions can be cancelled anytime, with no hidden fees.',
      },
      {
        q: 'Which industries do you work with?',
        a: 'Clinics, hotels, B2B and service businesses. Each niche has its own prompts and sources; the method is the same: a scan, a subscription and an agent that works on AI search visibility.',
      },
      {
        q: 'How is this different from GeoReady or HubSpot?',
        a: 'Tools give you a score and monitoring. We go further: the AEO agent applies site fixes and watches visibility 24/7. The scan is free, Agent OS is $29/mo and agents start at $49/mo.',
      },
      {
        q: 'What do you need from the business?',
        a: 'Site access, company facts, services and reviews. No technical team is needed: the agent applies the fixes, and the dashboard and launch are already part of the subscription.',
      },
    ],
  },
  finalCta: {
    title: 'See who AI recommends instead of you',
    lead: 'The free score is right here. The dashboard and agents are in the marketplace.',
    primary: 'Browse agents',
    primaryHref: '/en/agents',
    secondary: 'Contact us',
    secondaryHref: '/en/contact',
  },
};

/** RU — канонический язык, EN — двойник под /en/ai-search. */
export const LEAD_GEN: Record<LeadGenLang, LeadGenCopy> = { ru: RU, en: EN };

export function leadGenCopy(lang: LeadGenLang): LeadGenCopy {
  return LEAD_GEN[lang];
}
