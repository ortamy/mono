// Партнёрская программа: три high-ticket уровня, калькулятор, «Лестница» и
// паритет RU/EN.
//
// Тест держит то, что легко сломать правкой текста или тарифа:
//  - сетка ставок (20% / 15% / 10%) и выплаты ($200 / $60 / $750 / $10,000)
//    считаются из цены, а не вписаны руками;
//  - сравнение «3 Client Flow vs 1 Agent OS vs 1 Custom Architecture» сходится
//    с конфигом;
//  - английская копия английская, без штампов и без кириллицы;
//  - обе страницы собраны из общего лендинга, /en/partners существует, шапка и
//    подвал с lang="en" на месте;
//  - старые SaaS-тарифы ($49/$99/$199, Starter/Growth/Premium) не вернулись;
//  - локаль, sitemap, подвал и docs знают про новую пару.
import { existsSync, readFileSync } from 'node:fs';

import {
  CLIENT_FLOW_PER_CLIENT_YEAR_ONE,
  PARTNER_COMPARISON,
  PARTNER_TRACKS,
  formatTierPrice,
  formatTierPriceWithPeriod,
  formatUsd,
  periodLabel,
} from '../lib/partner-tiers.ts';
import { PARTNER_COPY } from '../components/partners/partner-copy.ts';
import { switchLocalePath } from '../lib/locale.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

const CYRILLIC = /[\u0400-\u04FF]/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const EN_BUZZWORDS = ['seamless', 'cutting-edge', 'empower', 'leverage'];
const words = (value: string) => value.trim().split(/\s+/).length;

