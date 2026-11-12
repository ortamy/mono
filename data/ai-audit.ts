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
 * Технические заголовки категорий для вкладки «Технический отчёт».
 *
 * `AUDIT_CATEGORY_META` — это язык денег для владельца («Могут ли нейросети
 * читать сайт»), а здесь — короткое имя раздела для SEO-директора
 * («Доступность», «Разметка»). Два словаря, а не один с флагом: клиентская
 * модалка и технический чек-лист не должны подстраивать друг друга.
 */
export const AUDIT_TECH_CATEGORY_META: Record<AuditCategoryId, { label: LocalizedText }> = {
  discovery: { label: { ru: 'Доступность', en: 'Access' } },
  llms: { label: { ru: 'llms.txt', en: 'llms.txt' } },
  schema: { label: { ru: 'Разметка', en: 'Markup' } },
  structure: { label: { ru: 'Контент и структура', en: 'Content & structure' } },
  meta: { label: { ru: 'Мета-теги', en: 'Meta tags' } },
  trust: { label: { ru: 'Доверие', en: 'Trust' } },
  technical: { label: { ru: 'Технические', en: 'Technical' } },
};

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
  { label: LocalizedText; pain: LocalizedText; why: LocalizedText; fix: LocalizedText }
> = {
  robots_txt: {
    label: { ru: 'robots.txt', en: 'robots.txt' },
    pain: {
      ru: 'AI не понимает правила вашего сайта и обходит его стороной.',
      en: 'AI does not understand your site rules and skips it.',
    },
    why: {
      ru: 'Пока правила непонятны, ChatGPT не читает страницы — заявки уходят тем, кого он нашёл.',
      en: 'While the rules are unclear, ChatGPT skips your pages — leads go to the business it did find.',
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
    why: {
      ru: 'Ни одна страница не попадёт в ответ, пока доступ закрыт, — вы выпадаете из выбора целиком.',
      en: 'No page makes it into an answer while access is closed — you drop out of the shortlist entirely.',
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
    why: {
      ru: 'Клиент спрашивает про услугу, которой модель не видит, — и получает ответ конкурента.',
      en: 'A customer asks about a service the model cannot see — and gets a competitor’s answer.',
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
    why: {
      ru: 'Модель обходит сайт не полностью и пропускает страницы, которые приносят заявки.',
      en: 'The model crawls you only partly and misses the pages that bring leads.',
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
    why: {
      ru: 'Модель советует того, кого нашла, — ваш клиент уходит к конкуренту.',
      en: 'The model recommends whoever it found — your customer goes to a competitor.',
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
    why: {
      ru: 'Модель цитирует искажённые факты — клиент видит не то, что вы продаёте.',
      en: 'The model cites distorted facts — the customer sees something you do not sell.',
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
    why: {
      ru: 'Без названия, адреса и контактов модель не уверена, что бизнес реальный, и не показывает его.',
      en: 'Without a name, address and contacts the model is not sure the business is real and leaves it out.',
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
    why: {
      ru: 'Модель подставляет чужие цены — клиент уходит туда, где понятнее.',
      en: 'The model fills in someone else’s prices — the customer goes where the offer is clearer.',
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
    why: {
      ru: 'Покупатель спрашивает про цену и запись, а модель цитирует того, у кого ответ готов.',
      en: 'The buyer asks about price and booking, and the model cites whoever has the answer ready.',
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
    why: {
      ru: 'Неподтверждённому бизнесу сложнее попасть в рекомендации — клиент выбирает знакомое имя.',
      en: 'An unverified business is harder to recommend — customers pick a name they recognise.',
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
    why: {
      ru: 'Модель не выделяет ваш оффер и берёт формулировку у конкурента.',
      en: 'The model cannot isolate your offer and borrows the wording from a competitor.',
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
    why: {
      ru: 'Без готовых вопросов модель не выбирает вас для цитаты в ответе.',
      en: 'Without ready-made questions the model does not pick you for the citation.',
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
    why: {
      ru: 'Пока ответа нет в первых строках, рекомендация уходит тому, кто ответил быстрее.',
      en: 'If the answer is not in the first lines, the recommendation goes to whoever answered faster.',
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
    why: {
      ru: 'Короткую страницу нечего цитировать — модель выбирает более подробный источник.',
      en: 'A short page gives nothing to cite — the model picks a more detailed source.',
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
    why: {
      ru: 'Модель пропускает визуальные доказательства — услуги и результаты выглядят менее убедительно.',
      en: 'The model skips your visual proof — services and results look less convincing.',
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
    why: {
      ru: 'Клиент не понимает за секунду, чем вы полезны, и открывает конкурента.',
      en: 'A customer cannot tell in a second what you offer and opens a competitor.',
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
    why: {
      ru: 'Без ясного описания модель не выбирает вас в короткий список.',
      en: 'Without a clear description the model leaves you out of the shortlist.',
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
    why: {
      ru: 'Модель цитирует не ту версию страницы — клиент видит устаревшие цены или услуги.',
      en: 'The model cites the wrong page version — the customer sees outdated prices or services.',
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
    why: {
      ru: 'Модель не показывает сайт аудитории на нужном языке — заявки уходят к локальным конкурентам.',
      en: 'The model does not show your site to the right-language audience — leads go to local competitors.',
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
    why: {
      ru: 'Горячий клиент не находит телефон и уходит к тому, у кого контакт под рукой.',
      en: 'A ready-to-buy customer cannot find a phone number and goes to whoever is easy to reach.',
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
    why: {
      ru: 'Без внешних подтверждений модель реже рекомендует — клиент выбирает проверенный бренд.',
      en: 'Without outside proof the model recommends you less — customers pick a proven brand.',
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
    why: {
      ru: 'Социальное доказательство — то, что модель цитирует охотнее всего; без него вы проигрываете.',
      en: 'Social proof is what the model cites most; without it you lose.',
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
    why: {
      ru: 'Незащищённый сайт выпадает из ответов — клиент не доходит до заявки.',
      en: 'An insecure site drops out of answers — the customer never reaches the enquiry.',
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
    why: {
      ru: 'Модель не читает текст, который появляется только в браузере, — вас для неё не существует.',
      en: 'The model cannot read text that only appears in the browser — for it, you do not exist.',
    },
    fix: {
      ru: 'Отдавайте текст сразу, без ожидания скриптов — иначе AI его не прочитает.',
      en: 'Serve the text immediately, without waiting for scripts — or AI will miss it.',
    },
  },
};

/**
 * B2A-оверрайд текстов для бесплатного сканера.
 *
 * Общий `AUDIT_CHECK_META` написан для AEO-лендинга и у `jsonld_offer`
 * обещает «AI не понимает, что вы продаёте и сколько это стоит». Для B2A этот
 * пункт выходит в топ-3 первым, а скан проверяет только наличие
 * Service/Offer/Product — не цену. Поэтому на B2A-странице показываем точную
 * формулировку; AEO- и Web3-страницы остаются на общем словаре.
 */
type AuditCheckCopy = {
  pain: LocalizedText;
  why: LocalizedText;
  fix: LocalizedText;
};

export const B2A_CHECK_META: Partial<Record<AuditCheckId, AuditCheckCopy>> = {
  jsonld_offer: {
    pain: {
      ru: 'AI-покупатель не видит, что у вас можно купить: в разметке нет оффера.',
      en: 'An AI buyer cannot see what you sell: there is no offer in the markup.',
    },
    why: {
      ru: 'Без Offer/Service у агента нет объекта для проверки и покупки — он уходит к тому, у кого оффер описан.',
      en: 'Without an Offer/Service node an agent has no object to evaluate or buy — it goes to a seller whose offer is described.',
    },
    fix: {
      ru: 'Добавьте Service/Offer в JSON-LD. Скан проверяет наличие типа, а не цену.',
      en: 'Add Service/Offer JSON-LD. The scan checks the type, not the price.',
    },
  },
};

/**
 * Полосы оценки: один словарь и для клиентской модалки, и для PDF, и для
 * админского отчёта. Четыре полосы совпадают с рубрикой
 * (`lib/aeo-audit/rubric.ts`): < 40 критично, 40–59 можно найти, 60–79 заметны,
 * 80+ рекомендуют. `label` — короткое имя полосы, `headline` — фраза на языке
 * денег для модалки и карточки, `verdict` — пояснение для админского PDF.
 */
export const AUDIT_BAND_META: Record<
  AuditBand,
  { label: LocalizedText; verdict: LocalizedText; headline: LocalizedText }
> = {
  critical: {
    label: { ru: 'Критически невидимы', en: 'Critically invisible' },
    verdict: {
      ru: 'ChatGPT рекомендует конкурентов.',
      en: 'ChatGPT recommends your competitors.',
    },
    headline: {
      ru: 'Критически невидимы. ChatGPT советует клиентам ваших конкурентов.',
      en: 'Critically invisible. ChatGPT recommends your competitors.',
    },
  },
  watch: {
    label: { ru: 'Вас можно найти', en: 'You can be found' },
    verdict: {
      ru: 'Но конкуренты обгоняют.',
      en: 'But competitors are ahead.',
    },
    headline: {
      ru: 'Вас можно найти, но ChatGPT чаще выбирает конкурентов.',
      en: 'You can be found, but ChatGPT picks competitors more often.',
    },
  },
  stable: {
    label: { ru: 'Заметны для AI', en: 'Visible to AI' },
    verdict: {
      ru: 'Конкуренты обгоняют — есть что усилить.',
      en: 'Competitors are ahead — there is room to improve.',
    },
    headline: {
      ru: 'Вас замечают, но конкуренты обгоняют.',
      en: 'AI notices you, but competitors are ahead.',
    },
  },
  strong: {
    label: { ru: 'AI вас рекомендует', en: 'AI recommends you' },
    verdict: {
      ru: 'Вы в числе цитируемых. Удержите позицию.',
      en: 'You are among the cited. Keep the lead.',
    },
    headline: {
      ru: 'AI вас рекомендует. Удержите позицию.',
      en: 'AI recommends you. Keep the lead.',
    },
  },
};

/**
 * Полоса видимости по оценке. Границы — те же, что в рубрике:
 *   < 40 — «критически невидимы», 40–59 — «можно найти»,
 *   60–79 — «заметны», 80+ — «рекомендуют».
 */
export function auditVisibilityBand(score: number): AuditBand {
  if (score < 40) return 'critical';
  if (score < 60) return 'watch';
  if (score < 80) return 'stable';
  return 'strong';
}

/**
 * «Резюме для руководителя» в модалке результата.
 *
 * Один абзац на языке денег: что происходит с заявками и что делать. Текст
 * зависит от полосы видимости (та же, что у рубрики), а `{count}` заменяется
 * числом главных проблем — поэтому резюме не врёт про «3 ошибки», когда их две.
 * Технического сленга здесь нет: это блок для владельца, а не для разработчика.
 */
export interface AuditExecSummaryCopy {
  /** Заголовок блока: «Резюме для руководителя». */
  title: string;
  /** Абзац для каждой полосы; `{count}` — число найденных проблем. */
  byBand: Record<AuditBand, string>;
  /** Когда проблем не нашли: полосы нет, но резюме всё равно нужно. */
  none: string;
}

export const AUDIT_EXEC_SUMMARY: Record<AuditLang, AuditExecSummaryCopy> = {
  ru: {
    title: 'Резюме для руководителя',
    byBand: {
      critical:
        'Бизнес теряет заявки, так как AI не видит сайт. Критических ошибок: {count} — исправлять нужно срочно, иначе клиенты уйдут к конкурентам.',
      watch:
        'AI находит сайт, но рекомендует конкурентов. Критических ошибок: {count} — эти правки вернут заявки из ChatGPT.',
      stable:
        'Вас замечают, но конкуренты обгоняют. Критических ошибок: {count} — есть что усилить, чтобы попадать в ответы чаще.',
      strong:
        'AI уже рекомендует вас. Критических ошибок: {count} — удержите позицию и проверяйте данные регулярно.',
    },
    none: 'Критических ошибок не нашли. Проверяйте видимость регулярно: ответы AI меняются.',
  },
  en: {
    title: 'Executive summary',
    byBand: {
      critical:
        'The business is losing leads because AI cannot see the site. Critical issues: {count} — fix them now or customers go to competitors.',
      watch:
        'AI finds the site but recommends competitors. Critical issues: {count} — these fixes will bring leads back from ChatGPT.',
      stable:
        'AI notices you, but competitors are ahead. Critical issues: {count} — there is room to improve and get cited more often.',
      strong:
        'AI already recommends you. Critical issues: {count} — keep the lead and re-check your data regularly.',
    },
    none: 'No critical issues found. Re-check visibility regularly: AI answers change.',
  },
};

/**
 * Экспорт и шаринг результата: панель из трёх кнопок под оценкой.
 *
 * PDF и PNG подписаны («Скачать PDF» / «Скачать PNG»), «Поделиться» — коротко:
 * это главное действие панели. `{domain}` и `{score}` в `shareText` подставляет
 * компонент — так переводятся только формулировки, а не разметка строки.
 */
export interface AuditExportCopy {
  /** Подпись кнопки PNG на экране результата. */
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
  /** Что попадёт в файл: оба раздела, а не только бизнес-отчёт. */
  fileNote: string;
  /**
   * Подсказка к заблокированной «Поделиться» у гостя. Кнопка остаётся на месте,
   * но файлов нет — вместо действия она объясняет, что появится после покупки.
   */
  locked: string;
}

/**
 * Блок «Доля голоса в AI» в результате аудита.
 *
 * Смысл блока: ChatGPT получил пять реальных поисковых запросов клиента и
 * ответил на них; `mentioned` — в скольких ответах назван домен клиента.
 * Цифры приходят из `AuditResponse.visibility` и нигде не выдумываются. Если
 * проба не запускалась (`visibility == null`), `emptyTitle`/`emptyHint` честно
 * говорят «не измерена»: 0% здесь означал бы «вас не упомянули», а это другое
 * утверждение.
 *
 * Подписи дат и шаблоны — функции, а не строки с `{date}`: у `measured` и
 * `cached` разные формулировки, и подстановка даты в одном месте не даёт
 * разъехаться модалке, PDF и PNG.
 */
export interface AuditVisibilityCopy {
  /** Заголовок блока: «Ваша доля голоса в AI». */
  title: string;
  /** Одна фраза о том, что именно измеряли. */
  subtitle: string;
  /** Крупная строка результата: «2 из 5 запросов (40%)». */
  summary: (mentioned: number, asked: number, percent: number) => string;
  /** Метка списка заданных запросов. */
  queriesLabel: string;
  /** Счётчик заданных запросов: «5 запросов» / «5 queries». */
  askedLabel: (asked: number) => string;
  /** Статус запроса, в ответе на который домен назван. */
  mentioned: string;
  /** Модель ответила, но домена в ответе нет. */
  notMentioned: string;
  /** Ответа не было: ошибка или таймаут провайдера, не «ноль упоминаний». */
  noAnswer: string;
  /** Подпись замера без кэша: «AI-поиск · 10.11.2026». */
  measured: (date: string) => string;
  /** Подпись замера из кэша прошлого скана. */
  cached: (date: string) => string;
  /** Ответили не на все запросы: объясняем, что остальные не считались. */
  partial: (answered: number, asked: number) => string;
  /** Пустое состояние: проба не запускалась. */
  emptyTitle: string;
  emptyHint: string;
  /**
   * Предупреждение для внутреннего отчёта: основная поисковая модель
   * недоступна, ответы дала бесплатная резервная модель без веб-поиска.
   */
  fallbackNote: string;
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
  /** Экспорт в PNG и «Поделиться» из-под оценки. */
  export: AuditExportCopy;
  /** Доля голоса в AI: пять запросов к ChatGPT и упоминания домена. */
  visibility: AuditVisibilityCopy;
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
  /** Возврат к результату аудита; крестик модалки закрывает её сам. */
  back: string;
  /** Основа имени файла: `{fileName}-example.com.png`. */
  fileName: string;
  scoreSuffix: string;
}

/**
 * Тексты вкладки «Технический отчёт» и технического чек-листа в экспорте.
 *
 * Это второй, инженерный слой того же результата: сырые ID проверок
 * (`llms_txt`, `jsonld_organization`), HTTP-коды и evidence. Он не заменяет
 * бизнес-отчёт, а лежит рядом: по умолчанию открыт бизнес-отчёт, техническая
 * вкладка нужна SEO-директору для проверки фактов.
 *
 * `summary` и `metaLine` — шаблоны с `{total}`, `{pass}`, `{fail}`, `{status}`,
 * `{version}`, `{date}`: подстановка одна и та же на экране, в PDF и в PNG.
 */
export interface AuditTechCopy {
  tabBusiness: string;
  tabTech: string;
  tablistLabel: string;
  kicker: string;
  title: string;
  subtitle: string;
  summary: string;
  metaLine: string;
  statusColumn: string;
  checkColumn: string;
  evidenceColumn: string;
  pointsColumn: string;
  categoryColumn: string;
  weightColumn: string;
  pass: string;
  fail: string;
  footnote: string;
  /** Заметка для скринридера: файлы содержат оба раздела. */
  exportNote: string;
  /** Кнопки в шапке технической вкладки. */
  copy: string;
  copied: string;
  copyFailed: string;
  downloadCsv: string;
  csvSaved: string;
  csvFailed: string;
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
      'Спрашиваю AI-поиск по 5 реальным запросам',
      'Считаю оценку',
    ],
    modalTitle: 'Ваш результат',
    modalDescription: 'Что нейросети думают о вашем бизнесе и кто забирает ваших клиентов.',
    closeAria: 'Закрыть',
    loadingNote: 'Обычно это занимает до 20 секунд.',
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
      fileNote: 'Файл содержит бизнес-отчёт и технический чек-лист со всеми 24 проверками.',
      locked: 'Доступно после покупки',
    },
    visibility: {
      title: 'Ваша доля голоса в AI',
      subtitle: 'AI-поиск ответил на 5 запросов, по которым ищут услугу вашего сайта',
      summary: (mentioned, asked, percent) => `${mentioned} из ${asked} запросов (${percent}%)`,
      queriesLabel: 'Что спрашивали',
      askedLabel: (asked) => `${asked} запросов`,
      mentioned: 'Упомянут',
      notMentioned: 'Не упомянут',
      noAnswer: 'Нет ответа',
      measured: (date) => `AI-поиск · ${date}`,
      cached: (date) => `Замер ${date} · из кэша`,
      partial: (answered, asked) =>
        `Ответили ${answered} из ${asked} запросов — остальные не считались`,
      emptyTitle: 'Доля голоса в AI не измерена',
      emptyHint:
        'AI-поиск не ответил на запросы. Оценка выше построена по техническим проверкам сайта.',
      fallbackNote:
        'Ответы дала резервная бесплатная модель без веб-поиска: это то, что модель помнит, а не выдача AI-поиска. Для точного замера нужен баланс OpenRouter и поисковая модель.',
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
      'Asking AI search five real customer queries',
      'Calculating the score',
    ],
    modalTitle: 'AI Visibility Score',
    modalDescription: 'What AI thinks of your business and who is taking your customers.',
    closeAria: 'Close',
    loadingNote: 'Usually takes up to 20 seconds.',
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
      fileNote: 'The file includes the business report and the full 24-check technical checklist.',
      locked: 'Available after purchase',
    },
    visibility: {
      title: 'Your AI share of voice',
      subtitle: 'AI search answered 5 queries people use to find a service like yours',
      summary: (mentioned, asked, percent) => `${mentioned} of ${asked} queries (${percent}%)`,
      queriesLabel: 'What we asked',
      askedLabel: (asked) => `${asked} queries`,
      mentioned: 'Mentioned',
      notMentioned: 'Not mentioned',
      noAnswer: 'No answer',
      measured: (date) => `AI search · ${date}`,
      cached: (date) => `Measured ${date} · from cache`,
      partial: (answered, asked) =>
        `Answered ${answered} of ${asked} queries — the rest were not counted`,
      emptyTitle: 'AI share of voice not measured',
      emptyHint:
        'AI search did not answer the queries. The score above is based on technical site checks.',
      fallbackNote:
        'A fallback free model without web search answered: this is what the model remembers, not AI search results. Accurate measurement needs an OpenRouter balance and a search model.',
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
    offer:
      'Верните клиентов из ChatGPT: AI-агент работает 24/7 — $49/мес после подписки в Agent OS.',
    downloadPdf: 'Скачать PDF',
    back: 'Назад',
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
    offer:
      'Win your customers back from ChatGPT: the AI agent runs 24/7 — $49/mo after you subscribe in Agent OS.',
    downloadPdf: 'Download PDF',
    back: 'Back',
    fileName: 'ai-visibility-report',
    scoreSuffix: 'out of 100',
  },
};

/**
 * «Технический отчёт»: второй слой результата для SEO-директора.
 *
 * Статусы `Pass`/`Fail` намеренно не переводятся: это машинные состояния
 * проверок, а не маркетинговый текст. `Fail` у частичной проверки — честно:
 * проверка не пройдена, а вклад в оценку виден в столбце баллов.
 */
export const AUDIT_TECH_UI: Record<AuditLang, AuditTechCopy> = {
  ru: {
    tabBusiness: 'Бизнес-отчёт',
    tabTech: 'Технический отчёт',
    tablistLabel: 'Раздел отчёта',
    kicker: 'Технические детали',
    title: 'Все 24 проверки',
    subtitle:
      'Pass — проверка пройдена. Fail — не пройдена хотя бы частично; в столбце баллов видно её вклад в оценку.',
    summary: '{total} проверок · {pass} pass · {fail} fail',
    metaLine: 'HTTP {status} · рубрика {version} · проверено {date}',
    statusColumn: 'Статус',
    checkColumn: 'Проверка',
    evidenceColumn: 'Сырая причина',
    pointsColumn: 'Баллы',
    categoryColumn: 'Категория',
    weightColumn: 'Вес',
    pass: 'Pass',
    fail: 'Fail',
    footnote:
      'Оценка 0–100 собрана из этих проверок по весам рубрики. Баллы в строке — вклад проверки, а не штраф.',
    exportNote: 'PDF и PNG содержат бизнес-отчёт и технический чек-лист со всеми 24 проверками.',
    copy: 'Копировать',
    copied: 'Скопировано',
    copyFailed: 'Не получилось',
    downloadCsv: 'Скачать CSV',
    csvSaved: 'CSV сохранён.',
    csvFailed: 'Не получилось. Попробуйте ещё раз.',
  },
  en: {
    tabBusiness: 'Business report',
    tabTech: 'Technical report',
    tablistLabel: 'Report section',
    kicker: 'Technical details',
    title: 'All 24 checks',
    subtitle:
      'Pass means the check succeeded. Fail means it did not fully; the points column shows its contribution to the score.',
    summary: '{total} checks · {pass} pass · {fail} fail',
    metaLine: 'HTTP {status} · rubric {version} · checked {date}',
    statusColumn: 'Status',
    checkColumn: 'Check',
    evidenceColumn: 'Raw reason',
    pointsColumn: 'Points',
    categoryColumn: 'Category',
    weightColumn: 'Weight',
    pass: 'Pass',
    fail: 'Fail',
    footnote:
      'The 0–100 score is built from these checks by rubric weights. The points column is each check contribution, not a penalty.',
    exportNote: 'PDF and PNG include the business report and the full 24-check technical checklist.',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Copy failed',
    downloadCsv: 'Download CSV',
    csvSaved: 'CSV saved.',
    csvFailed: 'Something went wrong. Try again.',
  },
};

/* -------------------------------------------------------------------------- */
/* Пейволл технического отчёта                                                */
/* -------------------------------------------------------------------------- */

/**
 * Цена разового AEO-отчёта — один источник для единственной кнопки покупки.
 *
 * Сумма уже стояла строкой в футере модалки; после переезда CTA в пейволл
 * мест стало два (лендинг и карточка товара), и второй дубль рано или поздно
 * разошёлся бы с `data/marketplace.ts`. Формально цена товара живёт в тарифах
 * каталога; здесь — её подпись для бесплатного сканера, у которого DTO товара
 * нет (лендинг не продаёт SKU напрямую).
 */
export const AEO_ONE_TIME_PRICE_LABEL = '$49';

/**
 * Заблокированная вкладка «Технический отчёт».
 *
 * Тексты пейволла — обещание продукта: что именно закрыто (24 проверки с
 * причинами и планом правок) и что даёт покупка. Кнопка не длиннее двух слов
 * (`docs/ENGINEERING_RULES.md` §5), цена — отдельной строкой под ней, как в
 * оффере футера. Иконка замка — `Lock` из lucide: эмодзи в UI запрещены.
 */
export interface AuditPaywallCopy {
  /** Заголовок панели: что человек получает, а не что закрыто. */
  title: string;
  /** Одна фраза: что внутри и где это лежит после покупки. */
  text: string;
  /** Подпись кнопки покупки — не длиннее двух слов. */
  cta: string;
  /** Цена и характер покупки: «$49 · разовый отчёт». */
  priceNote: string;
  /** Описание панели для скринридера. */
  ariaLabel: string;
}

export const AUDIT_PAYWALL_UI: Record<AuditLang, AuditPaywallCopy> = {
  ru: {
    title: 'Получите полный технический план правок',
    text: '24 проверки с указанием причин и приоритетов — в PDF-отчёте после покупки.',
    cta: 'Купить',
    priceNote: `${AEO_ONE_TIME_PRICE_LABEL} · разовый отчёт`,
    ariaLabel: 'Технический отчёт доступен после покупки',
  },
  en: {
    title: 'Get the full technical action plan',
    text: '24 checks with reasons and priorities — in the PDF report after purchase.',
    cta: 'Buy',
    priceNote: `${AEO_ONE_TIME_PRICE_LABEL} · one-time report`,
    ariaLabel: 'The technical report is available after purchase',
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
    // 24/24 после починки двух проверок (alt_text и reviews): пиксель Метрики
    // больше не считается контентной картинкой, на главной есть блок отзывов с
    // Review JSON-LD. Замер — та же рубрика aeo-readiness-v1 на продакшен-сборке;
    // локальный HTTP-прогон даёт 23/24 только по transport (http вместо https).
    after: 100,
    measuredAt: '2026-11-10T17:00:16.216Z',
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

/* -------------------------------------------------------------------------- */
/* Сканер в карточке товара                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Тексты сканера, встроенного в карточку `/agents/aeo-auditor`.
 *
 * Отдельный словарь, а не поле в `AUDIT_UI`: `AUDIT_UI` — копия бесплатного
 * сканера на лендинге, и `tests/lead-gen.test.mts` держит её состав (ключа
 * `offer` в ней быть не должно). Здесь только то, чего на лендинге нет:
 * подпись блока и «чек» после закрытия модалки.
 */
export interface AuditCardCopy {
  eyebrow: string;
  /** Строка под полем в покое: что человек получит за ~10 секунд. */
  lead: string;
  /** Метка «Проверено» у чека. */
  receiptLabel: string;
  /** «Правок: 3» — число без склонения, чтобы не врать при 0/1/5. */
  issues: (count: number) => string;
  reopen: string;
  retry: string;
}

export const AUDIT_CARD_UI: Record<AuditLang, AuditCardCopy> = {
  ru: {
    eyebrow: 'Бесплатная проверка сайта',
    lead: 'Оценка 0–100 и три правки. Цитирований не обещаем.',
    receiptLabel: 'Проверено',
    issues: (count) => `Правок: ${count}`,
    reopen: 'Открыть отчёт',
    retry: 'Другой сайт',
  },
  en: {
    eyebrow: 'Free site check',
    lead: 'A score out of 100 and three fixes. No citation promises.',
    receiptLabel: 'Checked',
    issues: (count) => `Fixes: ${count}`,
    reopen: 'Open report',
    retry: 'Another site',
  },
};
