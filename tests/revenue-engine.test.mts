// «Движок выручки» (Revenue Engine): лендинг /mid-market/growth-ai-team.
//
// Контракт, который этот тест держит:
//  - заголовок и подзаголовок hero совпадают с брифом (RU и EN);
//  - структура страницы: 3 проблемы, 3 шага, 2 тарифа;
//  - цены пилота и внедрения — $5,000 и от $15,000, как в оффере Agent OS;
//  - мокап говорит про CRM, без чужого бренда интеграции;
//  - страница вышла из реестра заглушек, индексируется и попала в sitemap;
//  - в меню стоит «Бета» / "Beta", а не «Скоро» / "Coming soon".
import { existsSync, readFileSync } from 'node:fs';
import { REVENUE_COPY, revenueCopy } from '../components/mid-market/revenue-copy.ts';
import { DEV_PAGES } from '../lib/dev-pages.ts';
import { navGroups } from '../lib/header-nav.ts';
import { sectionMeta } from '../lib/sections.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const CYRILLIC = /[\u0400-\u04FF]/;

const ru = REVENUE_COPY.ru;
const en = REVENUE_COPY.en;

/* ------------------------------ словарь и оффер --------------------------- */

check('dictionary lookup returns each language', revenueCopy('ru') === ru && revenueCopy('en') === en);
check(
  'RU hero promise is exact',
  `${ru.hero.titleLead} ${ru.hero.titleRest}` === 'Замените холодные звонки автономным движком продаж.',
  `${ru.hero.titleLead} ${ru.hero.titleRest}`,
);
check(
  'EN hero promise is exact',
  `${en.hero.titleLead} ${en.hero.titleRest}` === 'Replace cold calls with an autonomous revenue engine.',
  `${en.hero.titleLead} ${en.hero.titleRest}`,
);
check(
  'RU subhead matches the brief',
  ru.hero.subtext ===
    'ИИ-команда сама квалифицирует входящие лиды, делает персонализированный фоллоу-ап и записывает только готовые к покупке встречи в календарь ваших менеджеров.',
);
check(
  'EN subhead is translated, not copied',
  en.hero.subtext.startsWith('An AI team qualifies inbound leads') && !CYRILLIC.test(en.hero.subtext),
);

check(
  'problem section has three cards in both languages',
  ru.problem.cards.length === 3 && en.problem.cards.length === 3,
);
check(
  'RU problem cards land the brief',
  ru.problem.cards.map((card) => card.title).join('|') ===
    'Менеджеры тратят время на плохие лиды|Медленный фоллоу-ап теряет сделки|Высокая стоимость привлечения',
  ru.problem.cards.map((card) => card.title).join('|'),
);
check(
  'EN problem cards are translated',
  en.problem.cards.map((card) => card.title).join('|') ===
    'Reps waste time on bad leads|Slow follow-ups lose deals|High cost per acquisition',
  en.problem.cards.map((card) => card.title).join('|'),
);

check(
  'solution section has three steps in both languages',
  ru.solution.steps.length === 3 && en.solution.steps.length === 3,
);
check(
  'RU solution steps keep the brief order',
  ru.solution.steps.map((step) => step.title).join('|') ===
    'Приём и квалификация|Персональный фоллоу-ап|Передача в CRM и календарь',
  ru.solution.steps.map((step) => step.title).join('|'),
);
check(
  'EN solution steps are translated',
  en.solution.steps.map((step) => step.title).join('|') ===
    'Capture and qualify|Personalized outreach|Handoff to CRM and calendar',
  en.solution.steps.map((step) => step.title).join('|'),
);

/* ---------------------------------- цены ---------------------------------- */

check(
  'pricing keeps the pilot and implementation prices',
  ru.pricing.plans.map((plan) => plan.price).join('|') === '$5,000|от $15,000' &&
    en.pricing.plans.map((plan) => plan.price).join('|') === '$5,000|from $15,000',
  `${ru.pricing.plans.map((plan) => plan.price).join('|')} / ${en.pricing.plans.map((plan) => plan.price).join('|')}`,
);
check(
  'pricing copy names both prices in both languages',
  `${ru.pricing.title} ${ru.pricing.lead}`.includes('$5,000') &&
    `${ru.pricing.title} ${ru.pricing.lead}`.includes('$15,000') &&
    `${en.pricing.title} ${en.pricing.lead}`.includes('$5,000') &&
    `${en.pricing.title} ${en.pricing.lead}`.includes('$15,000'),
);
check(
  'the pilot is the featured purchase',
  ru.pricing.plans[0].featured === true &&
    en.pricing.plans[0].featured === true &&
    ru.pricing.plans.filter((plan) => plan.featured).length === 1,
);
check(
  'pilots match the Agent OS price canon (data/offers.ts)',
  ru.pricing.plans[0].price === '$5,000' &&
    en.pricing.plans[0].price === '$5,000' &&
    ru.pricing.plans[1].price.startsWith('от ') &&
    en.pricing.plans[1].price.startsWith('from '),
);

/* ------------------------- CTA и иллюстративный мокап --------------------- */

