// AI Search (AEO) — лендинг /ai-search и его EN-двойник.
//
// Контракт, который этот тест держит:
//  - hero и подзаголовок зафиксированы CRO-аудитом дословно в RU и EN;
//  - позиционирование общее для клиник, отелей, B2B и сферы услуг, без
//    отраслевых остатков вроде «пациентов» и стоматологий;
//  - три шага всегда Audit → Optimize → Promote, и каждый объяснён;
//  - тариф только этого лендинга: $1,000 setup + $500/мес (не $300/мес из
//    data/offers.ts и /pricing);
//  - RU и EN — один продукт: одинаковая структура и никакой кириллицы в EN;
//  - страницы индексируются (без noindex) и обе стоят в app/sitemap.ts;
//  - в меню и подвале это «AI-поиск» / "AI Search" без бейджа «Скоро»;
//  - /ai-search больше не заглушка, поэтому его нет в DEV_PAGES.
import { existsSync, readFileSync } from 'node:fs';
import { LEAD_GEN, leadGenCopy, type LeadGenCopy } from '../data/lead-gen.ts';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { navGroups } from '../lib/header-nav.ts';
import { switchLocalePath } from '../lib/locale.ts';
import { sectionMeta } from '../lib/sections.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
const CYRILLIC = /[\u0400-\u04FF]/;

const ru = LEAD_GEN.ru;
const en = LEAD_GEN.en;

/** Hero и подзаголовок из CRO-аудита: не переписывать, не «улучшать» пунктуацию. */
const RU_HERO = 'Ваш бизнес невидим для ChatGPT. Мы это исправим.';
const EN_HERO = 'Your business is invisible to ChatGPT. We fix that.';
const RU_SUBHEAD =
  'AEO-оптимизация для бизнеса. Сделаем так, чтобы нейросети (ChatGPT, Gemini, Perplexity) рекомендовали вас, а не конкурентов. Для клиник, отелей, B2B и сферы услуг.';
const EN_SUBHEAD =
  'AEO for business. We make AI models (ChatGPT, Gemini, Perplexity) recommend you instead of competitors. For clinics, hotels, B2B, and services.';

/* ------------------------------- словарь --------------------------------- */

check(
  'RU hero matches the approved line word for word',
  ru.hero.title === RU_HERO,
  ru.hero.title,
);
check(
  'EN hero matches the approved line word for word',
  en.hero.title === EN_HERO,
  en.hero.title,
);
check(
  'RU and EN subheadlines are the approved positioning lines',
  ru.hero.lead === RU_SUBHEAD && en.hero.lead === EN_SUBHEAD,
);
check(
  'hero names ChatGPT and the competitor choice',
  ru.hero.title.includes('ChatGPT') &&
    /конкурент/i.test(ru.hero.lead) &&
    en.hero.title.includes('ChatGPT') &&
    /competitor/i.test(en.hero.lead),
);
check(
  'EN copy has no Cyrillic',
  !CYRILLIC.test(JSON.stringify(en)),
  (JSON.stringify(en).match(CYRILLIC) ?? [''])[0],
);
check('RU copy is Russian', CYRILLIC.test(JSON.stringify(ru)));
check(
  'hero mockup is industry-agnostic, not dental-specific',
  /отель/i.test(ru.hero.mockup.query) &&
    /hotel/i.test(en.hero.mockup.query) &&
    !/стоматолог|dentist/i.test(JSON.stringify(LEAD_GEN)) &&
    ru.hero.mockup.rows[ru.hero.mockup.rows.length - 1].label === 'Ваш бизнес' &&
    en.hero.mockup.rows[en.hero.mockup.rows.length - 1].label === 'Your business',
);
check(
  'no patient wording is left in either locale',
  !/пациент/i.test(JSON.stringify(ru)) && !/\bpatients?\b/i.test(JSON.stringify(en)),
);

/* ---------------------------- три шага AEO ------------------------------- */

const stepTitles = (copy: LeadGenCopy) => copy.how.steps.map((step) => step.title).join(',');
check(
  'RU has exactly three steps: Audit → Optimize → Promote',
  ru.how.steps.length === 3 && stepTitles(ru) === 'Аудит,Оптимизация,Продвижение',
  stepTitles(ru),
);
check(
  'EN has exactly three steps: Audit → Optimize → Promote',
  en.how.steps.length === 3 && stepTitles(en) === 'Audit,Optimize,Promote',
  stepTitles(en),
);
check(
  'every step explains itself and has at least three bullets',
  [ru, en].every((copy) =>
    copy.how.steps.every((step) => step.desc.length > 40 && step.bullets.length >= 3),
  ),
);

const [enAudit, enOptimize, enPromote] = en.how.steps;
const auditText = `${enAudit.desc} ${enAudit.bullets.join(' ')}`;
const optimizeText = `${enOptimize.desc} ${enOptimize.bullets.join(' ')}`;
const promoteText = `${enPromote.desc} ${enPromote.bullets.join(' ')}`;

