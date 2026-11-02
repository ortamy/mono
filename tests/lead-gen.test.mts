// AI Search (AEO) — лендинг /lead-gen и его EN-двойник.
//
// Контракт, который этот тест держит:
//  - EN hero зафиксирован решением заказчика дословно, RU hero локализован;
//  - три шага всегда Audit → Optimize → Promote, и каждый объяснён;
//  - тариф только этого лендинга: $1,000 setup + $500/мес (не $100/мес из
//    data/offers.ts и /pricing);
//  - RU и EN — один продукт: одинаковая структура и никакой кириллицы в EN;
//  - страницы индексируются (без noindex) и обе стоят в app/sitemap.ts;
//  - в меню и подвале это «AI-поиск» / "AI Search" без бейджа «Скоро»;
//  - /lead-gen больше не заглушка, поэтому его нет в DEV_PAGES.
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

/** EN hero из брифа: не переписывать, не «улучшать» пунктуацию. */
const EN_HERO = "Stop losing patients to ChatGPT's recommendations.";

/* ------------------------------- словарь --------------------------------- */

check(
  'EN hero matches the approved line word for word',
  en.hero.title === EN_HERO,
  en.hero.title,
);
check(
  'RU hero is localised, not the English line',
  ru.hero.title !== en.hero.title && CYRILLIC.test(ru.hero.title),
  ru.hero.title,
);
check(
  'both heroes name ChatGPT and the competition',
  ru.hero.title.includes('ChatGPT') &&
    ru.hero.title.toLowerCase().includes('конкурент') &&
    en.hero.title.includes('ChatGPT'),
);
check(
  'EN copy has no Cyrillic',
  !CYRILLIC.test(JSON.stringify(en)),
  (JSON.stringify(en).match(CYRILLIC) ?? [''])[0],
);
check('RU copy is Russian', CYRILLIC.test(JSON.stringify(ru)));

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
  'audit tests real patient prompts against ChatGPT, Perplexity, Gemini and AI Overviews',
  auditText.includes('patient prompts') &&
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
  'the landing keeps its own price and does not inherit the $100/mo SMB offer',
  !JSON.stringify(LEAD_GEN).includes('$100/mo') &&
    !JSON.stringify(LEAD_GEN).includes('$100/мес'),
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
  'both languages answer at least six FAQ questions',
  ru.faq.items.length >= 6 && en.faq.items.length >= 6,
);
check(
  'copy lookup returns the requested language',
  leadGenCopy('ru') === ru && leadGenCopy('en') === en,
);
check(
  'meta titles name AI search and the dental niche',
  /AI-поиск/i.test(ru.meta.title) && /AI Search/i.test(en.meta.title) && /dental/i.test(en.meta.title),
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

const RU_PAGE = 'app/lead-gen/page.tsx';
const EN_PAGE = 'app/en/lead-gen/page.tsx';
check(`${RU_PAGE} exists`, exists(RU_PAGE));
check(`${EN_PAGE} exists`, exists(EN_PAGE));

const ruPage = exists(RU_PAGE) ? read(RU_PAGE) : '';
const enPage = exists(EN_PAGE) ? read(EN_PAGE) : '';
check(
  'RU page declares the RU canonical and EN hreflang',
  ruPage.includes("path: '/lead-gen'") &&
    ruPage.includes("ru: '/lead-gen'") &&
    ruPage.includes("en: '/en/lead-gen'") &&
    ruPage.includes("'x-default': '/lead-gen'"),
);
check(
  'EN page declares the EN canonical and RU hreflang',
  enPage.includes("path: '/en/lead-gen'") &&
    enPage.includes("ru: '/lead-gen'") &&
    enPage.includes("en: '/en/lead-gen'") &&
    enPage.includes("'x-default': '/lead-gen'"),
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
  'sitemap lists the /lead-gen ↔ /en/lead-gen pair',
  sitemap.includes("ru: '/lead-gen'") && sitemap.includes("en: '/en/lead-gen'"),
);
check(
  'locale switch goes RU ↔ EN on the same page',
  switchLocalePath('/lead-gen/', 'en') === '/en/lead-gen/' &&
    switchLocalePath('/en/lead-gen/', 'ru') === '/lead-gen/',
);
check(
  'lead-gen stays a light section under its historical route',
  sectionMeta('/lead-gen').label === 'lead-gen' &&
    sectionMeta('/en/lead-gen').label === 'lead-gen' &&
    sectionMeta('/lead-gen').tone === 'light',
);

/* ------------------------------- навигация ------------------------------- */

const ruGroups = navGroups('ru');
const enGroups = navGroups('en');
check(
  'RU menu labels the AEO landing AI-поиск, without a badge',
  ruGroups[0].links.some(
    (link) => link.label === 'AI-поиск' && link.href === '/lead-gen' && !link.badge,
  ),
);
check(
  'EN menu labels the AEO landing AI Search, without a badge',
  enGroups[0].links.some(
    (link) => link.label === 'AI Search' && link.href === '/en/lead-gen' && !link.badge,
  ),
);
const footerSrc = read('components/site-footer.tsx');
check(
  'footer uses the same AI Search labels',
  footerSrc.includes("label: 'AI-поиск', href: '/lead-gen'") &&
    footerSrc.includes("label: 'AI Search', href: '/en/lead-gen'"),
);

/* ------------------------------ DEV_PAGES -------------------------------- */

check(
  'the AEO landing is out of the noindex DEV_PAGES registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'lead-gen') &&
    !DEV_PAGES.some((page) => page.ru.path === '/lead-gen' || page.en.path === '/en/lead-gen'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
