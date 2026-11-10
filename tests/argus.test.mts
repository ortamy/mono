// A.R.G.U.S.: лендинг безопасности ИИ, словарь, цена и точки входа.
//
// Контракт, который этот тест держит:
//  - обещание hero и четыре контроля совпадают с брифом;
//  - фиксированный оффер $10,000 setup + $2,000/mo остаётся на месте,
//    Enterprise не получает выдуманную цену;
//  - страница индексируется, у неё есть EN-двойник и hreflang;
//  - A.R.G.U.S. вышел из реестра заглушек и попал в sitemap;
//  - в меню стоит «Бета», а не «Скоро»;
//  - мокапы подписаны как иллюстративные, без ложных гарантий.
import { existsSync, readFileSync } from 'node:fs';
import { ARGUS_COPY, argusCopy } from '../components/argus/copy.ts';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { barNav } from '../lib/header-nav.ts';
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

const ru = ARGUS_COPY.ru;
const en = ARGUS_COPY.en;

/* ------------------------------ словарь и оффер --------------------------- */

check('dictionary lookup returns each language', argusCopy('ru') === ru && argusCopy('en') === en);
check(
  'EN hero promise is exact',
  `${en.hero.titleLead} ${en.hero.titleRest}` === 'Deploy AI without risking your data.',
  `${en.hero.titleLead} ${en.hero.titleRest}`,
);
check(
  'RU hero promise is the canonical translation',
  `${ru.hero.titleLead} ${ru.hero.titleRest}` === 'Разворачивайте ИИ не рискуя данными.',
  `${ru.hero.titleLead} ${ru.hero.titleRest}`,
);
check(
  'EN subhead matches the brief',
  en.hero.subtext ===
    'Enterprise-grade guardrails for LLMs. Prompt injection defense, PII masking, and deterministic execution.',
);
check(
  'RU subhead is translated, not copied',
  CYRILLIC.test(ru.hero.subtext) && ru.hero.subtext.includes('prompt injection'),
);
check(
  'EN controls keep the four briefed names',
  en.pillars.cards.map((card) => card.title).join('|') ===
    'AI firewall|Deterministic execution|Immutable audit log|Autonomous red teaming',
  en.pillars.cards.map((card) => card.title).join('|'),
);
check(
  'RU controls are translated',
  ru.pillars.cards.map((card) => card.title).join('|') ===
    'AI firewall|Детерминированное исполнение|Неизменяемый журнал аудита|Автономный red teaming',
  ru.pillars.cards.map((card) => card.title).join('|'),
);
check(
  'both languages have exactly four controls',
  ru.pillars.cards.length === 4 && en.pillars.cards.length === 4,
);
check(
  'every control has one of the four visuals',
  [...ru.pillars.cards, ...en.pillars.cards].every((card) =>
    ['mask', 'schema', 'audit', 'redteam'].includes(card.visual.kind),
  ),
);
check(
  'fixed deployment keeps $10,000 setup and $2,000/mo',
  en.pricing.cards[0].price === '$10,000' &&
    en.pricing.cards[0].priceSuffix === 'setup' &&
    en.pricing.cards[0].priceNote === '+ $2,000/mo monitoring',
  `${en.pricing.cards[0].price} / ${en.pricing.cards[0].priceNote}`,
);
check(
  'RU pricing keeps the same numbers',
  ru.pricing.cards[0].price === '$10,000' && ru.pricing.cards[0].priceNote.includes('$2,000'),
  ru.pricing.cards[0].priceNote,
);
check(
  'Enterprise card is custom, not a made-up price',
  en.pricing.cards[1].price === 'Custom' && ru.pricing.cards[1].price === 'Custom',
  `${ru.pricing.cards[1].price} / ${en.pricing.cards[1].price}`,
);
check(
  'both pricing cards lead to the contact form',
  [...ru.pricing.cards, ...en.pricing.cards].every((card) => card.cta.href === '/contact'),
);
check(
  'copy avoids unsupported compliance and security guarantees',
  !/tamper-proof|WORM|SOC 2 certified|guaranteed compliance|100% secure/i.test(
    JSON.stringify({ ru, en }),
  ),
);
check(
  'hero mockup is labelled illustrative in both languages',
  en.hero.console.caption.toLowerCase().includes('illustrative') &&
    ru.hero.console.caption.toLowerCase().includes('иллюстратив'),
);
check(
  'console and audit panel share one request id',
  en.hero.console.request.meta.includes('req_01J8K4M2Q7') &&
    en.flow.audit.requestId === 'req_01J8K4M2Q7' &&
    ru.hero.console.request.meta.includes('req_01J8K4M2Q7') &&
    ru.flow.audit.requestId === 'req_01J8K4M2Q7',
);
check(
  'blocked request makes zero model calls',
  en.hero.console.decision.status === 'BLOCKED' &&
    en.hero.console.decision.model === 'model calls 0' &&
    ru.hero.console.decision.status === 'ЗАБЛОКИРОВАНО' &&
    ru.hero.console.decision.model === 'вызовов модели 0',
);
check('EN copy has no Cyrillic', !CYRILLIC.test(JSON.stringify(en)));
check('RU copy is Russian', CYRILLIC.test(JSON.stringify(ru)));
check(
  'meta titles name A.R.G.U.S. in both languages',
  ru.meta.title.includes('A.R.G.U.S.') && en.meta.title.includes('A.R.G.U.S.'),
);