check(
  'audit tests real customer prompts against ChatGPT, Perplexity, Gemini and AI Overviews',
  auditText.includes('customer prompts') &&
    auditText.includes('ChatGPT') &&
    auditText.includes('Perplexity') &&
    auditText.includes('Gemini') &&
    auditText.includes('AI Overviews'),
);
check(
  'audit delivers a baseline, the competitor gap and the cited sources',
  /baseline/i.test(auditText) && /competitor/i.test(auditText) && /cited sources/i.test(auditText),
);
check(
  'optimize covers schema, llms.txt, knowledge pages, NAP, reviews and third-party citations',
  /schema/i.test(optimizeText) &&
    /llms\.txt/.test(optimizeText) &&
    /knowledge/i.test(optimizeText) &&
    /services?/i.test(optimizeText) &&
    /NAP/.test(optimizeText) &&
    /reviews/i.test(optimizeText) &&
    /third-party/i.test(optimizeText),
);
check(
  'promote publishes citable pages, re-audits monthly and converts with an AI concierge',
  /citable/i.test(promoteText) &&
    /re-audit/i.test(promoteText) &&
    /concierge/i.test(promoteText),
);

/* --------------------------------- тариф --------------------------------- */

const allPrices = `${ru.pricing.setup.price}|${ru.pricing.monthly.price}|${en.pricing.setup.price}|${en.pricing.monthly.price}`;
check(
  'landing price is $1,000 setup + $500/mo in both languages',
  ru.pricing.setup.price === '$1,000' &&
    ru.pricing.monthly.price === '$500' &&
    en.pricing.setup.price === '$1,000' &&
    en.pricing.monthly.price === '$500',
  allPrices,
);
check(
  'the landing keeps its own price and does not inherit the $300/mo SMB offer',
  !JSON.stringify(LEAD_GEN).includes('$300/mo') &&
    !JSON.stringify(LEAD_GEN).includes('$300/мес'),
);
check(
  'both price cards explain what is included',
  [ru, en].every(
    (copy) =>
      copy.pricing.setup.features.length >= 3 && copy.pricing.monthly.features.length >= 3,
  ),
);
check(
  'price CTAs point at the matching contact page',
  ru.pricing.setup.href === '/contact' &&
    ru.pricing.monthly.href === '/contact' &&
    en.pricing.setup.href === '/en/contact' &&
    en.pricing.monthly.href === '/en/contact',
  `${ru.pricing.setup.href} / ${en.pricing.setup.href}`,
);
check(
  'the footnote scopes the price to this landing only',
  /только для этого лендинга/i.test(ru.pricing.footnote) && /this landing only/i.test(en.pricing.footnote),
);

/* --------------------------------- CTA ----------------------------------- */

const ruAuditCtas = [
  ru.hero.primaryCta,
  ru.pricing.setup.cta,
  ru.pricing.monthly.cta,
  ru.finalCta.primary,
];
const enAuditCtas = [
  en.hero.primaryCta,
  en.pricing.setup.cta,
  en.pricing.monthly.cta,
  en.finalCta.primary,
];
check(
  'every audit CTA uses the approved AEO wording',
  ruAuditCtas.every((label) => label === 'Получить AEO-аудит') &&
    enAuditCtas.every((label) => label === 'Get AEO Audit'),
  `${ruAuditCtas[0]} / ${enAuditCtas[0]}`,
);
check(
  'the old launch CTA is gone from both dictionaries',
  !JSON.stringify(LEAD_GEN).includes('Обсудить запуск') &&
    !JSON.stringify(LEAD_GEN).includes('Discuss launch'),
);

/* ------------------------------ RU/EN parity ----------------------------- */

const shape = (copy: LeadGenCopy) => [
  copy.hero.chips.length,
  copy.problem.items.length,
  copy.how.steps.length,
  ...copy.how.steps.map((step) => step.bullets.length),
  copy.pricing.setup.features.length,
  copy.pricing.monthly.features.length,
  copy.faq.items.length,
];
check(
  'RU and EN describe the same product with the same structure',
  shape(ru).join('|') === shape(en).join('|'),
  `${shape(ru).join('|')} / ${shape(en).join('|')}`,
);
check(
  'both languages cover the problem with three arguments',
  ru.problem.items.length === 3 && en.problem.items.length === 3,
);
check(
  'problem cards cover lost leads, missed revenue and an invisible brand',
  /заявк/i.test(ru.problem.items[0]) &&
    /выручк/i.test(ru.problem.items[2]) &&
    /бренд/i.test(ru.problem.items[2]) &&
    /lead/i.test(en.problem.items[0]) &&
    /revenue/i.test(en.problem.items[2]) &&
    /brand/i.test(en.problem.items[2]),
);
check(
  'both languages answer at least six FAQ questions',
  ru.faq.items.length >= 6 && en.faq.items.length >= 6,
);
check(
  'copy lookup returns the requested language',
  leadGenCopy('ru') === ru && leadGenCopy('en') === en,
);
check(
  'meta titles name AI search and the business audience',
  /AI-поиск/i.test(ru.meta.title) &&
    /AI Search/i.test(en.meta.title) &&
    /business/i.test(en.meta.title),
);

