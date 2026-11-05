/**
 * Тексты AEO-аудита, подписи рубрики и proof-данные.
 *
 * Разделение ответственности:
 *   • `lib/aeo-audit/rubric.ts` считает баллы и отдаёт машинные ID/evidence;
 *   • этот файл переводит ID в человеческие названия и объясняет фикс;
 *   • proof-статистика живёт здесь же, но включается только после реального
 *     калибровочного прогона — до этого hero показывает честную заглушку.
 *
 * Файл изоморфный: его импортирует клиентский виджет. Никаких `node:`-импортов.
 */

import type { AuditBand, AuditCategoryId, AuditCheckId } from '@/lib/aeo-audit/types';
import type { AeoServicePlanId } from '@/lib/payments/service-plans';

export type AuditLang = 'ru' | 'en';

export interface LocalizedText {
  ru: string;
  en: string;
}

export const AUDIT_CATEGORY_META: Record<AuditCategoryId, { label: LocalizedText }> = {
  discovery: { label: { ru: 'Доступ и обнаружение', en: 'Access & discovery' } },
  llms: { label: { ru: 'llms.txt', en: 'llms.txt' } },
  schema: { label: { ru: 'Разметка JSON-LD', en: 'JSON-LD' } },
  structure: { label: { ru: 'Структура ответа', en: 'Answer structure' } },
  meta: { label: { ru: 'Мета и canonical', en: 'Meta & canonical' } },
  trust: { label: { ru: 'Доверие', en: 'Trust signals' } },
  technical: { label: { ru: 'Техника', en: 'Technical' } },
};

export const AUDIT_CATEGORY_ORDER: readonly AuditCategoryId[] = [
  'discovery',
  'llms',
  'schema',
  'structure',
  'meta',
  'trust',
  'technical',
];

export const AUDIT_CHECK_META: Record<
  AuditCheckId,
  { label: LocalizedText; fix: LocalizedText }
