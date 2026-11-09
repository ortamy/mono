import type { BlogLang, BlogNiche } from './blog-types';

/**
 * Контент-план блога на октрябрь–ноябрь 2026.
 *
 * Зачем отдельный модуль, а не таблица в документе: по нему будет работать
 * генератор статей и скрипт проверки. Если тема, ключ или источник расходятся
 * с планом, это видно до публикации, а не после.
 *
 * Правила, зашитые в данные:
 *  - один slug и один главный запрос = одна статья (без каннибализации);
 *  - у каждого факта есть URL первоисточника;
 *  - вендорские исследования помечены `vendor` — в статье их нельзя подавать
 *    как независимую статистику;
 *  - кейсы — только реальные демо/портфолио или расчёт с явными допущениями,
 *    без выдуманных клиентов и результатов.
 */

/** `cross` — материал не про одну нишу, а про выбор/сравнение/автоматизацию. */
export type BlogPlanNiche = BlogNiche | 'cross';

/**
 * Тип источника:
 *  - study    — исследование/академическая работа;
 *  - official — официальная документация сервиса;
 *  - vendor   — исследование вендора (осторожно, помечаем в тексте);
 *  - estimate — наша оценка/расчёт, не внешний факт.
 */
export type BlogPlanSourceKind = 'study' | 'official' | 'vendor' | 'estimate';

export interface BlogPlanFact {
  /** Что именно утверждаем в статье. */
  claim: string;
  /** Название источника для ссылки. */
  source: string;
  url: string;
  year: string;
  kind: BlogPlanSourceKind;
  /** Оговорка: «вендорское», «диапазон зависит от договора» и т.п. */
  note?: string;
}

export interface BlogPlanLink {
  anchor: string;
  /** Slug статьи в этом же плане (язык берётся из записи). */
  slug: string;
}

export interface BlogPlanEntry {
  slug: string;
  lang: BlogLang;
  niche: BlogPlanNiche;
  /** new — сгенерировать с нуля; upgrade — переписать существующую запись. */
  kind: 'new' | 'upgrade';
  /** Рабочий заголовок (H1). */
  title: string;
  /** Главный поисковый запрос: один на статью. */
  keyword: string;
  secondaryKeywords: string[];
  intent: 'buy' | 'solve' | 'compare' | 'learn';
  /** Боль читателя, с которой начинается статья. */
  pain: string;
  /** Обещание статьи: что читатель получит. */
  angle: string;
  /** План H2: 5–7 разделов, без служебных CTA. */
  outline: string[];
  facts: BlogPlanFact[];
  /** Какой кейс/демо/расчёт использовать. */
  caseNote: string;
  /** Демо под нишу; для SaaS — кейс портфолио. */
  demoUrl?: string;
  internalLinks: BlogPlanLink[];
  cta: { label: string; href: string };
  metaTitle: string;
  metaDescription: string;
  /** Целевой объём в словах: [минимум, максимум]. */
  wordTarget: [number, number];
}

/* -------------------------------------------------------------------------- */
/* Факт-пак: только проверенные источники                                     */
/* -------------------------------------------------------------------------- */

const FACT_HBR_2011: BlogPlanFact = {
  claim:
    'Среднее время ответа на веб-лид — 42 часа; только 37% компаний ответили в течение часа, 23% не ответили вовсе; ответ в течение часа даёт почти 7x шанс квалифицировать лид.',
  source: 'Harvard Business Review, The Short Life of Online Sales Leads',
  url: 'https://hbr.org/2011/03/the-short-life-of-online-sales-leads',
  year: '2011',
  kind: 'study',
  note: '2 241 компания, тестовые веб-лиды; цифры часто цитируют как 47 часов — в статье 42.',
};

const FACT_OLDROYD_2007: BlogPlanFact = {
  claim:
    'Шанс дозвониться до лида падает в 100 раз, а шанс квалифицировать — в 21 раз, если первый звонок идёт через 30 минут вместо 5.',
  source: 'Oldroyd / InsideSales.com, Lead Response Management Study',
  url: 'https://www.onecavo.com/wp-content/uploads/2015/11/MIT-InsideSales.com_Lead-Response-Management.pdf',
  year: '2007',
  kind: 'study',
  note: 'Данные платформы InsideSales, анализ Oldroyd (MIT Sloan fellow). Это не публикация MIT.',
};

const FACT_XANT_2021: BlogPlanFact = {
  claim:
    'Конверсия в 8 раз выше при первом звонке в первые 5 минут; 77% лидов не получают ответа; меньше 1% первых попыток звонка — в первые 5 минут.',
  source: 'XANT / InsideSales.com, Lead Response Management 2021',
  url: 'https://www.insidesales.com/wp-content/uploads/2021/02/infographic_LeadRespMgmt2021.pdf',
  year: '2021',
  kind: 'vendor',
  note: '5,7 млн входящих лидов; вендорское исследование — помечаем в тексте.',
};

const FACT_DRIFT_2017: BlogPlanFact = {
  claim:
    'Только 7% из 433 B2B SaaS ответили на демо-форму в первые 5 минут; 55% не ответили за 5 рабочих дней; все 10 самых быстрых использовали live chat.',
  source: 'Drift (Salesloft), Lead Response Survey of 433 B2B SaaS companies',
  url: 'https://www.salesloft.com/resources/blog/lead-response-survey',
  year: '2017',
  kind: 'vendor',
  note: 'Вендорское исследование; используем как ориентир, а не как закон.',
};

const FACT_HUBSPOT_2018: BlogPlanFact = {
  claim:
    '82% покупателей считают мгновенный ответ важным, при этом «мгновенно» — это 10 минут или меньше.',
  source: 'HubSpot Research, consumer survey (live chat research)',
  url: 'https://blog.hubspot.com/sales/live-chat-go-to-market-flaw',
  year: '2018',
  kind: 'vendor',
  note: 'Вендорское исследование; в статье — «по данным HubSpot Research».',
};

const FACT_CUREUS_2023: BlogPlanFact = {
  claim:
    'Около 31% записей на приём в стоматологии были пропущены (анализ 14 066 электронных карт).',
  source: 'Alqahtani, Alawaji. Cureus, 2023 (PMC10656597)',
  url: 'https://doi.org/10.7759/cureus.47304',
  year: '2023',
  kind: 'study',
  note: 'Открытое исследование; выборка — стоматологическая школа, а не частная клиника.',
};

