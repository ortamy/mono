// Коммерческие отраслевые лендинги (/for-dental, /for-legal, /for-hotels) и
// разделение «Песочница / Коммерция» 2026-11-05.
//
// Почему отдельный тест: офферы живут в data/industry-offers.ts, страницы — в
// трёх папках app/for-*, а плашка на демо — в components/demo. Рассинхронизация
// между ними не видна глазами: можно продать стоматологии цену отеля или
// оставить в подвале ссылку на демо вместо лендинга. Тест держит три вещи:
//   1. копирайт и цены из брифа заказчика;
//   2. навигацию: «Отрасли» ведут на /for-*, «Демо-сайты» — на /demo;
//   3. плашку на каждом демо-сайте с правильным адресом лендинга.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { INDUSTRY_OFFERS, industryOffer, type IndustryFaqItem } from '../data/industry-offers.ts';
import { demoUpsellHref, DEMO_UPSELL_FALLBACK } from '../lib/demo-upsell.ts';
import { industryLinks, navGroups } from '../lib/header-nav.ts';
import { sectionMeta } from '../lib/sections.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/* ------------------------- 1. копирайт и цены ----------------------------- */

check('three industry offers', INDUSTRY_OFFERS.length === 3, String(INDUSTRY_OFFERS.length));
check(
  'offers are dental, legal and hotels',
  INDUSTRY_OFFERS.map((offer) => offer.slug).join(',') === 'dental,legal,hotels',
  INDUSTRY_OFFERS.map((offer) => offer.slug).join(','),
);

const EXPECTED = {
  dental: {
    path: '/for-dental',
    plan: 'dental',
    title: 'Перестаньте терять пациентов ночью',
    setup: '$1,000',
    monthly: '$300/мес',
  },
  legal: {
    path: '/for-legal',
    plan: 'legal',
    title: 'Ваш AI-помощник по квалификации клиентов',
    setup: '$1,500',
    monthly: '$500/мес',
  },
  hotels: {
    path: '/for-hotels',
    plan: 'hotel',
    title: 'Автоматизируйте бронирования и ответы гостям',
    setup: '$1,000',
    monthly: '$300/мес',
  },
} as const;

for (const [slug, expected] of Object.entries(EXPECTED)) {
  const offer = industryOffer(slug as keyof typeof EXPECTED);
  check(`${slug} canonical path`, offer.path === expected.path, offer.path);
  check(`${slug} H1 is the approved headline`, offer.hero.title === expected.title, offer.hero.title);
  check(
    `${slug} CTA leads to /contact with the plan`,
    offer.cta.label === 'Внедрить' && offer.cta.href === `/contact?plan=${expected.plan}`,
    `${offer.cta.label} → ${offer.cta.href}`,
  );
  check(
    `${slug} prices are setup + subscription`,
    offer.pricing.setup === expected.setup && offer.pricing.monthly === expected.monthly,
    `${offer.pricing.setup} + ${offer.pricing.monthly}`,
  );
  check(
    `${slug} FAQ answers objections`,
    offer.faq.length >= 5 && offer.faq.every((item: IndustryFaqItem) => item.q.length > 5 && item.a.length > 40),
    `${offer.faq.length}`,
  );
}

// Бриф заказчика дословно: подзаголовки — часть оффера, а не украшение.
check(
  'dental subtitle keeps the 5-second promise',
  industryOffer('dental').hero.lead.includes('за 5 секунд') &&
    industryOffer('dental').hero.lead.includes('24/7'),
);
check(
  'legal subtitle names the paralegal and the summary',
  industryOffer('legal').hero.lead.includes('паралегал') &&
    industryOffer('legal').hero.lead.includes('резюме'),
);
check(
  'hotels subtitle covers rooms, prices and transfer',
  ['номерах', 'ценах', 'трансфере'].every((word) => industryOffer('hotels').hero.lead.includes(word)),
);

/* --------------------------- 2. страницы и SEO ---------------------------- */

for (const [slug, expected] of Object.entries(EXPECTED)) {
  const file = `app${expected.path}/page.tsx`;
  const source = read(file);
  check(`${file} renders the shared landing`, source.includes('IndustryLanding') && source.includes(`industryOffer('${slug}')`));
  check(`${file} has metadata and FAQ JSON-LD`, source.includes('buildMetadata') && source.includes('FaqJsonLd'));
  check(`${file} keeps the common chrome`, source.includes('SiteHeader') && source.includes('SiteFooter'));
}

const sitemap = read('app/sitemap.ts');
const sections = read('lib/sections.ts');
for (const expected of Object.values(EXPECTED)) {
  check(`sitemap lists ${expected.path}`, sitemap.includes(`canonicalPageUrl('${expected.path}')`));
  check(`section registry knows ${expected.path}`, sections.includes(`'${expected.path}'`));
  check(
    `section label for ${expected.path} is the industry`,
    sectionMeta(expected.path).label === expected.path.replace('/for-', '') &&
      sectionMeta(expected.path).tone === 'light',
    String(sectionMeta(expected.path).label),
  );
}

