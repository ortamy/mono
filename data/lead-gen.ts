/**
 * AI Search (AEO) — видимость стоматологии в ответах ChatGPT, Perplexity, Gemini
 * и Google AI Overviews.
 *
 * Это единственный источник текстов для пары `/lead-gen` ↔ `/en/lead-gen`:
 * страницы отличаются только словарём, разметка — в
 * components/lead-gen/landing.tsx. Маршрут сохранён исторически (бывший Lead Gen
 * System / «Клиентский поток»), но продукт здесь другой: AEO-аудит,
 * оптимизация и продвижение клиники в AI-поиске.
 *
 * Тарифы этого лендинга — $1,000 setup + $500/мес — намеренно живут только
 * здесь. В data/offers.ts и на /pricing у SMB-оффера остаётся $300/мес:
 * это разные продукты, и синхронизировать их «на глаз» нельзя. Если цена AEO
 * меняется, правьте этот файл, а не лестницу офферов.
 *
 * Правила, которые держат файл честным:
 *  - EN-словарь не содержит кириллицы: tests/lead-gen.test.mts это проверяет;
 *  - EN hero зафиксирован решением заказчика дословно:
 *    "Stop losing patients to ChatGPT's recommendations." — не переписывать;
 *  - три шага всегда Audit → Optimize → Promote, по три пункта в каждом;
 *  - обещания измеримые: никаких гарантий «первого места в ChatGPT»;
 *  - подписи кнопок — не длиннее двух слов (docs/ui/RULES.md §1).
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
    title: 'AI-поиск для стоматологий — видимость в ChatGPT, Perplexity и AI Overviews',
    description:
      'Аудит, оптимизация и продвижение клиники в AI-поиске: реальные запросы пациентов, разрыв с конкурентами, цитируемые страницы и ежемесячный реаудит. $1,000 настройка + $500/мес.',
  },
  hero: {
    eyebrow: '/ AI-поиск',
    title: 'Пациенты спрашивают ChatGPT — он советует конкурентов.',
    lead: 'Пациент выбирает клинику по ответу AI ещё до звонка. Мы делаем так, чтобы модель называла вашу клинику — с цитатой на ваш сайт, а не на сайт конкурента.',
    primaryCta: 'Получить аудит',
    primaryHref: '/contact',
    secondaryCta: 'Смотреть процесс',
    secondaryHref: '#how',
    note: 'Первый аудит — за пять рабочих дней: 20 реальных запросов пациентов, базовая видимость, разрыв с конкурентами и источники, которые цитируют модели.',
    chips: ['Стоматологии', 'ChatGPT · Perplexity · Gemini', 'Google AI Overviews'],
    mockup: {
      label: 'Карта AI-ответов',
      badge: 'AI',
      query: '«Кто лучший стоматолог рядом со мной?»',
      note: 'Демо-данные: видимость клиники в ответах AI до начала работы.',
      rows: [
        { label: 'Конкурент A', value: '82%', width: 82 },
        { label: 'Конкурент B', value: '61%', width: 61 },
        { label: 'Ваша клиника', value: '0%', width: 2 },
      ],
    },
  },
  problem: {
    label: '/ Проблема',
    title: 'AI-поиск уже выбирает клинику за пациента',
    items: [
      'Пациент спрашивает модель, а не поисковую строку: ответ без вашей клиники — это потерянная запись.',
      'Модели цитируют источники, которые им удобно читать: структурированные страницы, каталоги, отзывы и внешние упоминания.',
      'Обычное SEO не закрывает разрыв: без schema, llms.txt и цитируемых страниц AI просто не знает о вас.',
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
        desc: 'Проверяем реальные запросы пациентов в ChatGPT, Perplexity, Gemini и Google AI Overviews.',
        bullets: [
          '20–30 запросов пациентов',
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
          'Единые факты о клинике на внешних площадках',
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
    lead: 'Настройка запускает аудит и оптимизацию, подписка держит видимость и продвигает клинику каждый месяц.',
    setup: {
      label: 'Настройка',
      price: '$1,000',
      priceNote: 'разово',
      features: [
        'Аудит по 20–30 запросам пациентов',
        'Schema.org, llms.txt и страницы услуг',
        'Первые цитируемые страницы и источники',
      ],
      cta: 'Обсудить запуск',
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
        'AI-консьерж для записи из AI',
      ],
      cta: 'Обсудить запуск',
      href: '/contact',
    },
    footnote:
      'Цены действуют только для этого лендинга: AEO-аудит и продвижение для стоматологий. Для других ниш смету считаем отдельно.',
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
        a: 'Модели обновляют ответы и цитируют новые страницы. Подписка — это регулярные публикации, внешние упоминания, реаудит и AI-консьерж, который превращает пришедшего из AI в запись.',
      },
      {
        q: 'Вы гарантируете первое место в ChatGPT?',
        a: 'Нет. Никто не управляет ответами модели напрямую. Мы гарантируем измеримую работу: базовую линию, рост упоминаний и цитирований, прозрачный отчёт по каждому запросу.',
      },
      {
        q: 'Работаете только со стоматологиями?',
        a: 'Этот лендинг — про стоматологии. Для других ниш AEO-аудит и продвижение считаем отдельно, по той же методике.',
      },
      {
        q: 'Что нужно от клиники?',
        a: 'Доступ к сайту, факты о клинике, услуги и отзывы. Технической команды не нужно: размеченные страницы, llms.txt и публикации берём на себя.',
      },
    ],
  },
  finalCta: {
    title: 'Узнайте, кого ChatGPT советует вместо вас',
    lead: 'Покажем базовую видимость и разрыв с конкурентами — без обязательств.',
    primary: 'Получить аудит',
    primaryHref: '/contact',
    secondary: 'Смотреть тарифы',
    secondaryHref: '#pricing',
  },
};

const EN: LeadGenCopy = {
  meta: {
    title: 'AI Search visibility for dental clinics — show up in ChatGPT, Perplexity and AI Overviews',
    description:
      'Audit, optimisation and promotion for your clinic in AI search: real patient prompts, the competitor gap, citable pages and a monthly re-audit. $1,000 setup + $500/mo.',
  },
  hero: {
    eyebrow: '/ AI Search',
    title: "Stop losing patients to ChatGPT's recommendations.",
    lead: 'Patients pick a clinic from an AI answer before they ever call. We make the model name your clinic — with a citation to your site, not to a competitor.',
    primaryCta: 'Get audit',
    primaryHref: '/en/contact',
    secondaryCta: 'See process',
    secondaryHref: '#how',
    note: 'The first audit takes five business days: 20 real patient prompts, your baseline visibility, the competitor gap and the sources AI models cite.',
    chips: ['Dental clinics', 'ChatGPT · Perplexity · Gemini', 'Google AI Overviews'],
    mockup: {
      label: 'AI answer map',
      badge: 'AI',
      query: '“Who is the best dentist near me?”',
      note: 'Demo data: clinic visibility in AI answers before the work starts.',
      rows: [
        { label: 'Competitor A', value: '82%', width: 82 },
        { label: 'Competitor B', value: '61%', width: 61 },
        { label: 'Your clinic', value: '0%', width: 2 },
      ],
    },
  },
  problem: {
    label: '/ The problem',
    title: 'AI search is already choosing a clinic for your patient',
    items: [
      'Patients ask the model, not the search bar: an answer without your clinic is a lost booking.',
      'Models cite sources that are easy to read: structured pages, directories, reviews and third-party mentions.',
      'Plain SEO does not close the gap: without schema, llms.txt and citable pages, AI simply does not know you.',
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
        desc: 'We test real patient prompts against ChatGPT, Perplexity, Gemini and Google AI Overviews.',
        bullets: [
          '20–30 real patient prompts',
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
          'Consistent clinic facts across third-party sites',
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
        'Audit across 20–30 patient prompts',
        'Schema.org, llms.txt and service pages',
        'First citable pages and sources',
      ],
      cta: 'Discuss launch',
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
        'AI concierge for AI-referred bookings',
      ],
      cta: 'Discuss launch',
      href: '/en/contact',
    },
    footnote:
      'These prices apply to this landing only: AEO audit and promotion for dental clinics. Other niches are scoped separately.',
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
        a: 'Models refresh answers and cite new pages. The monthly plan covers regular publishing, third-party mentions, re-audits and an AI concierge that turns an AI-referred visitor into a booking.',
      },
      {
        q: 'Do you guarantee the top spot in ChatGPT?',
        a: 'No. Nobody controls model answers directly. We guarantee measurable work: a baseline, growing mentions and citations, and a transparent report for every prompt.',
      },
      {
        q: 'Do you work only with dental clinics?',
        a: 'This landing is for dental clinics. Other niches are scoped separately with the same methodology.',
      },
      {
        q: 'What do you need from the clinic?',
        a: 'Site access, clinic facts, services and reviews. No technical team is needed: we build the marked-up pages, llms.txt and publications ourselves.',
      },
    ],
  },
  finalCta: {
    title: 'See who ChatGPT recommends instead of you',
    lead: 'We will show your baseline visibility and the competitor gap — no strings attached.',
    primary: 'Get audit',
    primaryHref: '/en/contact',
    secondary: 'View pricing',
    secondaryHref: '#pricing',
  },
};

/** RU — канонический язык, EN — двойник под /en/lead-gen. */
export const LEAD_GEN: Record<LeadGenLang, LeadGenCopy> = { ru: RU, en: EN };

export function leadGenCopy(lang: LeadGenLang): LeadGenCopy {
  return LEAD_GEN[lang];
}