/* ------------------------------ компонент -------------------------------- */

const LANDING = 'components/lead-gen/landing.tsx';
const landingSrc = read(LANDING);
check(`${LANDING} exists`, exists(LANDING));
check(
  'landing renders the expected section anchors',
  ['id="problem"', 'id="how"', 'id="pricing"', 'id="faq"'].every((id) => landingSrc.includes(id)),
);
check(
  'sections use the shared border and scroll offset',
  (landingSrc.match(/border-b border-agentos-line/g) ?? []).length >= 5 &&
    (landingSrc.match(/scroll-mt-20/g) ?? []).length >= 3,
);
check(
  'landing keeps <main id="main-content"> on the pages, not in the component',
  !landingSrc.includes('id="main-content"'),
);
check(
  'landing uses agentos tokens only: no HEX, no dark: palette overrides',
  !/#[0-9a-fA-F]{3,8}/.test(landingSrc) &&
    !landingSrc.includes('dark:') &&
    !/\b(?:bg|text|border)-(?:white|black|slate|zinc|neutral|gray)\b/.test(landingSrc),
);
check(
  'every landing CTA keeps whitespace-nowrap',
  landingSrc.includes('whitespace-nowrap') &&
    (landingSrc.match(/PRIMARY_CTA|SECONDARY_CTA/g) ?? []).length >= 4,
);

/* -------------------------------- страницы ------------------------------- */

const RU_PAGE = 'app/ai-search/page.tsx';
const EN_PAGE = 'app/en/ai-search/page.tsx';
check(`${RU_PAGE} exists`, exists(RU_PAGE));
check(`${EN_PAGE} exists`, exists(EN_PAGE));

const ruPage = exists(RU_PAGE) ? read(RU_PAGE) : '';
const enPage = exists(EN_PAGE) ? read(EN_PAGE) : '';
check(
  'RU page declares the RU canonical and EN hreflang',
  ruPage.includes("path: '/ai-search'") &&
    ruPage.includes("ru: '/ai-search'") &&
    ruPage.includes("en: '/en/ai-search'") &&
    ruPage.includes("'x-default': '/ai-search'"),
);
check(
  'EN page declares the EN canonical and RU hreflang',
  enPage.includes("path: '/en/ai-search'") &&
    enPage.includes("ru: '/ai-search'") &&
    enPage.includes("en: '/en/ai-search'") &&
    enPage.includes("'x-default': '/ai-search'"),
);
check(
  'both pages use the shared landing, FAQ schema and chrome',
  [ruPage, enPage].every(
    (src) =>
      src.includes('LeadGenLanding') &&
      src.includes('FaqJsonLd') &&
      src.includes('<SiteHeader') &&
      src.includes('<SiteFooter') &&
      src.includes('id="main-content"'),
  ),
);
check(
  'EN page renders the EN footer and lang',
  enPage.includes('<SiteFooter lang="en"') && enPage.includes('lang="en"'),
);
check(
  'both pages are indexed product landings, not noindex placeholders',
  [ruPage, enPage].every((src) => !src.includes('index: false') && !src.includes('robots:')),
);

/* ---------------------------- карта и локаль ----------------------------- */

const sitemap = read('app/sitemap.ts');
check(
  'sitemap lists the /ai-search ↔ /en/ai-search pair',
  sitemap.includes("ru: '/ai-search'") && sitemap.includes("en: '/en/ai-search'"),
);
check(
  'locale switch goes RU ↔ EN on the same page',
  switchLocalePath('/ai-search/', 'en') === '/en/ai-search/' &&
    switchLocalePath('/en/ai-search/', 'ru') === '/ai-search/',
);
check(
  'lead-gen stays a light section under its historical route',
  sectionMeta('/ai-search').label === 'ai-search' &&
    sectionMeta('/en/ai-search').label === 'ai-search' &&
    sectionMeta('/ai-search').tone === 'light',
);

/* ------------------------------- навигация ------------------------------- */

const ruGroups = navGroups('ru');
const enGroups = navGroups('en');
check(
  'RU menu labels the AEO landing AI-поиск, without a badge',
  ruGroups[0].links.some(
    (link) => link.label === 'AI-поиск' && link.href === '/ai-search' && !link.badge,
  ),
);
check(
  'EN menu labels the AEO landing AI Search, without a badge',
  enGroups[0].links.some(
    (link) => link.label === 'AI Search' && link.href === '/en/ai-search' && !link.badge,
  ),
);
const footerSrc = read('components/site-footer.tsx');
check(
  'footer uses the same AI Search labels',
  footerSrc.includes("label: 'AI-поиск', href: '/ai-search'") &&
    footerSrc.includes("label: 'AI Search', href: '/en/ai-search'"),
);

/* ------------------------------ DEV_PAGES -------------------------------- */

check(
  'the AEO landing is out of the noindex DEV_PAGES registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'lead-gen') &&
    !DEV_PAGES.some((page) => page.ru.path === '/ai-search' || page.en.path === '/en/ai-search'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
