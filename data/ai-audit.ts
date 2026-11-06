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
  discovery: { label: { ru: 'Могут ли нейросети читать сайт', en: 'Can AI read your site' } },
  llms: { label: { ru: 'Знает ли AI ваши страницы', en: 'Does AI know your pages' } },
  schema: { label: { ru: 'Понимает ли AI услуги и цены', en: 'Does AI understand your offer' } },
  structure: { label: { ru: 'Понятность ответа', en: 'Answer clarity' } },
  meta: { label: { ru: 'Видимость в поиске', en: 'Search visibility' } },
  trust: { label: { ru: 'Доверие к бизнесу', en: 'Trust in your business' } },
  technical: { label: { ru: 'Работа сайта', en: 'Site health' } },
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

/**
 * Что видит клиент в карточке проблемы.
 *
 * `label` — машинное/техническое имя проверки: живёт в отчётах, логах и
 * внутренних инструментах, в интерфейсе клиента не рендерится. `pain` — боль
 * на языке денег и лидов, `fix` — что сделать. Правило: в `pain`/`fix` нет
 * слов `llms.txt`, `JSON-LD`, `robots.txt`, `canonical` и прочего сленга.
 */
export const AUDIT_CHECK_META: Record<
  AuditCheckId,
  { label: LocalizedText; pain: LocalizedText; fix: LocalizedText }
