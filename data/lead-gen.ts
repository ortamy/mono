/**
 * AI Search (AEO) — видимость бизнеса в ответах ChatGPT, Perplexity, Gemini
 * и Google AI Overviews.
 *
 * Это единственный источник текстов для пары `/ai-search` ↔ `/en/ai-search`:
 * страницы отличаются только словарём, разметка — в
 * components/lead-gen/landing.tsx. Маршрут сохранён исторически (бывший Lead Gen
 * System / «Клиентский поток»), но продукт здесь другой: AEO-аудит,
 * оптимизация и продвижение бизнеса в AI-поиске.
 *
 * Позиционирование после CRO-аудита — не «сайт для стоматологии», а AEO для
 * клиник, отелей, B2B и сферы услуг. Поэтому в текстах нет отраслевых
 * ограничений: примеры в hero-макете обезличены, боли описаны через потерянные
 * заявки и выручку, а не через одну нишу.
 *
 * Тарифы этого лендинга — $1,000 setup + $500/мес — намеренно живут только
 * здесь. В data/offers.ts и на /pricing у SMB-оффера остаётся $300/мес:
 * это разные продукты, и синхронизировать их «на глаз» нельзя. Если цена AEO
 * меняется, правьте этот файл, а не лестницу офферов.
 *
 * Правила, которые держат файл честным:
 *  - EN-словарь не содержит кириллицы: tests/lead-gen.test.mts это проверяет;
 *  - EN hero зафиксирован решением заказчика дословно:
 *    "Your business is invisible to ChatGPT. We fix that." — не переписывать;
 *  - три шага всегда Audit → Optimize → Promote, по три пункта в каждом;
 *  - обещания измеримые: никаких гарантий «первого места в ChatGPT»;
 *  - подписи кнопок — не длиннее двух слов (docs/ui/RULES.md §1). EN-CTA
 *    «Get AEO Audit» утверждён заказчиком в CRO-аудите как исключение из
 *    лимита по аналогии с кампанийными CTA.
 */

export type LeadGenLang = 'ru' | 'en';

/** Карточка тарифа: setup или monthly — структура одна, цены разные. */
export interface LeadGenPriceCard {
  /** Подпись тарифа: «Настройка» / «Подписка». */
  label: string;
  /** Цена одной строкой: «$1,000» или «$500». */
  price: string;
  /** Период или характер платежа: «разово», «в месяц». */
  priceNote: string;
  /** Что входит в этот платёж: три-четыре пункта, чтобы карточка не стала прайсом. */
  features: readonly string[];
  cta: string;
  href: string;
}

