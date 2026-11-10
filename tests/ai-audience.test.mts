// AI Audience: продуктовая страница, тарифная лестница и точки входа в навигации.
//
// Контракт, который этот тест держит:
//  - SMB-тариф бесплатный и не является trial: фиксированные лимиты из брифа;
//  - Pro — разовый аудит за $500; у Enterprise выдуманных цен нет — «По запросу»;
//  - страница индексируется, у неё есть EN-двойник и hreflang;
//  - продукт стоит в колонке SMB меню под подписью «ИИ-аудит», но не в «Компании»;
//    с 2026-11-05 средний и крупный сегменты входят через «ИИ-консалтинг»;
//  - шапка на /ai-audience ведёт в бесплатный старт /register.
import { existsSync, readFileSync } from 'node:fs';
import { AI_AUDIENCE, aiAudienceCopy } from '../data/ai-audience.ts';
import { barNav, ctaFor } from '../lib/header-nav.ts';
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

/* ------------------------------ словарь и тарифы --------------------------- */

const ru = AI_AUDIENCE.ru;
const en = AI_AUDIENCE.en;
const planIds = (copy: typeof ru) => copy.pricing.plans.map((plan) => plan.id).join(',');

check('RU has exactly three AI Audience plans', ru.pricing.plans.length === 3);
check('EN has exactly three AI Audience plans', en.pricing.plans.length === 3);
check(
  'plan ids are free / pro / enterprise',
  planIds(ru) === 'free,pro,enterprise' && planIds(en) === 'free,pro,enterprise',
  planIds(ru),
);
check(
  'RU and EN plans describe the same products',
  ru.pricing.plans.every((plan, index) => {
    const twin = en.pricing.plans[index];
    return twin && twin.id === plan.id && twin.name === plan.name;
  }),
);

const ruFree = ru.pricing.plans.find((plan) => plan.id === 'free');
const enFree = en.pricing.plans.find((plan) => plan.id === 'free');
const ruPaid = ru.pricing.plans.filter((plan) => plan.id !== 'free');
const enPaid = en.pricing.plans.filter((plan) => plan.id !== 'free');
const ruPro = ru.pricing.plans.find((plan) => plan.id === 'pro');
const enPro = en.pricing.plans.find((plan) => plan.id === 'pro');
const ruEnterprise = ru.pricing.plans.find((plan) => plan.id === 'enterprise');
const enEnterprise = en.pricing.plans.find((plan) => plan.id === 'enterprise');

check(
  'SMB tier is free, not a trial',
  ruFree?.price === 'Бесплатно' && enFree?.price === 'Free',
  `${ruFree?.price} / ${enFree?.price}`,
);
check(
  'SMB price is marked as forever',
  ruFree?.priceNote === 'Навсегда' && enFree?.priceNote === 'Forever',
  `${ruFree?.priceNote} / ${enFree?.priceNote}`,
);
check(
  'SMB tier keeps the agreed limits',
  ['1 проект', '1 пользователь', '3 сегмента', '500 профилей в месяц'].every((limit) =>
    ruFree?.features.includes(limit),
  ) &&
    ['1 project', '1 user', '3 segments', '500 profiles per month'].every((limit) =>
      enFree?.features.includes(limit),
    ),
  ruFree?.features.join(' | ') ?? '',
);
check(
  'SMB CTA starts the free account',
  ruFree?.cta === 'Начать бесплатно' && ruFree?.href === '/register' &&
    enFree?.cta === 'Start free' && enFree?.href === '/register',
  `${ruFree?.href} / ${enFree?.href}`,
);
check(
  'Pro is a fixed $500 one-time audit',
  ruPro?.price === '$500' &&
    enPro?.price === '$500' &&
    ruPro?.priceNote === 'Разово' &&
    enPro?.priceNote === 'One-time',
  `${ruPro?.price} ${ruPro?.priceNote} / ${enPro?.price} ${enPro?.priceNote}`,
);
check(
  'Pro sells four checkable deliverables',
  (ruPro?.features.length ?? 0) >= 4 && (enPro?.features.length ?? 0) >= 4,
  `${ruPro?.features.length} / ${enPro?.features.length}`,
);
check(
  'paid tiers sell through the contact form',
  ruPaid.every((plan) => plan.href === '/contact') &&
    enPaid.every((plan) => plan.href === '/contact'),
  ruPaid.map((plan) => plan.href).join(' | '),
);
check(
  'Enterprise is quoted on request without a published figure',
  ruEnterprise?.price === 'По запросу' &&
    enEnterprise?.price === 'On request' &&
    [ruEnterprise, enEnterprise].every((plan) => plan !== undefined && !/\d/.test(plan.price)),
  `${ruEnterprise?.price} / ${enEnterprise?.price}`,
);

/* ------------------------------- языки и копия ---------------------------- */