> = {
  robots_txt: {
    label: { ru: 'robots.txt', en: 'robots.txt' },
    pain: {
      ru: 'AI не понимает правила вашего сайта и обходит его стороной.',
      en: 'AI does not understand your site rules and skips it.',
    },
    fix: {
      ru: 'Откройте сайт для нейросетей — без этого AI не будет его читать.',
      en: 'Open the site to AI — otherwise it will not read you.',
    },
  },
  robots_ai_access: {
    label: { ru: 'Доступ AI-краулеров', en: 'AI crawler access' },
    pain: {
      ru: 'Нейросети заблокированы: ChatGPT не может прочитать ваш сайт.',
      en: 'AI is blocked: ChatGPT cannot read your site.',
    },
    fix: {
      ru: 'Разрешите AI-ботам доступ: это решает, увидит ли вас ChatGPT.',
      en: 'Let AI bots in: this decides whether ChatGPT sees you.',
    },
  },
  sitemap_access: {
    label: { ru: 'sitemap.xml', en: 'sitemap.xml' },
    pain: {
      ru: 'AI не видит карту сайта и не находит все ваши услуги.',
      en: 'AI cannot see your site map and misses your services.',
    },
    fix: {
      ru: 'Опубликуйте карту сайта, чтобы нейросети нашли все ваши страницы.',
      en: 'Publish a site map so AI can find all your pages.',
    },
  },
  sitemap_declared: {
    label: { ru: 'Sitemap в robots', en: 'Sitemap in robots' },
    pain: {
      ru: 'Нейросети не знают, где искать карту вашего сайта.',
      en: 'AI does not know where to find your site map.',
    },
    fix: {
      ru: 'Укажите карту сайта в правилах для ботов.',
      en: 'Point bots to your site map in the rules.',
    },
  },
  llms_txt: {
    label: { ru: 'llms.txt', en: 'llms.txt' },
    pain: {
      ru: 'ChatGPT не знает карту вашего сайта. Он не может найти ваши услуги.',
      en: 'ChatGPT does not know your site map. It cannot find your services.',
    },
    fix: {
      ru: 'Опубликуйте карту сайта для нейросетей — по ней AI находит ваши услуги.',
      en: 'Publish a site map for AI — that is how it finds your services.',
    },
  },
  jsonld_valid: {
    label: { ru: 'Валидность JSON-LD', en: 'JSON-LD validity' },
    pain: {
      ru: 'Описание компании сломано, и нейросети понимают ваши услуги неправильно.',
      en: 'Your company description is broken, so AI misreads your services.',
    },
    fix: {
      ru: 'Почините описание компании — иначе AI прочитает его неправильно.',
      en: 'Fix the company description, or AI will read it wrong.',
    },
  },
  jsonld_organization: {
    label: { ru: 'Organization', en: 'Organization' },
    pain: {
      ru: 'Нейросети не знают, где вы находитесь и как с вами связаться.',
      en: 'AI does not know where you are or how to contact you.',
    },
    fix: {
      ru: 'Расскажите AI о компании: название, адрес и контакты в понятном виде.',
      en: 'Tell AI about your company: name, address and contacts in a clear format.',
    },
  },
  jsonld_offer: {
    label: { ru: 'Service / Offer', en: 'Service / Offer' },
    pain: {
      ru: 'AI не понимает, что вы продаёте и сколько это стоит.',
      en: 'AI does not understand what you sell or what it costs.',
    },
    fix: {
      ru: 'Опишите услуги и цены так, чтобы нейросеть могла их процитировать.',
      en: 'Describe your services and prices so AI can cite them.',
    },
  },
  jsonld_faq: {
    label: { ru: 'FAQPage', en: 'FAQPage' },
    pain: {
      ru: 'AI не находит ответы на частые вопросы клиентов.',
      en: 'AI cannot find answers to your customers’ common questions.',
    },
    fix: {
      ru: 'Оформите частые вопросы как готовые ответы для нейросетей.',
      en: 'Turn common questions into ready answers for AI.',
    },
  },
  jsonld_sameas: {
    label: { ru: 'sameAs', en: 'sameAs' },
    pain: {
      ru: 'AI не связывает ваш сайт с профилями компании и не доверяет бренду.',
      en: 'AI does not link your site to your profiles and does not trust the brand.',
    },
    fix: {
      ru: 'Свяжите сайт с соцсетями и картами, чтобы AI узнавал ваш бренд.',
      en: 'Link the site to your socials and maps so AI recognises your brand.',
    },
  },
  heading_structure: {
    label: { ru: 'H1 и иерархия', en: 'H1 and hierarchy' },
    pain: {
      ru: 'Структура страницы мешает AI понять главное.',
      en: 'Page structure stops AI from seeing the main point.',
    },
    fix: {
      ru: 'Наведите порядок в заголовках: один главный, дальше — по смыслу.',
      en: 'Fix the headings: one main one, the rest in logical order.',
    },
  },
  question_headings: {
    label: { ru: 'Вопросные заголовки', en: 'Question headings' },
    pain: {
      ru: 'Нейросеть не видит вопросов, на которые вы отвечаете.',
      en: 'AI does not see the questions you answer.',
    },
    fix: {
      ru: 'Сформулируйте заголовки как вопросы клиентов — так AI выбирает цитаты.',
      en: 'Write headings as customer questions — that is how AI picks citations.',
    },
  },
  answer_first: {
    label: { ru: 'Ответ в первых 60 словах', en: 'Answer in the first 60 words' },
    pain: {
      ru: 'AI не находит прямой ответ и берёт его у конкурента.',
      en: 'AI cannot find a direct answer and takes it from a competitor.',
    },
    fix: {
      ru: 'Начните страницу с прямого ответа на главный вопрос клиента.',
      en: 'Start the page with a direct answer to the customer’s main question.',
    },
  },
  content_length: {
    label: { ru: 'Объём текста', en: 'Text depth' },
    pain: {
      ru: 'Текста слишком мало, чтобы AI мог вас процитировать.',
      en: 'There is too little text for AI to cite you.',
    },
    fix: {
      ru: 'Добавьте фактов и деталей: короткую страницу нечего цитировать.',
      en: 'Add facts and detail: a short page gives nothing to cite.',
    },
  },
  alt_text: {
    label: { ru: 'Alt у изображений', en: 'Image alt text' },
    pain: {
      ru: 'AI не понимает, что на ваших изображениях.',
      en: 'AI does not understand what is in your images.',
    },
    fix: {
      ru: 'Подпишите изображения словами — AI читает и их.',
      en: 'Describe your images in words — AI reads them too.',
    },
  },
  title: {
    label: { ru: 'Title', en: 'Title' },
    pain: {
      ru: 'Ваш сайт теряется в выдаче и AI-ответах из-за слабого заголовка.',
      en: 'Your site gets lost in search and AI answers because of a weak headline.',
    },
    fix: {
      ru: 'Сделайте заголовок понятным: что вы делаете и для кого.',
      en: 'Make the headline clear: what you do and for whom.',
    },
  },
  description: {
    label: { ru: 'Description', en: 'Description' },
    pain: {
      ru: 'AI и поиск не понимают, чем вы полезны, с первого взгляда.',
      en: 'AI and search do not see your value at a glance.',
    },
    fix: {
      ru: 'Опишите предложение одной понятной фразой с конкретной выгодой.',
      en: 'Describe your offer in one clear sentence with a concrete benefit.',
    },
  },
  canonical: {
    label: { ru: 'Canonical', en: 'Canonical' },
    pain: {
      ru: 'Поиск и AI не понимают, какая страница главная, и теряют ваши позиции.',
      en: 'Search and AI cannot tell which page is primary and lose your rankings.',
    },
    fix: {
      ru: 'Укажите главный адрес страницы, чтобы AI не путал версии.',
      en: 'Name the primary page address so AI does not mix up versions.',
    },
  },
  lang: {
    label: { ru: 'Язык страницы', en: 'Page language' },
    pain: {
      ru: 'AI не понимает, на каком языке ваш сайт, и пропускает его.',
      en: 'AI cannot tell your site language and skips it.',
    },
    fix: {
      ru: 'Укажите язык страницы — нейросеть должна понимать, о чём читает.',
      en: 'Set the page language so AI understands what it reads.',
    },
  },
  contact: {
    label: { ru: 'Контакты', en: 'Contact details' },
    pain: {
      ru: 'Клиент не может связаться с вами из AI-ответа.',
      en: 'A customer cannot contact you from an AI answer.',
    },
    fix: {
      ru: 'Добавьте телефон и почту, чтобы AI мог показать контакты.',
      en: 'Add a phone and email so AI can show your contacts.',
    },
  },
  social_profiles: {
    label: { ru: 'Соцпрофили', en: 'Social profiles' },
    pain: {
      ru: 'AI не видит подтверждений, что ваш бизнес реальный.',
      en: 'AI sees no proof that your business is real.',
    },
    fix: {
      ru: 'Добавьте ссылки на соцпрофили компании — это сигнал доверия.',
      en: 'Add company social links — a trust signal.',
    },
  },
  reviews: {
    label: { ru: 'Отзывы', en: 'Reviews' },
    pain: {
      ru: 'AI не видит отзывов и советует конкурентов с отзывами.',
      en: 'AI sees no reviews and recommends competitors that have them.',
    },
    fix: {
      ru: 'Покажите отзывы клиентов — нейросети цитируют социальные доказательства.',
      en: 'Show customer reviews — AI cites social proof.',
    },
  },
  transport: {
    label: { ru: 'Доступ по HTTPS', en: 'HTTPS access' },
    pain: {
      ru: 'AI не может открыть ваш сайт по защищённому адресу.',
      en: 'AI cannot open your site over a secure address.',
    },
    fix: {
      ru: 'Переведите сайт на HTTPS: без этого нейросети его не читают.',
      en: 'Move the site to HTTPS: without it AI will not read you.',
    },
  },
  not_js_rendered: {
    label: { ru: 'HTML без JS', en: 'HTML without JS' },
    pain: {
      ru: 'AI видит пустую страницу и не находит ваш контент.',
      en: 'AI sees an empty page and cannot find your content.',
    },
    fix: {
      ru: 'Отдавайте текст сразу, без ожидания скриптов — иначе AI его не прочитает.',
      en: 'Serve the text immediately, without waiting for scripts — or AI will miss it.',
    },
  },
};