check(
  'CTA labels fit the two-word interface rule',
  [
    ru.hero.cta.label,
    en.hero.cta.label,
    ...ru.pricing.plans.map((plan) => plan.cta.label),
    ...en.pricing.plans.map((plan) => plan.cta.label),
    ru.finalCta.cta.label,
    en.finalCta.cta.label,
  ].every((label) => words(label) <= 2),
);
check(
  'the pilot CTA is the hero CTA',
  ru.hero.cta.label === 'Запустить пилот' && en.hero.cta.label === 'Start pilot',
);
check(
  'mockup columns show the qualification → booking flow',
  ru.visual.columns.map((column) => column.title).join('|') === 'Квалифицирован ИИ|Встреча назначена' &&
    en.visual.columns.map((column) => column.title).join('|') === 'AI Qualified|Meeting Booked',
  `${ru.visual.columns.map((column) => column.title).join('|')} / ${en.visual.columns.map((column) => column.title).join('|')}`,
);
check(
  'mockup toast is the CRM sync notification',
  ru.visual.toast.title === 'Новая встреча синхронизирована с CRM' &&
    en.visual.toast.title === 'New meeting synced to CRM',
);
check(
  'mockup names CRM, not a third-party brand the offer does not list',
  JSON.stringify([ru.visual, en.visual]).includes('CRM') &&
    !JSON.stringify([ru.visual, en.visual]).includes('HubSpot'),
);
check(
  'mockup is labelled as an illustration, not client telemetry',
  ru.visual.caption.includes('Иллюстрация') && en.visual.caption.includes('illustration'),
);

/* --------------------- реестр заглушек, страницы и меню ------------------- */

check(
  'Revenue Engine is out of the in-development registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'growth-ai-team') &&
    !DEV_PAGES.some(
      (page) => page.ru.path === '/mid-market/growth-ai-team' || page.en.path === '/en/mid-market/growth-ai-team',
    ),
);
// Последняя заглушка тоже вышла (2026-11-04): реестр пуст, а «Скоро» больше не
// висит ни на одном пункте меню. Иначе этот файл продолжал бы требовать
// noindex от страницы, которая уже продаёт.
check('the in-development registry is empty', DEV_PAGES.length === 0, String(DEV_PAGES.length));
check(
  'no mid-market menu item still promises a placeholder',
  !navGroups('ru')[1].links.some((link) => link.badge === 'Скоро') &&
    !navGroups('en')[1].links.some((link) => link.badge === 'Coming soon'),
);

const PAGES: Array<{ file: string; lang: 'ru' | 'en'; path: string }> = [
  { file: 'app/mid-market/growth-ai-team/page.tsx', lang: 'ru', path: '/mid-market/growth-ai-team' },
  { file: 'app/en/mid-market/growth-ai-team/page.tsx', lang: 'en', path: '/en/mid-market/growth-ai-team' },
];
for (const { file, lang, path } of PAGES) {
  check(`${file} exists`, exists(file));
  const src = exists(file) ? read(file) : '';
  check(`${file} renders the new landing`, src.includes('RevenueLanding'));
  check(`${file} keeps the shared header and footer`, src.includes('<SiteHeader') && src.includes('SiteFooter'));
  check(`${file} passes its language down`, src.includes(`lang="${lang}"`));
  check(
    `${file} uses buildMetadata with ru/en hreflang`,
    /buildMetadata\s*\(/.test(src) &&
      /languages\s*:\s*\{[^}]*\bru\s*:/.test(src) &&
      /languages\s*:\s*\{[^}]*\ben\s*:/.test(src),
  );
  check(`${file} declares the right canonical path`, src.includes(`path: '${path}'`), path);
  // Главная регрессия этого перехода: страница стала публичной, но осталась
  // noindex. Тест реестра перестаёт её проверять, как только запись удалена.
  check(`${file} is indexable, not a noindex placeholder`, !src.includes('index: false'));
}

const sitemapSrc = read('app/sitemap.ts');
check(
  'sitemap lists the landing as a RU ↔ EN pair',
  sitemapSrc.includes("ru: '/mid-market/growth-ai-team'") &&
    sitemapSrc.includes("en: '/en/mid-market/growth-ai-team'"),
);

const ruGroups = navGroups('ru');
const enGroups = navGroups('en');
check(
  'RU menu keeps the label and shows the new Beta status',
  ruGroups[1].links.some(
    (link) => link.href === '/mid-market/growth-ai-team' && link.label === 'Движок выручки' && link.badge === 'Бета',
  ),
  String(ruGroups[1].links.find((link) => link.href === '/mid-market/growth-ai-team')?.badge),
);
check(
  'EN menu keeps the label and shows the new Beta status',
  enGroups[1].links.some(
    (link) => link.href === '/en/mid-market/growth-ai-team' && link.label === 'Revenue Engine' && link.badge === 'Beta',
  ),
  String(enGroups[1].links.find((link) => link.href === '/en/mid-market/growth-ai-team')?.badge),
);
check(
  'the page keeps the mid-market section in the logo',
  sectionMeta('/mid-market/growth-ai-team').label === 'mid-market' &&
    sectionMeta('/en/mid-market/growth-ai-team').label === 'mid-market' &&
    sectionMeta('/mid-market/growth-ai-team').tone === 'light',
);
check(
  'the EN twin mirrors the RU path',
  PAGES[1].path === `/en${PAGES[0].path}`,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