export interface LeadGenCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    eyebrow: string;
    /** EN-заголовок зафиксирован дословно — см. шапку файла. */
    title: string;
    lead: string;
    primaryCta: string;
    primaryHref: string;
    secondaryCta: string;
    secondaryHref: string;
    note: string;
    chips: readonly string[];
    /**
     * Декоративный пример ответа AI в правой колонке hero. Это не данные
     * клиента: подпись под карточкой прямо говорит «демо-данные».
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
  how: {
    label: string;
    title: string;
    lead: string;
    /** Ровно три шага: аудит → оптимизация → продвижение. */
    steps: readonly {
      num: string;
      title: string;
      desc: string;
      bullets: readonly string[];
    }[];
  };
  pricing: {
    label: string;
    title: string;
    lead: string;
    setup: LeadGenPriceCard;
    monthly: LeadGenPriceCard;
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
    title: 'AI-поиск для бизнеса — видимость в ChatGPT, Perplexity и AI Overviews',
    description:
      'AEO-аудит, оптимизация и продвижение бизнеса в AI-поиске: реальные запросы клиентов, разрыв с конкурентами, цитируемые страницы и ежемесячный реаудит. $1,000 настройка + $500/мес.',
  },
  hero: {
    eyebrow: '/ AI-поиск',
    title: 'Ваш бизнес невидим для ChatGPT. Мы это исправим.',
    lead: 'AEO-оптимизация для бизнеса. Сделаем так, чтобы нейросети (ChatGPT, Gemini, Perplexity) рекомендовали вас, а не конкурентов. Для клиник, отелей, B2B и сферы услуг.',
    primaryCta: 'Получить AEO-аудит',
    primaryHref: '/contact',
    secondaryCta: 'Смотреть процесс',
    secondaryHref: '#how',
    note: 'Мини-аудит — сразу на странице. Полный аудит — за пять рабочих дней: 20 реальных запросов клиентов, базовая видимость, разрыв с конкурентами и источники, которые цитируют модели.',
    chips: ['Клиники и отели', 'B2B и сфера услуг', 'ChatGPT · Gemini · Perplexity'],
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
  how: {
    label: '/ Как это работает',
    title: 'Аудит → оптимизация → продвижение',
    lead: 'Не разовая настройка, а цикл: каждый месяц проверяем ответы модели и усиливаем то, что она цитирует.',
    steps: [
      {
        num: '01',
        title: 'Аудит',
        desc: 'Проверяем реальные запросы клиентов в ChatGPT, Gemini, Perplexity и Google AI Overviews.',
        bullets: [
          '20–30 запросов клиентов',
          'Базовая видимость и доля упоминаний',
          'Разрыв с конкурентами и цитируемые источники',
        ],
      },
      {
        num: '02',
        title: 'Оптимизация',
        desc: 'Перестраиваем сайт так, чтобы модели могли вас прочитать, понять и процитировать.',
        bullets: [
          'Schema.org, llms.txt и семантическая разметка',
          'Страницы знаний и услуг, NAP и отзывы',
          'Единые факты о бизнесе на внешних площадках',
        ],
      },
      {
        num: '03',
        title: 'Продвижение',
        desc: 'Публикуем цитируемые материалы и каждый месяц проверяем, как меняются ответы AI.',
        bullets: [
          'Страницы-ответы, FAQ, листинги и PR',
          'Внешние цитирования и упоминания',
          'Ежемесячный реаудит и AI-консьерж',
        ],
      },
    ],
  },
  pricing: {
    label: '/ Тариф',
    title: 'Один тариф — полный цикл AEO',
    lead: 'Настройка запускает аудит и оптимизацию, подписка держит видимость и продвигает бизнес каждый месяц.',
    setup: {
      label: 'Настройка',
      price: '$1,000',
      priceNote: 'разово',
      features: [
        'AEO-аудит по 20–30 запросам клиентов',
        'Schema.org, llms.txt и страницы услуг',
        'Первые цитируемые страницы и источники',
      ],
      cta: 'Получить AEO-аудит',
      href: '/contact',
    },
    monthly: {
      label: 'Подписка',
      price: '$500',
      priceNote: 'в месяц',
      features: [
        'Публикации, FAQ, листинги и PR',
        'Внешние цитирования и упоминания',
        'Ежемесячный реаудит и отчёт',
        'AI-консьерж для заявок из AI',
      ],
      cta: 'Получить AEO-аудит',
      href: '/contact',
    },
    footnote:
      'Цены действуют только для этого лендинга: AEO-аудит и продвижение для бизнеса. Смету под конкретную нишу считаем отдельно.',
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
        q: 'За сколько времени ответы AI изменятся?',
        a: 'Первый аудит — за пять рабочих дней. Первые изменения в цитируемых источниках обычно видны через 4–8 недель; стабильная видимость — результат нескольких месяцев публикаций и реаудитов.',
      },
      {
        q: 'Почему $500 в месяц, а не разовая настройка?',
        a: 'Модели обновляют ответы и цитируют новые страницы. Подписка — это регулярные публикации, внешние упоминания, реаудит и AI-консьерж, который превращает пришедшего из AI в заявку.',
      },
      {
        q: 'Вы гарантируете первое место в ChatGPT?',
        a: 'Нет. Никто не управляет ответами модели напрямую. Мы гарантируем измеримую работу: базовую линию, рост упоминаний и цитирований, прозрачный отчёт по каждому запросу.',
      },
      {
        q: 'С какими нишами вы работаете?',
        a: 'С клиниками, отелями, B2B и сферой услуг. У каждой ниши свои запросы и источники, методика одна: аудит, оптимизация и продвижение в AI-поиске.',
      },
      {
        q: 'Что нужно от бизнеса?',
        a: 'Доступ к сайту, факты о компании, услуги и отзывы. Технической команды не нужно: размеченные страницы, llms.txt и публикации берём на себя.',
      },
    ],
  },
  finalCta: {
    title: 'Узнайте, кого AI советует вместо вас',
    lead: 'Покажем базовую видимость и разрыв с конкурентами — без обязательств.',
    primary: 'Получить AEO-аудит',
    primaryHref: '/contact',
    secondary: 'Смотреть тарифы',
    secondaryHref: '#pricing',
  },
};