/**
 * Подписи полос аудита для внутренних отчётов и API.
 *
 * В клиентской модалке они не рендерятся: клиент видит человеческий вердикт из
 * `AUDIT_VISIBILITY_META`, а не слово «Readable» и не техническую готовность.
 */
export const AUDIT_BAND_META: Record<
  AuditBand,
  { label: LocalizedText; verdict: LocalizedText }
> = {
  critical: {
    label: { ru: 'Критически невидимы', en: 'Critically invisible' },
    verdict: {
      ru: 'ChatGPT рекомендует конкурентов.',
      en: 'ChatGPT recommends your competitors.',
    },
  },
  watch: {
    label: { ru: 'Вас можно найти', en: 'You can be found' },
    verdict: {
      ru: 'Но конкуренты обгоняют.',
      en: 'But competitors are ahead.',
    },
  },
  stable: {
    label: { ru: 'Заметны для AI', en: 'Visible to AI' },
    verdict: {
      ru: 'Конкуренты обгоняют — есть что усилить.',
      en: 'Competitors are ahead — there is room to improve.',
    },
  },
  strong: {
    label: { ru: 'AI вас рекомендует', en: 'AI recommends you' },
    verdict: {
      ru: 'Вы в числе цитируемых. Удержите позицию.',
      en: 'You are among the cited. Keep the lead.',
    },
  },
};

/** Человеческий вердикт по деньгам и лидам: одна фраза, без технического сленга. */
export type AuditVisibilityBand = 'critical' | 'watch' | 'strong';