> = {
  robots_txt: {
    label: { ru: 'robots.txt', en: 'robots.txt' },
    fix: {
      ru: 'Опубликуйте robots.txt в корне — без него AI-краулеры не знают правил.',
      en: 'Publish robots.txt at the root — without it AI crawlers have no rules.',
    },
  },
  robots_ai_access: {
    label: { ru: 'Доступ AI-краулеров', en: 'AI crawler access' },
    fix: {
      ru: 'Разрешите GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended и CCBot в robots.txt.',
      en: 'Allow GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended and CCBot in robots.txt.',
    },
  },
  sitemap_access: {
    label: { ru: 'sitemap.xml', en: 'sitemap.xml' },
    fix: {
      ru: 'Сгенерируйте sitemap.xml со всеми индексируемыми URL.',
      en: 'Generate sitemap.xml with every indexable URL.',
    },
  },
  sitemap_declared: {
    label: { ru: 'Sitemap в robots', en: 'Sitemap in robots' },
    fix: {
      ru: 'Добавьте строку Sitemap: с абсолютным адресом в robots.txt.',
      en: 'Add a Sitemap: line with the absolute URL to robots.txt.',
    },
  },
  llms_txt: {
    label: { ru: 'llms.txt', en: 'llms.txt' },
    fix: {
      ru: 'Опубликуйте llms.txt: карту сайта для языковых моделей.',
      en: 'Publish llms.txt: a site map for language models.',
    },
  },
  jsonld_valid: {
    label: { ru: 'Валидность JSON-LD', en: 'JSON-LD validity' },
    fix: {
      ru: 'Почините битые блоки JSON-LD: модель не прочтёт сломанную разметку.',
      en: 'Fix invalid JSON-LD blocks: models cannot read broken markup.',
    },
  },
  jsonld_organization: {
    label: { ru: 'Organization', en: 'Organization' },
    fix: {
      ru: 'Добавьте Organization или LocalBusiness с названием, адресом и sameAs.',
      en: 'Add Organization or LocalBusiness with name, address and sameAs.',
    },
  },
  jsonld_offer: {
    label: { ru: 'Service / Offer', en: 'Service / Offer' },
    fix: {
      ru: 'Опишите услугу и цену как Service/Offer — так AI понимает, что вы продаёте.',
      en: 'Describe the service and price as Service/Offer so AI understands your offer.',
    },
  },
  jsonld_faq: {
    label: { ru: 'FAQPage', en: 'FAQPage' },
    fix: {
      ru: 'Разметьте частые вопросы через FAQPage.',
      en: 'Mark up common questions with FAQPage.',
    },
  },
  jsonld_sameas: {
    label: { ru: 'sameAs', en: 'sameAs' },
    fix: {
      ru: 'Свяжите профили компании через sameAs: соцсети, карты, каталоги.',
      en: 'Link company profiles with sameAs: social, maps, directories.',
    },
  },
  heading_structure: {
    label: { ru: 'H1 и иерархия', en: 'H1 and hierarchy' },
    fix: {
      ru: 'Оставьте один H1 и не пропускайте уровни H2/H3.',
      en: 'Keep a single H1 and do not skip H2/H3 levels.',
    },
  },
  question_headings: {
    label: { ru: 'Вопросные заголовки', en: 'Question headings' },
    fix: {
      ru: 'Сформулируйте 3+ H2/H3 как вопросы клиентов.',
      en: 'Write 3+ H2/H3 headings as customer questions.',
    },
  },
  answer_first: {
    label: { ru: 'Ответ в первых 60 словах', en: 'Answer in the first 60 words' },
    fix: {
      ru: 'Начните первый абзац с прямого ответа на главный вопрос.',
      en: 'Start the first paragraph with a direct answer to the main question.',
    },
  },
  content_length: {
    label: { ru: 'Объём текста', en: 'Text depth' },
    fix: {
      ru: 'Доведите основной текст до 300+ слов: короткую страницу нечего цитировать.',
      en: 'Bring the main copy to 300+ words: a short page gives nothing to cite.',
    },
  },
  alt_text: {
    label: { ru: 'Alt у изображений', en: 'Image alt text' },
    fix: {
      ru: 'Подпишите изображения alt-текстом.',
      en: 'Add alt text to images.',
    },
  },
  title: {
    label: { ru: 'Title', en: 'Title' },
    fix: {
      ru: 'Сделайте title 20–65 символов с названием компании.',
      en: 'Make the title 20–65 characters and include the company name.',
    },
  },
  description: {
    label: { ru: 'Description', en: 'Description' },
    fix: {
      ru: 'Сделайте description 60–160 символов с конкретным обещанием.',
      en: 'Make the description 60–160 characters with a concrete promise.',
    },
  },
  canonical: {
    label: { ru: 'Canonical', en: 'Canonical' },
    fix: {
      ru: 'Добавьте абсолютный canonical на каждую страницу.',
      en: 'Add an absolute canonical to every page.',
    },
  },
  lang: {
    label: { ru: 'Язык страницы', en: 'Page language' },
    fix: {
      ru: 'Укажите lang у html: модель должна понимать язык.',
      en: 'Set lang on html so the model knows the language.',
    },
  },
  contact: {
    label: { ru: 'Контакты', en: 'Contact details' },
    fix: {
      ru: 'Добавьте телефон или почту и ссылку на страницу контактов.',
      en: 'Add a phone or email and a link to the contact page.',
    },
  },
  social_profiles: {
    label: { ru: 'Соцпрофили', en: 'Social profiles' },
    fix: {
      ru: 'Ссылайтесь на соцпрофили компании — это сигнал сущности.',
      en: 'Link the company social profiles — an entity signal.',
    },
  },
  reviews: {
    label: { ru: 'Отзывы', en: 'Reviews' },
    fix: {
      ru: 'Добавьте отзывы или разметку Review/AggregateRating.',
      en: 'Add reviews or Review/AggregateRating markup.',
    },
  },
  transport: {
    label: { ru: 'Доступ по HTTPS', en: 'HTTPS access' },
    fix: {
      ru: 'Отдайте страницу по HTTPS со статусом 200.',
      en: 'Serve the page over HTTPS with a 200 status.',
    },
  },
  not_js_rendered: {
    label: { ru: 'HTML без JS', en: 'HTML without JS' },
    fix: {
      ru: 'Отдавайте контент в серверном HTML: AI-краулеры не исполняют JS.',
      en: 'Render content in server HTML: AI crawlers do not execute JS.',
    },
  },
};

export const AUDIT_BAND_META: Record<
  AuditBand,
  { label: LocalizedText; verdict: LocalizedText }
> = {
  critical: {
    label: { ru: 'Слепая зона', en: 'Blind spot' },
    verdict: {
      ru: 'AI видит сайт хуже конкурентов — исправьте доступ и разметку.',
      en: 'AI sees the site worse than competitors — fix access and markup.',
    },
  },
  watch: {
    label: { ru: 'Есть база', en: 'Some basics' },
    verdict: {
      ru: 'Краулеры читают сайт, но цитировать пока почти нечего.',
      en: 'Crawlers can read the site, but there is little to cite.',
    },
  },
  stable: {
    label: { ru: 'Читаемо', en: 'Readable' },
    verdict: {
      ru: 'Основа есть; не хватает сигналов доверия и структуры ответа.',
      en: 'The base is there; trust signals and answer structure are missing.',
    },
  },
  strong: {
    label: { ru: 'Готово к цитированию', en: 'Citation-ready' },
    verdict: {
      ru: 'Технически сайт готов; дальше — контент, публикации и мониторинг.',
      en: 'Technically ready; next come content, publications and monitoring.',
    },
  },
};