const EN: LeadGenCopy = {
  meta: {
    title: 'AI Search for business — visibility in ChatGPT, Perplexity and AI Overviews',
    description:
      'AEO audit, optimisation and promotion for your business in AI search: real customer prompts, the competitor gap, citable pages and a monthly re-audit. $1,000 setup + $500/mo.',
  },
  hero: {
    eyebrow: '/ AI Search',
    title: 'Your business is invisible to ChatGPT. We fix that.',
    lead: 'AEO for business. We make AI models (ChatGPT, Gemini, Perplexity) recommend you instead of competitors. For clinics, hotels, B2B, and services.',
    primaryCta: 'Get AEO Audit',
    primaryHref: '/en/contact',
    secondaryCta: 'See process',
    secondaryHref: '#how',
    note: 'The mini-audit runs right here. The full audit takes five business days: 20 real customer prompts, your baseline visibility, the competitor gap and the sources AI models cite.',
    chips: ['Clinics and hotels', 'B2B and services', 'ChatGPT · Gemini · Perplexity'],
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
  how: {
    label: '/ How it works',
    title: 'Audit → optimize → promote',
    lead: 'Not a one-time setup but a loop: every month we re-check the model answers and reinforce what gets cited.',
    steps: [
      {
        num: '01',
        title: 'Audit',
        desc: 'We test real customer prompts against ChatGPT, Perplexity, Gemini and Google AI Overviews.',
        bullets: [
          '20–30 real customer prompts',
          'Baseline visibility and share of voice',
          'Competitor gap and cited sources',
        ],
      },
      {
        num: '02',
        title: 'Optimize',
        desc: 'We restructure the site so models can read, understand and cite it.',
        bullets: [
          'Schema.org, llms.txt and semantic markup',
          'Knowledge and service pages, NAP and reviews',
          'Consistent business facts across third-party sites',
        ],
      },
      {
        num: '03',
        title: 'Promote',
        desc: 'We publish citable pages and re-check the answers every month.',
        bullets: [
          'Answer pages, FAQ, listings and PR',
          'Third-party citations and mentions',
          'Monthly re-audit and an AI concierge',
        ],
      },
    ],
  },
  pricing: {
    label: '/ Pricing',
    title: 'One plan, the full AEO loop',
    lead: 'Setup launches the audit and optimisation; the monthly plan keeps visibility growing.',
    setup: {
      label: 'Setup',
      price: '$1,000',
      priceNote: 'one-time',
      features: [
        'AEO audit across 20–30 customer prompts',
        'Schema.org, llms.txt and service pages',
        'First citable pages and sources',
      ],
      cta: 'Get AEO Audit',
      href: '/en/contact',
    },
    monthly: {
      label: 'Monthly',
      price: '$500',
      priceNote: 'per month',
      features: [
        'Answer pages, FAQ, listings and PR',
        'Third-party citations and mentions',
        'Monthly re-audit and report',
        'AI concierge for AI-referred leads',
      ],
      cta: 'Get AEO Audit',
      href: '/en/contact',
    },
    footnote:
      'These prices apply to this landing only: the AEO audit and promotion for business. Other niches are scoped separately.',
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
        q: 'How long until AI answers change?',
        a: 'The first audit takes five business days. The first changes in cited sources usually show up in 4–8 weeks; stable visibility is the result of several months of publishing and re-audits.',
      },
      {
        q: 'Why $500 per month instead of a one-time setup?',
        a: 'Models refresh answers and cite new pages. The monthly plan covers regular publishing, third-party mentions, re-audits and an AI concierge that turns an AI-referred visitor into a lead.',
      },
      {
        q: 'Do you guarantee the top spot in ChatGPT?',
        a: 'No. Nobody controls model answers directly. We guarantee measurable work: a baseline, growing mentions and citations, and a transparent report for every prompt.',
      },
      {
        q: 'Which industries do you work with?',
        a: 'Clinics, hotels, B2B and service businesses. Each niche has its own prompts and sources; the methodology is the same: audit, optimise and promote in AI search.',
      },
      {
        q: 'What do you need from the business?',
        a: 'Site access, company facts, services and reviews. No technical team is needed: we build the marked-up pages, llms.txt and publications ourselves.',
      },
    ],
  },
  finalCta: {
    title: 'See who AI recommends instead of you',
    lead: 'We will show your baseline visibility and the competitor gap — no strings attached.',
    primary: 'Get AEO Audit',
    primaryHref: '/en/contact',
    secondary: 'View pricing',
    secondaryHref: '#pricing',
  },
};

/** RU — канонический язык, EN — двойник под /en/ai-search. */
export const LEAD_GEN: Record<LeadGenLang, LeadGenCopy> = { ru: RU, en: EN };

export function leadGenCopy(lang: LeadGenLang): LeadGenCopy {
  return LEAD_GEN[lang];
}