const FACT_BOOKING_COMMISSION: BlogPlanFact = {
  claim:
    'Booking.com берёт комиссию с каждой брони; процент зависит от страны, типа объекта и договора, отраслевой бенчмарк — около 15%.',
  source: 'Booking.com Partner Help + Skift (бенчмарк ~15%)',
  url: 'https://partner.booking.com/en-gb/help/payments-payouts-invoices/invoices/understanding-your-commission',
  year: '2026',
  kind: 'official',
  note: 'Booking.com не публикует единый процент; 15% — бенчмарк Skift, а не гарантированная ставка.',
};

const FACT_DRIFT_AFTER_HOURS: BlogPlanFact = {
  claim:
    '39% диалогов на сайте начинаются вне рабочих часов (9–17) — данные Drift по 30 млн диалогов.',
  source: 'Drift research (цитата в Gartner Peer Community)',
  url: 'https://gcom.pdo.aws.gartner.com/peer-community/post/some-really-interesting-insights-came-recent-drift-conversational-ai-research-month-statistic-stood-after-analysed-30million',
  year: '2023',
  kind: 'vendor',
  note: 'Вендорское исследование; в статье помечаем «по данным Drift».',
};

const FACT_VERSE_45: BlogPlanFact = {
  claim:
    '45% лидов приходят вне рабочих часов — вендорское исследование без опубликованной методологии.',
  source: 'Verse.ai, speed-to-lead research',
  url: 'https://verse.ai/blog/what-is-speed-to-lead-improve-response-time/',
  year: '2023',
  kind: 'vendor',
  note: 'Направление, а не точная цифра: в тексте — «по оценке Verse.ai».',
};

/** Цены нашего продукта — проверяемый факт из data/agent-packages.ts. */
const FACT_OUR_PRICING: BlogPlanFact = {
  claim:
    'Тарифы AI-консьержа: Старт — $49/мес, Рост — $99/мес, Премиум — $199/мес; 200 бесплатных диалогов без карты.',
  source: 'mono., страница тарифов и data/agent-packages.ts',
  url: '/pricing',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: цены и лимиты совпадают с публичной страницей тарифов.',
};

/* -------------------------------------------------------------------------- */
/* Факт-пак кластера AEO                                                      */
/* -------------------------------------------------------------------------- */

/** Рубрика AEO-сканера: 24 проверки в 7 категориях, балл 0–100. */
const FACT_AEO_SCAN: BlogPlanFact = {
  claim:
    'Бесплатный AEO-сканер проверяет 24 параметра в 7 категориях за 10 секунд: балл 0–100, три главные проблемы и отчёт по e-mail, без регистрации.',
  source: 'mono., AEO-сканер и публичная витрина /ai-search',
  url: '/ai-search',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: лимиты и формулировки совпадают с data/lead-gen.ts.',
};

/** Веса категорий из рубрики — суммарно 100. */
const FACT_AEO_WEIGHTS: BlogPlanFact = {
  claim:
    'Веса категорий AEO-оценки: discovery 18, structure 20, schema 18, meta 14, trust 14, llms 8, technical 8 — в сумме 100 баллов.',
  source: 'mono., открытая рубрика lib/aeo-audit/rubric.ts',
  url: '/ai-search',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: числа совпадают с RUBRIC и CATEGORY_WEIGHTS в коде.',
};

/** Доступ для AI-краулеров — отдельная проверка с весом 9. */
const FACT_AEO_CRAWLERS: BlogPlanFact = {
  claim: 'Проверка robots_ai_access весит 9 баллов и проверяет доступ для 6 AI-краулеров.',
  source: 'mono., рубрика AEO-сканера lib/aeo-audit/rubric.ts',
  url: '/ai-search',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: проверка robots_ai_access и список краулеров в коде.',
};

/** llms.txt — проверка с весом 8 из 100. */
const FACT_AEO_LLMS: BlogPlanFact = {
  claim:
    'Проверка llms_txt весит 8 баллов из 100: файл короче 50 символов получает половину баллов, отсутствие файла — ноль.',
  source: 'mono., рубрика AEO-сканера lib/aeo-audit/rubric.ts',
  url: '/ai-search',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: порог 50 символов и вес 8 заданы в коде.',
};

/** Подписки: Agent OS и AEO-агент. */
const FACT_AEO_PRICING: BlogPlanFact = {
  claim:
    'Agent OS — $29/мес: кабинет, 1000 кредитов и доступ к агентам. AEO-агент — $49/мес: вносит правки на сайте и следит за видимостью 24/7.',
  source: 'mono., data/lead-gen.ts и /ai-search',
  url: '/ai-search',
  year: '2026',
  kind: 'official',
  note: 'Внутренний факт: цены совпадают с витриной и FAQ на /ai-search.',
};

/* -------------------------------------------------------------------------- */
/* Новые статьи: RU                                                           */
/* -------------------------------------------------------------------------- */