/**
 * Жёсткий оффер под результатом аудита.
 *
 * Показывается в той же модалке, где человек увидел оценку: пока он ещё под
 * впечатлением от найденных проблем, ему не нужно искать тарифы на странице.
 * Цены и условия совпадают с тарифами лендинга (`data/lead-gen.ts`): Starter
 * $199 и Pro $499 — это один и тот же продукт, второй оффер ведёт на тот же
 * тарифный блок.
 *
 * Заголовок и срок 48 часов — дословно из брифа заказчика. Условие оплаты —
 * «по счёту до внедрения»: то же самое говорят шаги лендинга (`data/lead-gen.ts`,
 * блок «Как это работает», и сноска тарифов). Меняете оплату — меняйте в двух
 * местах сразу, два разных обещания на одной странице недопустимы.
 */
export interface AuditOfferCopy {
  title: string;
  primaryLabel: string;
  /** SKU, который открывается в чекауте по первой кнопке. */
  primaryPlanId: AeoServicePlanId;
  secondaryLabel: string;
  /** SKU, который открывается в чекауте по второй кнопке. */
  secondaryPlanId: AeoServicePlanId;
  note: string;
}

export interface AuditUiCopy {
  title: string;
  badge: string;
  urlLabel: string;
  placeholder: string;
  /** Подсказка под полем: домен достаточно, схему и путь можно не писать. */
  urlHint: string;
  submit: string;
  scanningTitle: string;
  scanningSteps: readonly string[];
  /** Заголовок модалки результата и его описание (Dialog.Title/Description). */
  modalTitle: string;
  modalDescription: string;
  /** aria-label у крестика закрытия. */
  closeAria: string;
  /** Строка под сканером: сколько это длится. */
  loadingNote: string;
  resultTitle: string;
  scoreSuffix: string;
  categoriesTitle: string;
  issuesTitle: string;
  fixLabel: string;
  reset: string;
  retry: string;
  telegram: string;
  disclaimer: string;
  idleNote: string;
  errorTitle: string;
  errorHint: string;
  unreadableTitle: string;
  unreadableHint: string;
  capNote: string;
  cachedNote: string;
  offer: AuditOfferCopy;
}