export const AUDIT_VISIBILITY_META: Record<AuditVisibilityBand, { headline: LocalizedText }> = {
  critical: {
    headline: {
      ru: 'Критически невидимы. ChatGPT рекомендует конкурентов.',
      en: 'Critically invisible. ChatGPT recommends your competitors.',
    },
  },
  watch: {
    headline: {
      ru: 'Вас можно найти, но конкуренты обгоняют.',
      en: 'You can be found, but competitors are ahead.',
    },
  },
  strong: {
    headline: {
      ru: 'AI вас рекомендует. Удержите позицию.',
      en: 'AI recommends you. Keep the lead.',
    },
  },
};

/**
 * Полоса видимости по оценке. Границы зафиксированы брифом:
 *   < 50 — «критически невидимы», 50–80 — «конкуренты обгоняют», > 80 — сильная.
 */
export function auditVisibilityBand(score: number): AuditVisibilityBand {
  if (score < 50) return 'critical';
  if (score <= 80) return 'watch';
  return 'strong';
}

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

/**
 * Экспорт и шаринг результата: две иконочные кнопки в шапке модалки.
 *
 * Тексты короткие: у кнопок только иконка, поэтому подпись живёт в `aria-label`
 * и `title`. `{domain}` и `{score}` в `shareText` подставляет компонент — так
 * переводятся только формулировки, а не разметка строки.
 */
export interface AuditExportCopy {
  /** aria-label и tooltip кнопки «скачать PNG». */
  png: string;
  share: string;
  /** Подпись над оценкой внутри картинки. */
  cardScoreLabel: string;
  /** Футер документа: кто его сделал. */
  cardFooter: string;
  shareTitle: string;
  shareText: string;
  saved: string;
  copied: string;
  shared: string;
  failed: string;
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
  /** Кнопка, открывающая экспортируемый отчёт (PDF/PNG). */
  reportButton: string;
  /** Экспорт в PNG и «Поделиться» из шапки модалки. */
  export: AuditExportCopy;
  offer: AuditOfferCopy;
}

/** Экспортируемый отчёт: только график, бизнес-проблемы и оффер. */
export interface AuditReportCopy {
  /** Заголовок отчёта вместо технического «Technical readiness». */
  title: string;
  subtitle: string;
  /** График «Вы vs Конкуренты». */
  chartTitle: string;
  youLabel: string;
  competitorLabel: string;
  /** Список бизнес-проблем, без технических деталей. */
  problemsTitle: string;
  /** Бизнес-оффер внизу отчёта. Дословно из брифа. */
  offer: string;
  downloadPdf: string;
  downloadPng: string;
  close: string;
  /** Основа имени файла: `{fileName}-example.com.png`. */
  fileName: string;
  scoreSuffix: string;
}