check(
  'EN copy has no Cyrillic',
  !CYRILLIC.test(JSON.stringify(en)),
  (JSON.stringify(en).match(CYRILLIC) ?? [''])[0],
);
check(
  'RU copy is Russian',
  CYRILLIC.test(JSON.stringify(ru)),
);
check(
  'meta titles name the product in both languages',
  ru.meta.title.includes('AI Audience') && en.meta.title.includes('AI Audience'),
);
check(
  'all three plans are visible on the page',
  [ru, en].every((copy) => copy.pricing.plans.every((plan) => plan.features.length >= 4)),
);

/* -------------------------------- страницы -------------------------------- */

const RU_PAGE = 'app/ai-audience/page.tsx';
const EN_PAGE = 'app/en/ai-audience/page.tsx';

check(`${RU_PAGE} exists`, exists(RU_PAGE));
check(`${EN_PAGE} exists`, exists(EN_PAGE));

const ruPage = exists(RU_PAGE) ? read(RU_PAGE) : '';
const enPage = exists(EN_PAGE) ? read(EN_PAGE) : '';
check(
  'RU page declares the RU canonical and EN hreflang',
  ruPage.includes("path: '/ai-audience'") &&
    ruPage.includes("ru: '/ai-audience'") &&
    ruPage.includes("en: '/en/ai-audience'"),
);
check(
  'EN page declares the EN canonical and RU hreflang',
  enPage.includes("path: '/en/ai-audience'") &&
    enPage.includes("ru: '/ai-audience'") &&
    enPage.includes("en: '/en/ai-audience'"),
);
check(
  'both pages use the shared landing and chrome',
  [ruPage, enPage].every(
    (src) =>
      src.includes('AiAudienceLanding') &&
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
  'both pages are noindex until the paid tiers have a backend',
  [ruPage, enPage].every((src) => src.includes('index: false')),
);
check(
  'the page has the expected section anchors',
  ['id="features"', 'id="pricing"', 'id="faq"'].every((id) =>
    read('components/ai-audience/landing.tsx').includes(id),
  ),
);

/* ------------------------------ карта и локаль ---------------------------- */

const sitemap = read('app/sitemap.ts');
check(
  'sitemap lists the AI Audience pair',
  sitemap.includes("ru: '/ai-audience'") && sitemap.includes("en: '/en/ai-audience'"),
);
check(
  'ai-audience is a light section in both languages',
  sectionMeta('/ai-audience').label === 'ai-audience' &&
    sectionMeta('/en/ai-audience').label === 'ai-audience' &&
    sectionMeta('/ai-audience').tone === 'light',
);
check(
  'locale switch goes RU ↔ EN on the same page',
  switchLocalePath('/ai-audience/', 'en') === '/en/ai-audience/' &&
    switchLocalePath('/en/ai-audience/', 'ru') === '/ai-audience/',
);

/* ------------------------------- навигация -------------------------------- */

// 2026-11-10: ИИ-аудит снят с глобального меню. AI Audience — продукт с
// бесплатным тарифом, но шапка его больше не продаёт: она ведёт в каталог и
// в проверку сайта. Подвал с 2026-11-10 зеркалит шапку (три колонки), поэтому
// продукт держится живым индексируемой страницей и прямыми ссылками, а не
// строкой в футере.
const navRu = barNav('ru');
const navEn = barNav('en');
const navHrefs = (items: ReturnType<typeof barNav>) =>
  items.flatMap((item) => item.links ?? []).map((link) => link.href);

check(
  'AI Audience is out of the global header menu',
  !navHrefs(navRu).includes('/ai-audience') && !navHrefs(navEn).includes('/en/ai-audience'),
);
check(
  'AI Audience stays a live, indexed page',
  exists('app/ai-audience/page.tsx') && read('app/sitemap.ts').includes("ru: '/ai-audience'"),
);
check(
  'the work tracks are out of both menus',
  !navHrefs(navRu).some((href) => ['/audit', '/design', '/web'].includes(href)) &&
    !navHrefs(navEn).includes('/en/web'),
);
check(
  'work pages are still live',
  ['app/audit/page.tsx', 'app/design/page.tsx', 'app/web/page.tsx'].every(exists),
);

/* ---------------------------------- CTA ------------------------------------ */

// Кнопка шапки одна на весь сайт: бесплатный сканер /ai-search. Бесплатный
// старт AI Audience остаётся на самой странице, а не в хроме.
const ruCta = ctaFor('/ai-audience', 'ru');
const enCta = ctaFor('/en/ai-audience', 'en');
check(
  'RU header CTA opens the site checker',
  ruCta.label === 'Проверить сайт' && ruCta.href === '/ai-search',
);
check(
  'EN header CTA opens the site checker',
  enCta.label === 'Check site' && enCta.href === '/en/ai-search',
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