/** Все строковые значения языковой копии: в английской кириллицы быть не должно. */
function cyrillicIn(value: unknown, key = '$'): string | null {
  if (typeof value === 'string') {
    if (CYRILLIC.test(value)) return `${key}: ${value.slice(0, 60)}`;
    return null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const found = cyrillicIn(value[index], `${key}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) {
      const found = cyrillicIn(child, `${key}.${childKey}`);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Форма словаря без значений: одинаковые ключи и длины массивов в RU и EN.
 * Так перевод не может «потерять» пункт правил или вопрос FAQ.
 */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, shape(child)]));
  }
  return typeof value;
}

const ru = PARTNER_COPY.ru;
const en = PARTNER_COPY.en;

/* --------------------------- 1. Сетка ставок ------------------------------ */

check('program has exactly three tracks', PARTNER_TRACKS.length === 3, String(PARTNER_TRACKS.length));
check(
  'tracks are the ladder: Client Flow, Agent OS, Custom Architecture',
  PARTNER_TRACKS.map((track) => track.id).join(',') === 'clientflow,agentos,enterprise',
  PARTNER_TRACKS.map((track) => track.id).join(','),
);
check(
  'tab labels fit the two-word button limit',
  PARTNER_TRACKS.every((track) => words(track.label) <= 2),
  PARTNER_TRACKS.map((track) => track.label).join(' / '),
);

const clientFlow = PARTNER_TRACKS[0];
const agentOs = PARTNER_TRACKS[1];
const enterprise = PARTNER_TRACKS[2];

check('Client Flow keeps setup and subscription', clientFlow.tiers.length === 2);
check('Client Flow setup: $1,000 × 20% = $200', clientFlow.tiers[0].price === 1000 && clientFlow.tiers[0].rate === 20 && clientFlow.tiers[0].payout === 200);
check('Client Flow subscription: $300/mo × 20% = $60/mo', clientFlow.tiers[1].price === 300 && clientFlow.tiers[1].rate === 20 && clientFlow.tiers[1].payout === 60);
check('Client Flow subscription is monthly on both sides', clientFlow.tiers[1].pricePeriod === 'monthly' && clientFlow.tiers[1].payoutPeriod === 'monthly');
check('Client Flow setup is one-time', clientFlow.tiers[0].payoutPeriod === 'one-time');
check('Agent OS is one pilot at $5,000 × 15% = $750', agentOs.tiers.length === 1 && agentOs.tiers[0].price === 5000 && agentOs.tiers[0].rate === 15 && agentOs.tiers[0].payout === 750);
check('Custom Architecture is $100,000 × 10% = $10,000', enterprise.tiers.length === 1 && enterprise.tiers[0].price === 100000 && enterprise.tiers[0].rate === 10 && enterprise.tiers[0].payout === 10000);

const everyTier = PARTNER_TRACKS.flatMap((track) => track.tiers);
check(
  'every payout is computed from price and rate',
  everyTier.every((item) => item.payout === Math.round(item.price * item.rate) / 100),
);

/* ------------------------ 2. Старые тарифы удалены ------------------------ */

const dataSource = read('lib/partner-tiers.ts');
const copySource = read('components/partners/partner-copy.ts');
const landingSource = read('components/partners/partner-landing.tsx');
const calculatorSource = read('components/partners/commission-calculator.tsx');
const formSource = read('components/partners/partner-register-form.tsx');
const combined = [dataSource, copySource, landingSource, calculatorSource, formSource].join('\n');

const LEGACY_TIER = /\b(Starter|Growth|Premium|Discovery|Implementation|Retainer)\b/;
check('old SaaS tiers are gone from the data', !LEGACY_TIER.test(dataSource), dataSource.match(LEGACY_TIER)?.[0] ?? '');
check('old SaaS tiers are gone from the copy and UI', !LEGACY_TIER.test(combined), combined.match(LEGACY_TIER)?.[0] ?? '');
check('old widget prices are gone', !/\$49\b|\$99\b|\$199\b/.test(combined));
check('old 20–30% range is gone', !/20[–-]30\s*%/.test(combined));
check('retainer is not advertised', !/10%\s*с\s*ретейнера/i.test(combined) && !/retainer\s*—/i.test(combined));

/* --------------------------- 3. «Лестница» -------------------------------- */

check('Client Flow pays $920 per client in year one', CLIENT_FLOW_PER_CLIENT_YEAR_ONE === 920, String(CLIENT_FLOW_PER_CLIENT_YEAR_ONE));
check('comparison: 3 Client Flows = $2,760', PARTNER_COMPARISON.clientFlows.total === 2760, String(PARTNER_COMPARISON.clientFlows.total));
check('comparison: setup total = $600', PARTNER_COMPARISON.clientFlows.setupTotal === 600, String(PARTNER_COMPARISON.clientFlows.setupTotal));
check('comparison: monthly total = $180/mo', PARTNER_COMPARISON.clientFlows.monthlyTotal === 180, String(PARTNER_COMPARISON.clientFlows.monthlyTotal));
check('comparison: 1 Agent OS pilot = $750', PARTNER_COMPARISON.agentOs.payout === 750, String(PARTNER_COMPARISON.agentOs.payout));
check('comparison: 1 Custom Architecture = $10,000', PARTNER_COMPARISON.enterprise.payout === 10000, String(PARTNER_COMPARISON.enterprise.payout));
check('3 Client Flows beat the pilot by $2,010 in year one', PARTNER_COMPARISON.clientFlowsBeatAgentOs === 2010, String(PARTNER_COMPARISON.clientFlowsBeatAgentOs));
check('Enterprise = 13.3 pilots', Math.abs(PARTNER_COMPARISON.enterpriseVsAgentOs - 10000 / 750) < 1e-9);
check('Enterprise = 10.9 Client Flow clients (year one)', Math.abs(PARTNER_COMPARISON.enterpriseVsClientFlowClients - 10000 / 920) < 1e-9);
check('one Client Flow reaches the pilot payout in 10 months', PARTNER_COMPARISON.agentOsBreakEvenMonths === 10, String(PARTNER_COMPARISON.agentOsBreakEvenMonths));

for (const lang of ['ru', 'en'] as const) {
  const rows = PARTNER_COPY[lang].ladder.rows;
  check(`${lang}: ladder renders three rows`, rows.length === 3, String(rows.length));
  check(`${lang}: ladder order is Client Flows → Agent OS → Enterprise`, rows.map((row) => row.id).join(',') === 'clientflows,agentos,enterprise');
  check(`${lang}: ladder amounts are $2,760, $750, $10,000`, rows[0].amount === '$2,760' && rows[1].amount === '$750' && rows[2].amount === '$10,000', rows.map((row) => row.amount).join(' '));
  check(`${lang}: the Enterprise row is the highlighted one`, rows.filter((row) => row.highlight).length === 1 && rows[2].highlight === true);
  check(`${lang}: bars stay within 100%`, rows.every((row) => row.ratio > 0 && row.ratio <= 1));
  check(`${lang}: Enterprise bar is full width`, rows[2].ratio === 1);
  check(`${lang}: Agent OS bar is exactly 7.5%`, Math.abs(rows[1].ratio - 0.075) < 1e-9, String(rows[1].ratio));
}

check(
  'RU math note shows the exact arithmetic',
  ru.ladder.mathNote.includes('3 × ($200 + 12 × $60) = $2,760') &&
    ru.ladder.mathNote.includes('$5,000 × 15% = $750') &&
    ru.ladder.mathNote.includes('$100,000 × 10% = $10,000'),
  ru.ladder.mathNote,
);
check(
  'EN math note shows the exact arithmetic',
  en.ladder.mathNote.includes('3 × ($200 + 12 × $60) = $2,760') &&
    en.ladder.mathNote.includes('$5,000 × 15% = $750') &&
    en.ladder.mathNote.includes('$100,000 × 10% = $10,000'),
  en.ladder.mathNote,
);
check('RU footer names 10,9 Client Flows and 13,3 pilots', ru.ladder.footer.includes('10,9') && ru.ladder.footer.includes('13,3'), ru.ladder.footer);
check('EN footer names 10.9 Client Flows and 13.3 pilots', en.ladder.footer.includes('10.9') && en.ladder.footer.includes('13.3'), en.ladder.footer);
check(
  'ladder copy keeps the entry-point idea for Agent OS',
  ru.ladder.entryNote.includes('не вершина лестницы') && en.ladder.entryNote.includes('not the top of the ladder'),
);

/* ----------------------- 4. Форматирование сумм --------------------------- */

check('formatUsd groups thousands', formatUsd(10000) === '$10,000' && formatUsd(1320) === '$1,320' && formatUsd(440) === '$440');
check('formatTierPrice compacts contracts', formatTierPrice({ price: 100 }) === '$100' && formatTierPrice({ price: 5000 }) === '$5k' && formatTierPrice({ price: 100000 }) === '$100k');
check('RU period label is /мес and разово', periodLabel('monthly', 'ru') === '/мес' && periodLabel('one-time', 'ru') === 'разово');
check('EN period label is /mo and one-time', periodLabel('monthly', 'en') === '/mo' && periodLabel('one-time', 'en') === 'one-time');
check('price with period is localised', formatTierPriceWithPeriod(agentOs.tiers[0], 'en') === '$5k' && formatTierPriceWithPeriod(clientFlow.tiers[1], 'en') === '$300/mo' && formatTierPriceWithPeriod(clientFlow.tiers[1], 'ru') === '$300/мес');

/* ------------------------ 5. Копирайт и паритет --------------------------- */

check('RU and EN copy have the same shape', JSON.stringify(shape(ru)) === JSON.stringify(shape(en)));
check('RU copy is Russian', cyrillicIn(ru) !== null);
check('EN copy has no Cyrillic', cyrillicIn(en) === null, cyrillicIn(en) ?? '');

const enJson = JSON.stringify(en).toLowerCase();
check('EN copy has no banned buzzwords', EN_BUZZWORDS.every((word) => !enJson.includes(word)), EN_BUZZWORDS.filter((word) => enJson.includes(word)).join(', '));
check('EN copy has no emoji', !EMOJI.test(JSON.stringify(en)));
check('RU copy has no emoji', !EMOJI.test(JSON.stringify(ru)));
check(
  'hero CTA fits the two-word limit in both languages',
  words(ru.hero.primaryCta) <= 2 && words(en.hero.primaryCta) <= 2 && words(ru.hero.secondaryCta) <= 2 && words(en.hero.secondaryCta) <= 2,
  `${ru.hero.primaryCta} / ${en.hero.primaryCta}`,
);
check(
  'register submit fits the two-word limit in both languages',
  words(ru.register.submit) <= 2 && words(en.register.submit) <= 2,
  `${ru.register.submit} / ${en.register.submit}`,
);
check(
  'RU hero sells systems, not widgets',
  ru.hero.title.includes('AI-системы') && ru.hero.title.includes('а не виджеты'),
  ru.hero.title,
);
check('EN hero sells systems, not widgets', en.hero.title.includes('AI systems') && en.hero.title.includes('not widgets'), en.hero.title);
check(
  'RU copy targets agencies and consultants',
  ru.audience.items.map((item) => item.title).join(' ') === 'Веб-агентствам Консультантам Интеграторам',
  ru.audience.items.map((item) => item.title).join(' '),
);
check(
  'EN copy targets agencies and consultants',
  en.audience.items.map((item) => item.title).join(' ') === 'Web agencies Consultants Integrators',
  en.audience.items.map((item) => item.title).join(' '),
);
check(
  'both languages carry the new numbers in copy',
  [ru, en].every((copy) => {
    const json = JSON.stringify(copy);
    return json.includes('$200') && json.includes('$60') && json.includes('$750') && json.includes('$10,000') && json.includes('$2,760');
  }),
);
check(
  'rates appear in both hero bullet lists',
  ru.hero.bullets.join(' ').includes('20% с Client Flow') && en.hero.bullets.join(' ').includes('20% on Client Flow'),
);

/* -------------------------- 6. Страницы и UI ------------------------------ */

check('RU page exists', exists('app/partners/page.tsx'));
check('EN page exists', exists('app/en/partners/page.tsx'));
check('shared landing exists', exists('components/partners/partner-landing.tsx'));
check('shared copy exists', exists('components/partners/partner-copy.ts'));

const ruPage = read('app/partners/page.tsx');
const enPage = read('app/en/partners/page.tsx');
check('RU page renders the shared landing', ruPage.includes('<PartnerLanding lang="ru" />'));
check('EN page renders the shared landing', enPage.includes('<PartnerLanding lang="en" />'));
check(
  'both pages declare the ru/en hreflang pair',
  [ruPage, enPage].every((source) => /languages\s*:\s*\{[^}]*\bru\s*:\s*['"]\/partners['"]/.test(source) && /[^}]*\ben\s*:\s*['"]\/en\/partners['"]/.test(source)),
);
check('EN page keeps the shared header', enPage.includes('<SiteHeader'));
check('EN page keeps the English footer', enPage.includes('<SiteFooter lang="en"'));
check('EN page wraps the body in lang="en"', /\blang="en"/.test(enPage));
check('EN page declares an /en canonical path', /path\s*:\s*'\/en\/partners'/.test(enPage));
check(
  'landing owns the main landmark and the join anchor',
  landingSource.includes('id="main-content"') && landingSource.includes('id="join"'),
);
check(
  'landing passes the locale to the client components',
  landingSource.includes('<CommissionCalculator lang={lang} />') && landingSource.includes('<PartnerRegisterForm lang={lang} />'),
);

const calculatorTracks = PARTNER_TRACKS.map((track) => track.id);
check(
  'calculator renders every track from the config',
  calculatorSource.includes('PARTNER_TRACKS.map') && calculatorTracks.every((id) => calculatorSource.includes(id)),
);
check(
  'calculator covers all locales through the copy dictionary',
  calculatorSource.includes('PARTNER_COPY[lang]') && calculatorSource.includes('periodLabel'),
);
check(
  'register form is localised through the copy dictionary',
  formSource.includes('PARTNER_COPY[lang].register') && !formSource.includes('Стать партнёром'),
);

/* ------------------------- 7. Токены и темы (RULES) ----------------------- */

for (const [name, source] of [
  ['landing', landingSource],
  ['calculator', calculatorSource],
  ['pages', ruPage + enPage],
] as Array<[string, string]>) {
  check(`${name}: no HEX colours`, !/#[0-9a-fA-F]{3,8}/.test(source));
  check(`${name}: no dark: classes`, !source.includes('dark:'));
  check(`${name}: no text-white on ink`, !source.includes('text-white'));
}

/* --------------------- 8. Навигация, локаль, sitemap ---------------------- */

check('locale switch keeps /partners on the English twin', switchLocalePath('/partners/', 'en') === '/en/partners/', switchLocalePath('/partners/', 'en'));
check('locale switch handles /partners without a trailing slash', switchLocalePath('/partners', 'en') === '/en/partners/', switchLocalePath('/partners', 'en'));
check('locale switch returns from /en/partners to /partners', switchLocalePath('/en/partners/', 'ru') === '/partners/', switchLocalePath('/en/partners/', 'ru'));
check('locale route list includes /partners/', read('lib/locale.ts').includes("'/partners/'"));
check('sitemap pairs /partners with /en/partners', read('app/sitemap.ts').includes("ru: '/partners', en: '/en/partners'"));
check('EN footer links the partner programme', read('components/site-footer.tsx').includes("href: '/en/partners'"));
check('EN page registry includes the new page', read('tests/en-pages.test.mts').includes("'app/en/partners/page.tsx'"));

/* ------------------------------ 9. Документация -------------------------- */

const programDoc = read('docs/01-product/PARTNER_PROGRAM.md');
check('partner docs describe the three tiers', programDoc.includes('Client Flow') && programDoc.includes('Custom Architecture') && programDoc.includes('$750') && programDoc.includes('$10,000'));
check('partner docs drop the old SaaS grid', !programDoc.includes('| SaaS | Starter |'));
check('partner docs name the EN twin', programDoc.includes('/en/partners'));
check('components registry documents the shared landing', read('docs/ui/COMPONENTS.md').includes('components/partners/partner-landing.tsx'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