export const AUDIT_UI: Record<AuditLang, AuditUiCopy> = {
  ru: {
    title: 'Бесплатный AEO-аудит',
    badge: '0–100',
    urlLabel: 'Адрес сайта',
    placeholder: 'example.com',
    urlHint: 'Не знаете свой URL? Введите домен вашего сайта',
    submit: 'Проверить сайт',
    scanningTitle: 'Проверяю сайт',
    scanningSteps: [
      'Читаю robots.txt',
      'Читаю страницу',
      'Проверяю JSON-LD',
      'Проверяю llms.txt',
      'Считаю оценку',
    ],
    modalTitle: 'Результат аудита',
    modalDescription: 'Техническая готовность сайта к цитированию в AI-поиске.',
    closeAria: 'Закрыть',
    loadingNote: 'Обычно это занимает 2–3 секунды.',
    resultTitle: 'Готово',
    scoreSuffix: 'из 100',
    categoriesTitle: 'Категории',
    issuesTitle: 'Главные проблемы',
    fixLabel: 'Как исправить',
    reset: 'Другой сайт',
    retry: 'Повторить',
    telegram: 'Telegram',
    disclaimer: 'Оценка технической готовности. Не гарантирует цитирование.',
    idleNote: 'Без регистрации · ~10 секунд',
    errorTitle: 'Не получилось',
    errorHint: 'Проверьте адрес или попробуйте позже.',
    unreadableTitle: 'Не смогли прочитать сайт',
    unreadableHint: 'Страница на JS, закрыта или не отвечает. Проверьте вручную или напишите нам.',
    capNote: 'Потолок {cap}: доступ AI-краулерам или индексация закрыты.',
    cachedNote: 'Из кэша, проверено недавно.',
    offer: {
      title: 'Ваш сайт теряет клиентов. Исправим за 48 часов.',
      primaryLabel: 'Исправить за $199',
      primaryPlanId: 'aeo_starter',
      secondaryLabel: 'Нужен полный контроль? Pro за $499',
      secondaryPlanId: 'aeo_pro',
      note: 'Оплата в USDT (TRC20). Окупится с первого клиента.',
    },
  },
  en: {
    title: 'Free AEO audit',
    badge: '0–100',
    urlLabel: 'Site address',
    placeholder: 'example.com',
    urlHint: "Don't know your URL? Enter your site domain",
    submit: 'Check site',
    scanningTitle: 'Checking the site',
    scanningSteps: [
      'Reading robots.txt',
      'Reading the page',
      'Checking JSON-LD',
      'Checking llms.txt',
      'Calculating the score',
    ],
    modalTitle: 'Audit result',
    modalDescription: 'How ready the site is to be cited in AI search.',
    closeAria: 'Close',
    loadingNote: 'Usually takes 2–3 seconds.',
    resultTitle: 'Done',
    scoreSuffix: 'out of 100',
    categoriesTitle: 'Categories',
    issuesTitle: 'Top issues',
    fixLabel: 'How to fix',
    reset: 'Another site',
    retry: 'Retry',
    telegram: 'Telegram',
    disclaimer: 'A technical readiness score. Citations are not guaranteed.',
    idleNote: 'No sign-up · ~10 seconds',
    errorTitle: 'Something went wrong',
    errorHint: 'Check the address or try again later.',
    unreadableTitle: 'Could not read the site',
    unreadableHint: 'The page is JS-rendered, closed or not responding. Check it manually or contact us.',
    capNote: 'Capped at {cap}: AI crawlers or indexing are blocked.',
    cachedNote: 'From cache, checked recently.',
    offer: {
      title: 'Your site is losing customers. We fix it in 48 hours.',
      primaryLabel: 'Fix it for $199',
      primaryPlanId: 'aeo_starter',
      secondaryLabel: 'Need full control? Pro for $499',
      secondaryPlanId: 'aeo_pro',
      note: 'Pay in USDT (TRC20). Pays off with the first client.',
    },
  },
};

/* -------------------------------------------------------------------------- */
/* Proof                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Статистика proof-блока. Пока `enabled: false`, числа не публикуются:
 * hero показывает честную функциональную строку, а не выдуманный средний балл.
 * После калибровочного прогона сюда достаточно записать реальные значения и
 * включить флаг — код уже умеет собрать строку.
 */
export interface AuditProof {
  enabled: boolean;
  rubric: string;
  calibration: {
    /** Сколько сайтов реально прочитано и попало в средний балл. */
    sites: number;
    /** Сколько сайтов было в выборке, включая нечитаемые. */
    sampleSize: number;
    averageScore: number | null;
    medianScore: number | null;
    /** ISO-дата замера; для человека форматируется в UI. */
    measuredAt: string | null;
  };
  clientZero: {
    domain: string;
    before: number | null;
    after: number | null;
    measuredAt: string | null;
    reportHref: string | null;
  };
}

export const AEO_AUDIT_PROOF: AuditProof = {
  enabled: true,
  rubric: 'aeo-readiness-v1',
  calibration: {
    sites: 15,
    sampleSize: 20,
    averageScore: 66,
    medianScore: 64,
    measuredAt: '2026-11-05T15:17:22.240Z',
  },
  clientZero: {
    domain: 'getmono.site',
    before: null,
    after: 95,
    measuredAt: '2026-11-05T15:17:22.240Z',
    reportHref: null,
  },
};

const PROOF_FALLBACK: Record<AuditLang, string> = {
  ru: '0–100 по 24 проверкам. Без выдуманных цифр.',
  en: '0–100 across 24 checks. No invented numbers.',
};

/**
 * Строка доверия для hero. Возвращает реальную статистику, только если она
 * включена и содержит замеры; иначе — функциональную заглушку без цифр.
 */
export function auditProofLine(lang: AuditLang): string {
  const proof = AEO_AUDIT_PROOF;
  const { sites, sampleSize, averageScore, measuredAt } = proof.calibration;
  if (!proof.enabled || sites <= 0 || averageScore === null) return PROOF_FALLBACK[lang];

  const total = sampleSize || sites;
  const date = measuredAt ? measuredAt.slice(0, 10) : '';
  return lang === 'ru'
    ? `Проверено ${total} сайтов${date ? ` на ${date}` : ''}; прочитано ${sites}. Средний балл ${averageScore}/100. Методика открыта.`
    : `${total} sites checked${date ? ` on ${date}` : ''}; ${sites} readable. Average score ${averageScore}/100. Open methodology.`;
}