const RU_NEW: BlogPlanEntry[] = [
  {
    slug: 'ai-concierge-price-georgia',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Сколько стоит AI-консьерж для клиники и отеля в Грузии',
    keyword: 'сколько стоит ai консьерж',
    secondaryKeywords: ['цена чат-бота для сайта', 'ai консьерж для клиники цена', 'чат-бот для отеля цена'],
    intent: 'buy',
    pain:
      'Владелец клиники или отеля видит предложения «от 100 GEL» и «от 5 000 GEL» и не понимает, за что платит и окупится ли это.',
    angle:
      'Разложить цену по компонентам (запуск, подписка, интеграции), показать тарифы и лимиты и посчитать окупаемость на примере клиники и отеля.',
    outline: [
      'Сколько стоит AI-консьерж: из чего складывается цена',
      'Тарифы и лимиты: что входит',
      'Что стоит отдельно: интеграции и запуск',
      'Расчёт окупаемости для клиники',
      'Расчёт окупаемости для отеля',
      'Как проверить решение до оплаты',
    ],
    facts: [FACT_OUR_PRICING, FACT_CUREUS_2023, FACT_BOOKING_COMMISSION, FACT_HBR_2011],
    caseNote:
      'Демо dental-house (запись и вопрос о цене) и demo/hotel; два расчёта: клиника на 2 кресла и отель на 30 номеров.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'куда утекают заявки клиники', slug: 'klinika-teryayet-zayavki' },
      { anchor: 'прямые брони отеля против Booking.com', slug: 'otel-pryamye-broni' },
      { anchor: 'как выбрать подрядчика', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Посмотреть тарифы', href: '/pricing/' },
    metaTitle: 'Сколько стоит AI-консьерж в Грузии и как он окупается',
    metaDescription:
      'Разбираем цену AI-консьержа для клиники и отеля в Грузии: тарифы, лимиты, интеграции и расчёт окупаемости на цифрах 2026 года — до и после запуска.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'klinika-teryayet-zayavki',
    lang: 'ru',
    niche: 'dental',
    kind: 'new',
    title: '7 мест, где клиника теряет пациентов',
    keyword: 'клиника теряет пациентов',
    secondaryKeywords: ['клиника теряет заявки', 'пропущенные звонки клиника', 'пациент не дозвонился', 'заявки из Instagram клиника'],
    intent: 'solve',
    pain:
      'Пациент звонит в пик, пишет в Instagram или WhatsApp, не получает ответа и записывается в другую клинику.',
    angle:
      'Показать семь точек утечки — от звонка в пик до отсутствия follow-up — и что делать с каждой, с расчётом потерь в GEL.',
    outline: [
      'Почему клиника теряет пациентов на звонке в пик',
      'Точка 2: вечер и выходные',
      'Точка 3: Instagram и WhatsApp',
      'Точка 4: форма на сайте без ответа',
      'Точка 5: вопрос о цене остался без ответа',
      'Точка 6: записался и не пришёл',
      'Точка 7: нет повторного касания',
      'Как закрыть все семь точек',
    ],
    facts: [FACT_CUREUS_2023, FACT_HBR_2011, FACT_HUBSPOT_2018, FACT_DRIFT_AFTER_HOURS],
    caseNote:
      'Демо dental-house: вопрос о чистке и цене, запись на приём, передача заявки. Расчёт: 60 звонков в неделю, 20% пропущенных, средний чек 150 GEL.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
      { anchor: 'заявки ночью и в выходные', slug: 'zayavki-nochyu' },
      { anchor: 'как выбрать AI-чат', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Попробовать демо клиники', href: '/demo/dental-house/' },
    metaTitle: '7 мест, где клиника теряет пациентов',
    metaDescription:
      'Семь точек, где клиника теряет пациентов: пропущенные звонки, Instagram, WhatsApp, форма и неявки. Расчёт потерь в GEL и что делать с каждой точкой.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'otel-pryamye-broni',
    lang: 'ru',
    niche: 'hotel',
    kind: 'new',
    title: 'Как вернуть гостей с Booking.com и сэкономить 15%',
    keyword: 'как вернуть гостей с booking com',
    secondaryKeywords: ['прямые брони отель', 'комиссия booking.com', 'как получать прямые брони', 'чат-бот для отеля'],
    intent: 'solve',
    pain:
      'Гость находит отель на Booking.com, платит комиссию в 15% и не возвращается на сайт отеля напрямую.',
    angle:
      'Разобрать комиссию OTA, показать, что гость спрашивает до брони, и как AI-консьерж отвечает на сайте и возвращает прямую бронь.',
    outline: [
      'Как вернуть гостей с Booking.com и сколько стоит одна бронь',
      'Почему гость уходит на Booking.com',
      'Что спрашивает гость до брони',
      'Как AI-консьерж возвращает прямую бронь',
      'Расчёт на 30 номеров',
      'Чек-лист прямых броней',
    ],
    facts: [FACT_BOOKING_COMMISSION, FACT_DRIFT_AFTER_HOURS, FACT_HUBSPOT_2018],
    caseNote:
      'Демо demo/hotel: вопрос о завтраке и позднем заезде, бронь. Расчёт: 30 номеров, ADR 200 GEL, загрузка 60%, комиссия 15%.',
    demoUrl: '/demo/hotel/',
    internalLinks: [
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
      { anchor: 'заявки ночью и в выходные', slug: 'zayavki-nochyu' },
      { anchor: 'как выбрать AI-чат', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Открыть демо отеля', href: '/demo/hotel/' },
    metaTitle: 'Как вернуть гостей с Booking.com и сэкономить 15%',
    metaDescription:
      'Как отель в Тбилиси возвращает прямые брони: разбор комиссии Booking.com около 15%, вопросы гостя до брони и расчёт экономии в GEL на 30 номерах.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'kak-vybrat-ai-chat',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: '12 вопросов подрядчику перед покупкой AI-чата',
    keyword: 'вопросы подрядчику перед покупкой ai чата',
    secondaryKeywords: ['как выбрать ai чат', 'ai чат для сайта', 'чат-бот подрядчик', 'проверить чат-бота'],
    intent: 'compare',
    pain:
      'Все демо выглядят одинаково, а на деле одни боты отвечают по базе знаний, другие просто пересылают заявку менеджеру.',
    angle:
      'Дать 12 проверяемых вопросов: база знаний, интеграции, эскалация, язык, SLA, данные, цена — и красные флаги, которые видны на демо.',
    outline: [
      'Как выбрать AI-чат, который не сломается на первом вопросе',
      '12 вопросов подрядчику перед покупкой AI-чата',
      'Красные флаги на демо',
      'Как провести пилот за неделю',
      'Что должно быть в договоре',
      'Что смотреть в отчёте после пилота',
    ],
    facts: [FACT_HBR_2011, FACT_DRIFT_2017, FACT_HUBSPOT_2018],
    caseNote:
      'Сравнение на демо dental-house и demo/hotel: как бот отвечает по базе знаний, когда эскалирует и как передаёт заявку.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
      { anchor: 'куда утекают заявки клиники', slug: 'klinika-teryayet-zayavki' },
      { anchor: 'квалификация лидов в SaaS', slug: 'saas-kvalifikaciya-lidov' },
    ],
    cta: { label: 'Записаться на разбор', href: '/contact/' },
    metaTitle: '12 вопросов подрядчику перед покупкой AI-чата',
    metaDescription:
      '12 вопросов, которые отсеивают демо-обёртки от рабочего AI-чата: база знаний, интеграции, эскалация, SLA, данные и цена. Чек-лист пилота на неделю.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'saas-kvalifikaciya-lidov',
    lang: 'ru',
    niche: 'saas',
    kind: 'new',
    title: 'Как AI-консьерж экономит время на квалификации лидов в SaaS',
    keyword: 'квалификация лидов saas',
    secondaryKeywords: ['ai консьерж для saas', 'лиды с сайта saas', 'скорость ответа на лид'],
    intent: 'solve',
    pain:
      'Заявка с сайта ждёт ответа часами, SDR тратит время на нецелевых, а демо бронируют единицы.',
    angle:
      'Связать скорость первого ответа с конверсией в демо и показать, какие вопросы консьерж закрывает до встречи с продавцом.',
    outline: [
      'Почему лид с сайта остывает',
      'Что говорят цифры скорости ответа',
      'Квалификация лидов в SaaS: какие вопросы задаёт консьерж до демо',
      'Расчёт на 300 заявок в месяц',
      'Что мерить после запуска',
      'Кейс: агент продаж для B2B',
    ],
    facts: [FACT_OLDROYD_2007, FACT_HBR_2011, FACT_XANT_2021, FACT_DRIFT_2017],
    caseNote:
      'Кейс портфолио sales-agent-b2b: агент квалифицирует лид и передаёт в CRM; плюс расчёт на 300 заявок.',
    demoUrl: '/ai-agents/work/sales-agent-b2b/',
    internalLinks: [
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
      { anchor: 'как выбрать AI-чат', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Посмотреть кейс sales-агента', href: '/ai-agents/work/sales-agent-b2b/' },
    metaTitle: 'AI-консьерж и квалификация лидов в SaaS',
    metaDescription:
      'Скорость ответа, квалификация до демо и экономия времени SDR: как AI-консьерж в SaaS закрывает рутину продаж и какую конверсию мерить после запуска.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'zayavki-nochyu',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Как не терять клиентов в нерабочее время',
    keyword: 'как не терять клиентов в нерабочее время',
    secondaryKeywords: ['заявки в нерабочее время', 'чат-бот ночью', 'заявки в выходные', 'ai администратор круглосуточно'],
    intent: 'solve',
    pain:
      'После 18:00 и в выходные заявки копятся в почте и мессенджерах, а утром часть клиентов уже записалась к конкурентам.',
    angle:
      'Показать, что происходит с ночной заявкой, как AI-консьерж отвечает и записывает, и где границы — например, он не даёт медицинских советов.',
    outline: [
      'Как не терять клиентов в нерабочее время',
      'Что происходит с обращением после 18:00',
      'Как отвечает AI-консьерж',
      'Границы: что бот не должен делать',
      'Расчёт потерь на ночных заявках',
      'Чек-лист круглосуточной записи',
    ],
    facts: [FACT_DRIFT_AFTER_HOURS, FACT_VERSE_45, FACT_HUBSPOT_2018],
    caseNote:
      'Демо dental-house: вечерний вопрос о записи и цене, бот предлагает слот и передаёт заявку. Расчёт: 20 вечерних обращений в неделю.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'куда утекают заявки клиники', slug: 'klinika-teryayet-zayavki' },
      { anchor: 'прямые брони отеля', slug: 'otel-pryamye-broni' },
      { anchor: 'как выбрать AI-чат', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Попробовать вечерний сценарий', href: '/demo/dental-house/' },
    metaTitle: 'Как не терять клиентов в нерабочее время',
    metaDescription:
      'Что происходит с заявкой после 18:00 и в выходные, как AI-консьерж отвечает и записывает клиента, где границы автоматизации и как посчитать потери.',
    wordTarget: [1000, 1400],
  },
];

/* -------------------------------------------------------------------------- */
/* Новые статьи: EN                                                           */
/* -------------------------------------------------------------------------- */

const EN_NEW: BlogPlanEntry[] = [
  {
    slug: 'hotel-ai-concierge-upsell',
    lang: 'en',
    niche: 'hotel',
    kind: 'new',
    title: 'Hotel AI Concierge for Guest Questions, Upsells and Direct Bookings',
    keyword: 'hotel ai concierge',
    secondaryKeywords: ['hotel ai chatbot', 'hotel guest messaging automation', 'direct booking hotel'],
    intent: 'solve',
    pain:
      'Guests message late at night, questions go unanswered until morning, upsells are never offered, and OTA commission eats the margin.',
    angle:
      'Show what guests ask before and after booking, how an AI concierge answers and sells extras, and how that shifts bookings direct.',
    outline: [
      'What hotel guests ask an AI concierge before booking',
      'Where AI helps and where it does not',
      'Upsells: breakfast, late checkout, transfers',
      'Direct bookings versus OTA commission',
      'How to measure the impact',
      'See it in action',
    ],
    facts: [FACT_BOOKING_COMMISSION, FACT_DRIFT_AFTER_HOURS, FACT_HUBSPOT_2018],
    caseNote:
      'Hotel demo: breakfast and late-checkout questions, booking flow. Worked example: 30 rooms, ADR 200 GEL, 60% occupancy, 15% commission.',
    demoUrl: '/demo/hotel/',
    internalLinks: [
      { anchor: 'direct bookings versus Booking.com', slug: 'direct-bookings-vs-booking-com-hotel-commission-ai' },
      { anchor: 'what an AI concierge costs', slug: 'ai-concierge-cost-2026' },
      { anchor: 'guardrails for clinics and hotels', slug: 'ai-concierge-guardrails-clinics-hotels' },
      { anchor: 'how to choose a vendor', slug: 'how-to-choose-ai-concierge-vendor' },
    ],
    cta: { label: 'Open the hotel demo', href: '/demo/hotel/' },
    metaTitle: 'Hotel AI Concierge for Guest Questions and Upsells',
    metaDescription:
      'How a hotel AI concierge answers late-night guest questions, sells breakfast and late checkout, and wins direct bookings against 15% OTA commission.',
    wordTarget: [1100, 1500],
  },
  {
    slug: 'saas-ai-concierge-roi',
    lang: 'en',
    niche: 'saas',
    kind: 'new',
    title: 'AI Concierge ROI for SaaS from MQL to Booked Demo',
    keyword: 'ai concierge roi saas',
    secondaryKeywords: ['ai concierge for saas', 'saas demo booking automation', 'speed to lead saas'],
    intent: 'buy',
    pain:
      'Demo requests go cold within hours, SDRs cannot keep up, and too few qualified buyers reach a calendar slot.',
    angle:
      'Connect first-response speed to booked demos, show the ROI math, and explain what the concierge qualifies before the call.',
    outline: [
      'Why demo requests go cold',
      'AI concierge ROI for SaaS: the speed-to-lead math',
      'What the concierge qualifies before the demo',
      'Worked example: 300 demo requests a month',
      'What to measure after launch',
      'See it in action',
    ],
    facts: [FACT_OLDROYD_2007, FACT_HBR_2011, FACT_XANT_2021, FACT_DRIFT_2017],
    caseNote:
      'Sales-agent portfolio case: qualifies inbound leads and hands off to sales; worked example on 300 monthly demo requests.',
    demoUrl: '/ai-agents/work/sales-agent-b2b/',
    internalLinks: [
      { anchor: 'AI concierge versus chatbot for SaaS', slug: 'ai-concierge-saas-vs-chatbot' },
      { anchor: 'what an AI concierge costs', slug: 'ai-concierge-cost-2026' },
      { anchor: 'chatbot versus form versus phone', slug: 'ai-chatbot-vs-contact-form-vs-phone' },
      { anchor: 'how to choose a vendor', slug: 'how-to-choose-ai-concierge-vendor' },
    ],
    cta: { label: 'See the sales-agent case', href: '/ai-agents/work/sales-agent-b2b/' },
    metaTitle: 'AI Concierge ROI for SaaS from MQL to Booked Demo',
    metaDescription:
      'The ROI of an AI concierge for SaaS: speed-to-lead benchmarks, what it qualifies before a demo, and a worked example on 300 monthly requests.',
    wordTarget: [1200, 1600],
  },
  {
    slug: 'ai-chatbot-vs-contact-form-vs-phone',
    lang: 'en',
    niche: 'cross',
    kind: 'new',
    title: 'AI Chatbot vs Contact Form vs Phone for Capturing Leads',
    keyword: 'ai chatbot vs contact form',
    secondaryKeywords: ['chat widget vs form', 'best way to capture website leads', 'after hours lead capture'],
    intent: 'compare',
    pain:
      'A site has a form, a phone number and a chat widget, but nobody knows which channel actually produces booked customers.',
    angle:
      'Compare the three channels on speed, friction, cost and lead quality, then give a decision matrix and a test plan.',
    outline: [
      'The four costs of every lead channel',
      'Contact form: low friction, low intent',
      'Phone: high intent, high friction',
      'AI chatbot vs contact form: speed and qualification',
      'Comparison table',
      'How to test it on your own site',
    ],
    facts: [FACT_HUBSPOT_2018, FACT_DRIFT_AFTER_HOURS, FACT_HBR_2011],
    caseNote:
      'Dental and hotel demos: one conversation books a slot while a form waits for a callback. Worked example on 1,000 monthly visits.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'AI receptionist versus answering service', slug: 'ai-receptionist-vs-answering-service' },
      { anchor: 'what an AI concierge costs', slug: 'ai-concierge-cost-2026' },
      { anchor: 'hotel AI concierge', slug: 'hotel-ai-concierge-upsell' },
      { anchor: 'how to choose a vendor', slug: 'how-to-choose-ai-concierge-vendor' },
    ],
    cta: { label: 'Try a live conversation', href: '/demo/dental-house/' },
    metaTitle: 'AI Chatbot vs Contact Form vs Phone for Capturing Leads',
    metaDescription:
      'Contact form, phone or AI chatbot: compare speed, friction, cost and lead quality, with a decision matrix and a test plan for your own website.',
    wordTarget: [1100, 1500],
  },
  {
    slug: 'how-to-choose-ai-concierge-vendor',
    lang: 'en',
    niche: 'cross',
    kind: 'new',
    title: 'How to Choose an AI Concierge in 12 Questions',
    keyword: 'how to choose ai concierge',
    secondaryKeywords: ['ai concierge vendor checklist', 'ai chatbot vendor questions', 'ai concierge implementation'],
    intent: 'compare',
    pain:
      'Vendors promise the same things, and it is hard to tell a working assistant from a demo wrapper before signing.',
    angle:
      'Give 12 checkable questions on knowledge, integrations, escalation, language, SLA, data ownership and pricing, plus red flags and a one-week pilot.',
    outline: [
      'How to choose an AI concierge when every demo looks the same',
      'The 12 questions',
      'Red flags to watch for',
      'A one-week pilot checklist',
      'Contract terms that matter',
      'What good looks like',
    ],
    facts: [FACT_HBR_2011, FACT_DRIFT_2017, FACT_HUBSPOT_2018],
    caseNote:
      'Live demos and portfolio cases: how to test whether the bot answers from a knowledge base, escalates correctly and hands off a lead.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'guardrails for clinics and hotels', slug: 'ai-concierge-guardrails-clinics-hotels' },
      { anchor: 'what an AI concierge costs', slug: 'ai-concierge-cost-2026' },
      { anchor: 'hotel AI concierge', slug: 'hotel-ai-concierge-upsell' },
      { anchor: 'AI concierge ROI for SaaS', slug: 'saas-ai-concierge-roi' },
    ],
    cta: { label: 'Book a walkthrough', href: '/contact/' },
    metaTitle: 'How to Choose an AI Concierge in 12 Questions',
    metaDescription:
      '12 questions that separate a working AI concierge from a demo wrapper: knowledge, integrations, escalation, SLA, data ownership and pricing.',
    wordTarget: [1200, 1600],
  },
];

/* -------------------------------------------------------------------------- */
/* Апгрейды существующих статей                                               */
/* -------------------------------------------------------------------------- */

const UPGRADES: BlogPlanEntry[] = [
  {
    slug: 'how-much-does-website-cost-tbilisi',
    lang: 'ru',
    niche: 'cross',
    kind: 'upgrade',
    title: 'Сколько стоит сайт в Тбилиси в 2026 году',
    keyword: 'сайт тбилиси',
    secondaryKeywords: ['цена сайта', 'стоимость разработки', 'лендинг', 'веб-студия'],
    intent: 'buy',
    pain:
      'Предприниматель сравнивает лендинг за 299 GEL и студийный сайт за 3000 USD и не понимает, за что платит.',
    angle:
      'Расширить статью с 344 до 1100+ слов: сегменты рынка, что входит в цену, AI-консьерж как отдельный слой, источники и перелинковка.',
    outline: [
      'Три сегмента рынка',
      'Сколько стоит сайт в Тбилиси: на что уходит бюджет',
      'Почему сайт без ответа на заявку теряет деньги',
      'AI-консьерж как отдельный слой, а не часть сайта',
      'Как не переплатить',
      'Итог',
    ],
    facts: [FACT_HUBSPOT_2018, FACT_HBR_2011, FACT_OUR_PRICING],
    caseNote:
      'Портфолио design и демо dental-house: как сайт с консьержем отвечает на заявку в ту же минуту.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
      { anchor: 'куда утекают заявки клиники', slug: 'klinika-teryayet-zayavki' },
    ],
    cta: { label: 'Получить аудит', href: '/audit/' },
    metaTitle: 'Сколько стоит сайт в Тбилиси в 2026 году',
    metaDescription:
      'Реальные цены на сайты в Тбилиси: от 299 GEL за лендинг до 3000+ USD за студийную работу. Разбор по сегментам, что входит в цену и где переплачивают.',
    wordTarget: [1100, 1400],
  },
  {
    slug: 'missed-calls-dental-clinic-ai-receptionist',
    lang: 'en',
    niche: 'dental',
    kind: 'upgrade',
    title: 'How a Dental Clinic Recovers $10,000 in Missed Calls',
    keyword: 'missed calls dental clinic',
    secondaryKeywords: ['ai receptionist dental', 'dental practice revenue', 'missed appointments dental'],
    intent: 'solve',
    pain:
      'The practice assumes a missed caller tries again, but a share never does, and the loss is invisible in the monthly report.',
    angle:
      'Replace the unsourced "$10,000" headline with a transparent calculation, add the 31% no-show benchmark and speed-to-lead data, and link the dental cluster.',
    outline: [
      'Why missed calls in a dental clinic are a revenue problem',
      'What a missed call actually costs',
      'The no-show problem behind the phone problem',
      'How an AI receptionist works',
      'The operational fix beyond the phone',
      'See it in action',
    ],
    facts: [FACT_CUREUS_2023, FACT_HBR_2011, FACT_HUBSPOT_2018],
    caseNote:
      'Existing article: keep the structure, replace the headline claim with a labeled estimate, add sources and links to the new dental cluster.',
    demoUrl: '/demo/dental-house/',
    internalLinks: [
      { anchor: 'what an AI concierge costs', slug: 'ai-concierge-cost-2026' },
      { anchor: 'AI receptionist versus answering service', slug: 'ai-receptionist-vs-answering-service' },
      { anchor: 'guardrails for clinics', slug: 'ai-concierge-guardrails-clinics-hotels' },
    ],
    cta: { label: 'Try the dental demo', href: '/demo/dental-house/' },
    metaTitle: 'How a Dental Clinic Recovers $10,000 in Missed Calls',
    metaDescription:
      'How much missed calls and no-shows cost a dental practice, the benchmarks behind the estimate, and how an AI receptionist recovers bookings.',
    wordTarget: [1200, 1500],
  },
  {
    slug: 'direct-bookings-vs-booking-com-hotel-commission-ai',
    lang: 'en',
    niche: 'hotel',
    kind: 'upgrade',
    title: 'How Hotels Cut Booking.com Commissions with Direct Bookings',
    keyword: 'booking com commission',
    secondaryKeywords: ['direct bookings vs booking.com', 'hotel commission ai', 'hotel booking automation', 'hotel direct bookings'],
    intent: 'compare',
    pain:
      'Every OTA booking carries a commission, but the hotel cannot tell which guest questions, answered on its own site, would have become a direct booking.',
    angle:
      'Add the official commission context and a labeled 15% benchmark, fix the demo link to the hotel demo, and connect the economics to the guest conversation.',
    outline: [
      'Why the Booking.com commission gap matters',
      'Where AI actually helps in the booking journey',
      'Direct bookings vs Booking.com: a channel strategy',
      'How hotel booking automation recovers revenue',
      'How to calculate your own lost revenue',
      'See it in action',
    ],
    facts: [FACT_BOOKING_COMMISSION, FACT_DRIFT_AFTER_HOURS, FACT_HUBSPOT_2018],
    caseNote:
      'Existing article: keep the structure, correct the demo URL from dental to hotel, add the commission source and links to the hotel cluster.',
    demoUrl: '/demo/hotel/',
    internalLinks: [
      { anchor: 'hotel AI concierge', slug: 'hotel-ai-concierge-upsell' },
      { anchor: 'how to choose a vendor', slug: 'how-to-choose-ai-concierge-vendor' },
    ],
    cta: { label: 'Open the hotel demo', href: '/demo/hotel/' },
    metaTitle: 'How Hotels Cut Booking.com Commissions with Direct Bookings',
    metaDescription:
      'How hotel commissions work, what a direct booking is worth, and how an AI concierge turns guest questions into direct bookings instead of OTA fees.',
    wordTarget: [1200, 1500],
  },
  {
    slug: 'ai-concierge-saas-vs-chatbot',
    lang: 'en',
    niche: 'saas',
    kind: 'upgrade',
    title: 'Why a SaaS Chatbot Is Not an AI Concierge',
    keyword: 'ai concierge saas',
    secondaryKeywords: ['chatbot vs ai concierge', 'saas lead qualification', 'saas demo booking'],
    intent: 'compare',
    pain:
      'A basic chatbot answers FAQs but does not qualify a buyer, so sales still spends its day on unqualified demos.',
    angle:
      'Keep the comparison, add speed-to-lead evidence, show what qualification before a demo looks like, and link the SaaS cluster.',
    outline: [
      'The limits of a traditional chatbot',
      'What an AI concierge does differently for SaaS',
      'Chatbot vs AI concierge: a side-by-side view',
      'How it improves SaaS lead qualification',
      'How to calculate your own lost revenue',
      'See it in action',
    ],
    facts: [FACT_OLDROYD_2007, FACT_HBR_2011, FACT_DRIFT_2017],
    caseNote:
      'Existing article: keep the structure, add sources and a labeled worked example, correct the demo link, link to the new SaaS ROI post.',
    demoUrl: '/ai-agents/work/sales-agent-b2b/',
    internalLinks: [
      { anchor: 'AI concierge ROI for SaaS', slug: 'saas-ai-concierge-roi' },
      { anchor: 'how to choose a vendor', slug: 'how-to-choose-ai-concierge-vendor' },
    ],
    cta: { label: 'See the sales-agent case', href: '/ai-agents/work/sales-agent-b2b/' },
    metaTitle: 'Why a SaaS Chatbot Is Not an AI Concierge',
    metaDescription:
      'Why a chatbot is not enough for SaaS: speed-to-lead evidence, what an AI concierge qualifies before a demo, and how to calculate the lost revenue.',
    wordTarget: [1200, 1500],
  },
];

/* -------------------------------------------------------------------------- */
/* Кластер AEO: скан и AEO-агент                                              */
/* -------------------------------------------------------------------------- */

/**
 * Пять статей, которые продают бесплатный AEO-скан и подписку на AEO-агента.
 *
 * Тексты написаны вручную и живут в `content/blog/*.mdx` — поэтому slug'и
 * перечислены и здесь (план, перелинковка, проверки), и в BLOG_PUBLISHED_SLUGS
 * ниже. Генератор их не трогает: `kind: 'new'` остаётся ради валидации
 * заголовка, ключа и H2, но BLOG_PLAN_NEW их отфильтровывает.
 */
const AEO_NEW: BlogPlanEntry[] = [
  {
    slug: 'kak-popast-v-otvety-chatgpt',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Как попасть в ответы ChatGPT и Google AI Overviews',
    keyword: 'как попасть в ответы chatgpt',
    secondaryKeywords: ['ответы chatgpt', 'ai overviews', 'видимость сайта в chatgpt', 'aeo продвижение'],
    intent: 'learn',
    pain:
      'Владелец бизнеса видит, что ChatGPT называет конкурентов, но не его клинику или отель, и не понимает, от чего это зависит.',
    angle:
      'Показать путь до попадания в ответ: доступ для AI-ботов, понятный текст и структура, разметка сущностей, факты и контакты — с проверкой шансов за 10 секунд.',
    outline: [
      'Как попасть в ответы ChatGPT и что для этого проверить',
      'Почему ответ модели не равен ссылке в выдаче',
      'Что модели нужно прочитать и понять на странице',
      'Проверка за 10 секунд',
      'Порядок правок',
      'Что не работает и почему',
      'Что делать дальше',
      'Проверьте сайт бесплатно',
    ],
    facts: [FACT_AEO_SCAN, FACT_AEO_WEIGHTS, FACT_AEO_CRAWLERS],
    caseNote:
      'Бесплатный скан /ai-search/: 24 проверки, 7 категорий, балл 0–100 и три главные проблемы.',
    demoUrl: '/ai-search/',
    internalLinks: [
      { anchor: 'что такое AEO', slug: 'chto-takoe-aeo' },
      { anchor: 'почему ИИ не видит сайт', slug: 'pochemu-ii-ne-vidit-sajt' },
      { anchor: 'llms.txt для сайта', slug: 'llms-txt-dlya-sajta' },
      { anchor: 'как выбрать AI-чат', slug: 'kak-vybrat-ai-chat' },
    ],
    cta: { label: 'Проверить сайт', href: '/ai-search/' },
    metaTitle: 'Как попасть в ответы ChatGPT и AI Overviews',
    metaDescription:
      'Что модели читают на странице сайта, как за 10 секунд проверить свои шансы и в каком порядке исправлять ошибки. Разбор на 24 проверках AEO-сканера mono.',
    wordTarget: [1000, 1500],
  },
  {
    slug: 'chto-takoe-aeo',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Что такое AEO и почему ChatGPT не называет ваш бизнес',
    keyword: 'что такое aeo',
    secondaryKeywords: [
      'aeo продвижение',
      'answer engine optimization',
      'видимость в нейросетях',
      'aeo оптимизация',
    ],
    intent: 'learn',
    pain:
      'Владелец слышал «AEO», но не понимает, чем это отличается от SEO и за что платить подрядчику.',
    angle:
      'Определить AEO через рубрику продукта: 24 проверки, 7 категорий, балл 0–100 — и показать, что именно модель читает на сайте.',
    outline: [
      'Что такое AEO и чем оно отличается от SEO',
      'Семь категорий и 24 проверки AEO-сканера',
      'Что модель читает на вашем сайте',
      'Как выглядит балл 0–100',
      'Три главные проблемы и что они значат',
      'Чем AEO отличается от разовых аудитов и агентств',
      'Проверьте сайт бесплатно',
    ],
    facts: [FACT_AEO_WEIGHTS, FACT_AEO_SCAN, FACT_AEO_CRAWLERS],
    caseNote:
      'Бесплатный скан /ai-search/: те же 24 проверки, что превращает термин в собственный балл.',
    demoUrl: '/ai-search/',
    internalLinks: [
      { anchor: 'как попасть в ответы ChatGPT', slug: 'kak-popast-v-otvety-chatgpt' },
      { anchor: 'почему ИИ не видит сайт', slug: 'pochemu-ii-ne-vidit-sajt' },
      { anchor: 'llms.txt для сайта', slug: 'llms-txt-dlya-sajta' },
      { anchor: 'сколько стоит AEO-продвижение', slug: 'skolko-stoit-aeo-prodvizhenie' },
    ],
    cta: { label: 'Проверить сайт', href: '/ai-search/' },
    metaTitle: 'Что такое AEO и зачем бизнесу видимость в ChatGPT',
    metaDescription:
      'AEO без мифов: чем оно отличается от SEO, что входит в 24 проверки, как читается балл 0–100 и какие три проблемы чинить первыми на сайте клиники или отеля.',
    wordTarget: [1000, 1500],
  },
  {
    slug: 'llms-txt-dlya-sajta',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Зачем сайту llms.txt и что в нём писать',
    keyword: 'зачем сайту llms txt',
    secondaryKeywords: ['llms.txt для сайта', 'llms.txt пример', 'карта сайта для нейросетей', 'llms txt'],
    intent: 'solve',
    pain:
      'Модель не знает, какие услуги есть у бизнеса и чем он отличается, и не находит файл, где это описано.',
    angle:
      'Показать llms.txt как карту услуг: структура файла, пример для клиники и отеля, отличие от sitemap и robots.txt и проверка, что AI файл прочитал.',
    outline: [
      'Зачем сайту llms.txt',
      'Чем llms.txt отличается от sitemap и robots.txt',
      'Структура файла',
      'Пример llms.txt для клиники и отеля',
      'Где размещать файл',
      'Как проверить, что нейросеть прочитала llms.txt',
      'Файл не заменяет правки на страницах',
      'Проверьте сайт бесплатно',
    ],
    facts: [FACT_AEO_LLMS, FACT_AEO_WEIGHTS, FACT_AEO_SCAN],
    caseNote:
      'Скан /ai-search/ показывает отдельный балл по llms_txt: 8 из 100 и нулевую проверку без файла.',
    demoUrl: '/ai-search/',
    internalLinks: [
      { anchor: 'что такое AEO', slug: 'chto-takoe-aeo' },
      { anchor: 'как попасть в ответы ChatGPT', slug: 'kak-popast-v-otvety-chatgpt' },
      { anchor: 'почему ИИ не видит сайт', slug: 'pochemu-ii-ne-vidit-sajt' },
      { anchor: 'сколько стоит сайт в Тбилиси', slug: 'how-much-does-website-cost-tbilisi' },
    ],
    cta: { label: 'Проверить сайт', href: '/ai-search/' },
    metaTitle: 'Зачем сайту llms.txt и как его составить',
    metaDescription:
      'llms.txt как карта услуг для нейросетей: структура файла, пример для клиники и отеля, отличие от sitemap и robots.txt, проверка, что AI его прочитал.',
    wordTarget: [1000, 1500],
  },
  {
    slug: 'pochemu-ii-ne-vidit-sajt',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Почему ИИ не видит ваш сайт и что исправлять первым',
    keyword: 'почему ии не видит сайт',
    secondaryKeywords: ['chatgpt не видит сайт', 'ai краулеры', 'закрыт для ai', 'aeo аудит'],
    intent: 'solve',
    pain:
      'Клиент спрашивает в ChatGPT, а модели не знают о бизнесе; владелец не понимает, дело в контенте или в доступе.',
    angle:
      'Три причины по частоте — закрытый доступ, контент только после JS, невнятная структура — с проверкой и порядком правок.',
    outline: [
      'Почему ИИ не видит ваш сайт: три причины',
      'Причина первая: доступ для AI-ботов закрыт',
      'Причина вторая: контент виден только после JavaScript',
      'Причина третья: страница не объясняет, что вы продаёте',
      'Как найти свою причину за один скан',
      'Три правки, которые дают больше всего',
      'Что делать, если правок много',
      'Поручить правки AEO-агенту',
    ],
    facts: [FACT_AEO_CRAWLERS, FACT_AEO_SCAN, FACT_AEO_PRICING],
    caseNote:
      'Скан /ai-search/ отдельно показывает доступ для 6 AI-краулеров и контент, видимый только после JS.',
    demoUrl: '/agents/aeo-auditor/',
    internalLinks: [
      { anchor: 'как попасть в ответы ChatGPT', slug: 'kak-popast-v-otvety-chatgpt' },
      { anchor: 'llms.txt для сайта', slug: 'llms-txt-dlya-sajta' },
      { anchor: 'сколько стоит AEO-продвижение', slug: 'skolko-stoit-aeo-prodvizhenie' },
      { anchor: 'куда утекают заявки клиники', slug: 'klinika-teryayet-zayavki' },
    ],
    cta: { label: 'Купить AEO-агента', href: '/agents/aeo-auditor/' },
    metaTitle: 'Почему ИИ не видит ваш сайт и что исправлять',
    metaDescription:
      'Три причины, по которым модели не читают сайт: закрытые AI-боты, JS-only контент и невнятная структура. Как найти свою причину и что править первым.',
    wordTarget: [1000, 1500],
  },
  {
    slug: 'skolko-stoit-aeo-prodvizhenie',
    lang: 'ru',
    niche: 'cross',
    kind: 'new',
    title: 'Сколько стоит AEO-продвижение и что входит в цену',
    keyword: 'сколько стоит aeo продвижение',
    secondaryKeywords: ['aeo цена', 'aeo агентство', 'стоимость aeo', 'aeo агент'],
    intent: 'buy',
    pain:
      'Владелец сравнивает счета агентств и подписки и не видит, за что именно платит и что останется через год.',
    angle:
      'Разложить цену по моделям — разовый аудит, агентство, подписка — показать $29 за Agent OS и $49 за AEO-агента и расчёт на 12 месяцев.',
    outline: [
      'Сколько стоит AEO-продвижение и из чего складывается цена',
      'Разовый аудит против подписки',
      'Что входит в Agent OS за $29 в месяц',
      'Что входит в AEO-агента за $49 в месяц',
      'Сравнение: агентство, консультант, подписка',
      'Расчёт на 12 месяцев',
      'Как проверить решение до оплаты',
      'Купить AEO-агента',
    ],
    facts: [FACT_AEO_PRICING, FACT_AEO_SCAN, FACT_AEO_WEIGHTS],
    caseNote:
      'Две подписки вместо счёта агентства: Agent OS $29/мес и AEO-агент $49/мес; бесплатный скан до оплаты.',
    demoUrl: '/agents/aeo-auditor/',
    internalLinks: [
      { anchor: 'что такое AEO', slug: 'chto-takoe-aeo' },
      { anchor: 'как попасть в ответы ChatGPT', slug: 'kak-popast-v-otvety-chatgpt' },
      { anchor: 'почему ИИ не видит сайт', slug: 'pochemu-ii-ne-vidit-sajt' },
      { anchor: 'сколько стоит AI-консьерж', slug: 'ai-concierge-price-georgia' },
    ],
    cta: { label: 'Купить AEO-агента', href: '/agents/aeo-auditor/' },
    metaTitle: 'Сколько стоит AEO-продвижение в 2026',
    metaDescription:
      'Цена AEO без диапазона «от 1000»: разовый аудит против подписки, что входит в Agent OS за $29 и в AEO-агента за $49, расчёт на год и проверка до оплаты.',
    wordTarget: [1000, 1500],
  },
];

/** Slug'и AEO-кластера: статьи написаны вручную и живут в `content/blog`. */
export const BLOG_AEO_SLUGS: string[] = AEO_NEW.map((entry) => entry.slug);

/* -------------------------------------------------------------------------- */

/**
 * Полный план: 10 новых статей (6 RU + 4 EN), 5 статей AEO-кластера и
 * 4 апгрейда существующих.
 *
 * Три EN-темы (общая цена, AI receptionist vs answering service, guardrails)
 * уже опубликованы параллельной сессией и в план не входят — они перечислены
 * в BLOG_PUBLISHED_SLUGS как цели перелинковки. Поэтому EN-новых меньше, чем
 * RU: цель по общему числу статей достигнута за счёт уже вышедших материалов.
 *
 * Порядок внутри массива — рекомендуемый порядок генерации: сначала RU,
 * затем EN, апгрейды, кластер AEO последним (он уже написан вручную).
 */
export const BLOG_PLAN: BlogPlanEntry[] = [...RU_NEW, ...EN_NEW, ...UPGRADES, ...AEO_NEW];

/** Опубликованные статьи, на которые ссылаются новые материалы. */
export const BLOG_PUBLISHED_SLUGS: string[] = [
  'how-much-does-website-cost-tbilisi',
  'missed-calls-dental-clinic-ai-receptionist',
  'ai-concierge-saas-vs-chatbot',
  'direct-bookings-vs-booking-com-hotel-commission-ai',
  'ai-concierge-cost-2026',
  'ai-receptionist-vs-answering-service',
  'ai-concierge-guardrails-clinics-hotels',
  // Кластер AEO: написан вручную, опубликован из content/blog/*.mdx.
  ...BLOG_AEO_SLUGS,
];

/**
 * Новые статьи, которые нужно сгенерировать в этой итерации.
 *
 * Кластер AEO исключён: статьи уже написаны и лежат в content/blog, генератор
 * не должен создавать им дубли в Supabase.
 */
export const BLOG_PLAN_NEW: BlogPlanEntry[] = BLOG_PLAN.filter(
  (entry) => entry.kind === 'new' && !BLOG_PUBLISHED_SLUGS.includes(entry.slug),
);

/** Существующие статьи, которые нужно усилить. */
export const BLOG_PLAN_UPGRADES: BlogPlanEntry[] = BLOG_PLAN.filter((entry) => entry.kind === 'upgrade');

/** Подпись ниши для админки и отчётов. */
export const BLOG_PLAN_NICHE_LABEL: Record<BlogPlanNiche, string> = {
  dental: 'Клиника',
  hotel: 'Отель',
  saas: 'SaaS',
  cross: 'Сравнение / выбор',
};