/* --------------------------- 3. навигация --------------------------------- */

// Header: полоса «Отрасли» — отдельный экспорт, потому что колонки меню
// остаются по размеру бизнеса (четыре группы — контракт tests/site-header).
check('menu still has four business-size groups', navGroups('ru').length === 4, String(navGroups('ru').length));
const industriesRu = industryLinks('ru');
const industriesEn = industryLinks('en');
check(
  'header industries lead to the commercial landings',
  industriesRu.map((link) => link.href).join(',') === '/for-dental,/for-hotels,/for-legal,/demo',
  industriesRu.map((link) => link.href).join(','),
);
check(
  'header industries keep a separate demo link',
  industriesRu.some((link) => link.label === 'Демо-сайты' && link.href === '/demo'),
);
check(
  'header industries have EN labels on the same landings',
  industriesEn.length === 4 && industriesEn[0].href === '/for-dental' && industriesEn[3].href === '/demo',
);
check(
  'site menu renders the industries strip',
  read('components/site-menu.tsx').includes('industryLinks') &&
    read('components/site-menu.tsx').includes('copy.industries'),
);

// Footer: колонка «Отрасли» больше не выдаёт демо за оффер. Проверяем текст
// колонки, а не весь файл: иначе строка в другом месте подвала скроет регресс.
const footer = read('components/site-footer.tsx');
const footerColumn = (title: string) => {
  const start = footer.indexOf(`title: '${title}'`);
  if (start === -1) return '';
  const next = footer.indexOf("title: '", start + 1);
  return footer.slice(start, next === -1 ? undefined : next);
};
for (const title of ['Отрасли', 'Industries']) {
  const block = footerColumn(title);
  check(
    `footer ${title} links the three commercial landings`,
    ['/for-dental', '/for-hotels', '/for-legal'].every((href) => block.includes(`href: '${href}'`)),
  );
  check(`footer ${title} keeps the demo hub`, block.includes("href: '/demo/'"));
  check(
    `footer ${title} does not pass demos off as offers`,
    !block.includes('/demo/dental-house') && !block.includes('/demo/hotel/') && !block.includes('/demo/legal'),
  );
}

/* ------------------------ 4. плашка на демо-сайтах ------------------------ */

const banner = read('components/demo/demo-upsell-banner.tsx');
check(
  'upsell banner uses the approved wording',
  banner.includes('Вам нужен такой же ИИ-сотрудник?') && banner.includes('Узнать подробнее'),
);
check(
  'upsell banner is a link to a commercial landing',
  banner.includes('<Link') && banner.includes('href={href}'),
);

check('dental demo leads to /for-dental', demoUpsellHref('dental-house') === '/for-dental', demoUpsellHref('dental-house'));
check('hotel demo leads to /for-hotels', demoUpsellHref('hotel') === '/for-hotels', demoUpsellHref('hotel'));
check('hotel-support demo leads to /for-hotels', demoUpsellHref('hotel-support') === '/for-hotels');
check('legal demo leads to /for-legal', demoUpsellHref('legal') === '/for-legal', demoUpsellHref('legal'));
check(
  'demoless niches fall back to the agents landing',
  demoUpsellHref('restaurant') === DEMO_UPSELL_FALLBACK &&
    demoUpsellHref('beauty') === DEMO_UPSELL_FALLBACK &&
    demoUpsellHref('unknown') === DEMO_UPSELL_FALLBACK,
  demoUpsellHref('restaurant'),
);

const DEMO_PAGES: Array<[string, string]> = [
  ['app/demo/dental-house/dental-house-demo.tsx', "demoUpsellHref('dental-house')"],
  ['app/demo/hotel/page.tsx', "demoUpsellHref('hotel')"],
  ['app/demo/hotel-support/page.tsx', "demoUpsellHref('hotel-support')"],
  ['app/demo/restaurant/page.tsx', "demoUpsellHref('restaurant')"],
  ['app/demo/beauty/page.tsx', "demoUpsellHref('beauty')"],
  ['app/demo/auto/page.tsx', "demoUpsellHref('auto')"],
  ['app/demo/winery/page.tsx', "demoUpsellHref('winery')"],
  ['app/demo/kitchen-shop/page.tsx', "demoUpsellHref('kitchen-shop')"],
];
for (const [file, call] of DEMO_PAGES) {
  const source = read(file);
  check(
    `${file} renders the upsell banner`,
    source.includes('DemoUpsellBanner') && source.includes(`href={${call}}`),
  );
}
const nicheTemplate = read('app/demo/[niche]/page.tsx');
check(
  'niche template resolves the landing from the slug',
  nicheTemplate.includes('DemoUpsellBanner') && nicheTemplate.includes('demoUpsellHref(niche)'),
);
// Демо-хаб — витрина, а не демо-сайт: плашки на нём быть не должно.
check('demo hub has no upsell banner', !read('app/demo/page.tsx').includes('DemoUpsellBanner'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