export const AUDIT_UI: Record<AuditLang, AuditUiCopy> = {
  ru: {
    title: 'Бесплатная проверка видимости в AI',
    badge: '0–100',
    urlLabel: 'Адрес сайта',
    placeholder: 'example.com',
    urlHint: 'Не знаете свой URL? Введите домен вашего сайта',
    submit: 'Проверить сайт',
    scanningTitle: 'Смотрю, видит ли AI ваш бизнес',
    scanningSteps: [
      'Смотрю, открыт ли сайт для нейросетей',
      'Читаю страницу',
      'Проверяю, понимает ли AI услуги и цены',
      'Ищу, что мешает попасть в ответ',
      'Считаю оценку',
    ],
    modalTitle: 'Ваш результат',
    modalDescription: 'Что нейросети думают о вашем бизнесе и кто забирает ваших клиентов.',
    closeAria: 'Закрыть',
    loadingNote: 'Обычно это занимает 2–3 секунды.',
    resultTitle: 'AI-видимость',
    scoreSuffix: 'из 100',
    categoriesTitle: 'Что мы проверили',
    issuesTitle: 'Главные проблемы',
    fixLabel: 'Как исправить',
    reset: 'Другой сайт',
    retry: 'Повторить',
    telegram: 'Telegram',
    disclaimer: 'Оценка видимости в AI. Не гарантирует упоминание.',
    idleNote: 'Без регистрации · ~10 секунд',
    errorTitle: 'Не получилось',
    errorHint: 'Проверьте адрес или попробуйте позже.',
    unreadableTitle: 'Не смогли прочитать сайт',
    unreadableHint: 'Страница не отдаёт текст или закрыта для ботов. Проверьте вручную или напишите нам.',
    capNote: 'Потолок {cap}: сайт закрыт для нейросетей — остальные правки не поднимут оценку.',
    cachedNote: 'Из кэша, проверено недавно.',
    reportButton: 'Скачать отчёт',
    export: {
      png: 'Скачать PNG',
      share: 'Поделиться',
      cardScoreLabel: 'Оценка видимости',
      cardFooter: 'Бесплатная проверка видимости в AI — mono.',
      shareTitle: 'Проверка видимости в AI',
      shareText: 'Видимость {domain} в AI: {score}/100. Проверьте свой сайт бесплатно.',
      saved: 'PNG сохранён.',
      copied: 'Ссылка скопирована.',
      shared: 'Отправлено.',
      failed: 'Не получилось. Попробуйте ещё раз.',
    },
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
    title: 'Free AI visibility check',
    badge: '0–100',
    urlLabel: 'Site address',
    placeholder: 'example.com',
    urlHint: "Don't know your URL? Enter your site domain",
    submit: 'Check site',
    scanningTitle: 'Checking whether AI sees your business',
    scanningSteps: [
      'Checking whether the site is open to AI',
      'Reading the page',
      'Checking whether AI understands your services and prices',
      'Finding what blocks you from the answer',
      'Calculating the score',
    ],
    modalTitle: 'AI Visibility Score',
    modalDescription: 'What AI thinks of your business and who is taking your customers.',
    closeAria: 'Close',
    loadingNote: 'Usually takes 2–3 seconds.',
    resultTitle: 'AI visibility',
    scoreSuffix: 'out of 100',
    categoriesTitle: 'What we checked',
    issuesTitle: 'Top issues',
    fixLabel: 'How to fix',
    reset: 'Another site',
    retry: 'Retry',
    telegram: 'Telegram',
    disclaimer: 'An AI visibility score. Mentions are not guaranteed.',
    idleNote: 'No sign-up · ~10 seconds',
    errorTitle: 'Something went wrong',
    errorHint: 'Check the address or try again later.',
    unreadableTitle: 'Could not read the site',
    unreadableHint: 'The page returns no text or is closed to bots. Check it manually or contact us.',
    capNote: 'Capped at {cap}: the site is closed to AI, other fixes will not raise the score.',
    cachedNote: 'From cache, checked recently.',
    reportButton: 'Download report',
    export: {
      png: 'Download PNG',
      share: 'Share',
      cardScoreLabel: 'Visibility score',
      cardFooter: 'Free AI visibility check — mono.',
      shareTitle: 'AI visibility check',
      shareText: 'AI visibility of {domain}: {score}/100. Check your site for free.',
      saved: 'PNG saved.',
      copied: 'Link copied.',
      shared: 'Shared.',
      failed: 'Something went wrong. Try again.',
    },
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

/**
 * Тексты экспортируемого отчёта.
 *
 * Отчёт — продающий документ, а не лог проверок: только график «Вы vs
 * Конкуренты», список бизнес-проблем и оффер внизу. Технические детали
 * (`llms.txt`, HTTP-коды, evidence) в отчёт не попадают никогда.
 */
export const AUDIT_REPORT_UI: Record<AuditLang, AuditReportCopy> = {
  ru: {
    title: 'Ваш результат',
    subtitle: 'Отчёт о видимости бизнеса в ChatGPT и других нейросетях',
    chartTitle: 'Вы vs Конкуренты',
    youLabel: 'Ваш бизнес',
    competitorLabel: 'Средний конкурент',
    problemsTitle: 'Что мешает вам получать клиентов',
    offer: 'Верните своих клиентов из ChatGPT. Запуск под ключ за 48 часов — $199',
    downloadPdf: 'Скачать PDF',
    downloadPng: 'Скачать PNG',
    close: 'Закрыть',
    fileName: 'ai-visibility-report',
    scoreSuffix: 'из 100',
  },
  en: {
    title: 'AI Visibility Score',
    subtitle: 'Business visibility in ChatGPT and other AI engines',
    chartTitle: 'You vs Competitors',
    youLabel: 'Your business',
    competitorLabel: 'Average competitor',
    problemsTitle: 'What costs you customers',
    offer: 'Win your customers back from ChatGPT. Turnkey launch in 48 hours — $199',
    downloadPdf: 'Download PDF',
    downloadPng: 'Download PNG',
    close: 'Close',
    fileName: 'ai-visibility-report',
    scoreSuffix: 'out of 100',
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