/* -------------------------------- страницы -------------------------------- */

const RU_PAGE = 'app/enterprise/argus/page.tsx';
const EN_PAGE = 'app/en/enterprise/argus/page.tsx';

check(`${RU_PAGE} exists`, exists(RU_PAGE));
check(`${EN_PAGE} exists`, exists(EN_PAGE));

const ruPage = exists(RU_PAGE) ? read(RU_PAGE) : '';
const enPage = exists(EN_PAGE) ? read(EN_PAGE) : '';

check(
  'RU page declares the RU canonical and EN hreflang',
  ruPage.includes("path: '/enterprise/argus'") &&
    ruPage.includes("ru: '/enterprise/argus'") &&
    ruPage.includes("en: '/en/enterprise/argus'"),
);
check(
  'EN page declares the EN canonical and RU hreflang',
  enPage.includes("path: '/en/enterprise/argus'") &&
    enPage.includes("ru: '/enterprise/argus'") &&
    enPage.includes("en: '/en/enterprise/argus'"),
);
check(
  'both pages use the shared landing and chrome',
  [ruPage, enPage].every(
    (src) =>
      src.includes('ArgusLanding') &&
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
  'both pages are indexed product landings',
  [ruPage, enPage].every((src) => !src.includes('index: false')),
);
check(
  'the landing exposes the expected section anchors',
  read('components/argus/hero.tsx').includes('id="argus-hero-title"') &&
    read('components/argus/threat-ledger.tsx').includes('id="threat-model"') &&
    read('components/argus/control-pillars.tsx').includes('id="platform"') &&
    read('components/argus/data-path.tsx').includes('id="data-path"') &&
    read('components/argus/pricing.tsx').includes('id="pricing"'),
);
check(
  'the final CTA is a real conversion block',
  read('components/argus/landing.tsx').includes('<FinalCta') &&
    read('components/argus/final-cta.tsx').includes('copy.cta.href'),
);

/* ------------------------------ карта и меню ------------------------------ */

const sitemap = read('app/sitemap.ts');
check(
  'sitemap lists the A.R.G.U.S. pair',
  sitemap.includes("ru: '/enterprise/argus'") &&
    sitemap.includes("en: '/en/enterprise/argus'"),
);
check(
  'A.R.G.U.S. is out of the in-development registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'argus') &&
    !DEV_PAGES.some((page) => page.ru.path === '/enterprise/argus') &&
    !DEV_PAGES.some((page) => page.en.path === '/en/enterprise/argus'),
);
check(
  'argus is a light section in both languages',
  sectionMeta('/enterprise/argus').label === 'argus' &&
    sectionMeta('/en/enterprise/argus').label === 'argus' &&
    sectionMeta('/enterprise/argus').tone === 'light',
);
check(
  'locale switch goes RU ↔ EN on the same page',
  switchLocalePath('/enterprise/argus/', 'en') === '/en/enterprise/argus/' &&
    switchLocalePath('/en/enterprise/argus/', 'ru') === '/enterprise/argus/',
);

// 2026-11-10: A.R.G.U.S. снят с глобального меню вместе с услугами студии.
// Страница остаётся живой и индексируемой — на неё ведут enterprise-лендинг и
// подвал, — но в шапке её больше нет.
const navHrefs = [...barNav('ru'), ...barNav('en')]
  .flatMap((item) => [item.href, ...(item.links ?? []).map((link) => link.href)])
  .filter((href): href is string => Boolean(href));
check(
  'A.R.G.U.S. is out of the global header menu',
  !navHrefs.includes('/enterprise/argus') && !navHrefs.includes('/en/enterprise/argus'),
);
check('the A.R.G.U.S. page stays live', exists('app/enterprise/argus/page.tsx'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
