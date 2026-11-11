// AI Search (AEO) — лендинг /ai-search и его EN-двойник.
//
// Контракт SaaS-модели (Agent OS + маркетплейс):
//  - hero бьёт в боль потери клиентов в ChatGPT и зафиксирован дословно;
//  - первый экран — заголовок, подзаголовок, три бейджа и поле аудита;
//  - методика объясняет 24 проверки и 7 категорий, но стоит ниже hero;
//  - три шага: бесплатный скан → подключение Agent OS $29/мес → найм
//    AEO-агента $49/мес; счёта, сметы, USDT и «внедрения за 48 часов» нет;
//  - тарифы — одна широкая карточка «Хотите исправить это навсегда?»,
//    кнопки ведут на /agents/aeo-auditor и /agents; сетки Starter/Pro/Agency нет;
//  - proof использует реальные цифры калибровки, без выдуманных логотипов;
//  - RU и EN — один продукт: одинаковая структура и никакой кириллицы в EN;
//  - страницы индексируются (без noindex) и обе стоят в app/sitemap.ts.
import { existsSync, readFileSync } from 'node:fs';
import { LEAD_GEN, leadGenCopy, type LeadGenCopy } from '../data/lead-gen.ts';
import {
  AEO_AUDIT_PROOF,
  AUDIT_BAND_META,
  AUDIT_CATEGORY_META,
  AUDIT_CATEGORY_ORDER,
  AUDIT_CHECK_META,
  AUDIT_EXEC_SUMMARY,
  AUDIT_PAYWALL_UI,
  AUDIT_REPORT_UI,
  AUDIT_TECH_CATEGORY_META,
  AUDIT_TECH_UI,
  AUDIT_UI,
  auditVisibilityBand,
} from '../data/ai-audit.ts';
import { CHECKOUT_UI } from '../data/checkout.ts';
import { DEV_PAGES } from '../lib/dev-pages.ts';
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

const ru = LEAD_GEN.ru;
const en = LEAD_GEN.en;

/** Hero, подзаголовок и бейджи согласованы с заказчиком: не переписывать. */
const RU_HERO = 'Сколько клиентов вы теряете в ChatGPT?';
const EN_HERO = 'How many customers are you losing in ChatGPT?';
const RU_SUBHEAD = 'Узнайте, рекомендует ли ChatGPT ваш бизнес или ваших конкурентов';
const EN_SUBHEAD = 'Find out whether ChatGPT recommends your business or your competitors';

/* ------------------------------- словарь --------------------------------- */

check('RU hero matches the approved line word for word', ru.hero.title === RU_HERO, ru.hero.title);
check('EN hero matches the approved line word for word', en.hero.title === EN_HERO, en.hero.title);
check(
  'RU and EN subheadlines are the approved positioning lines',
  ru.hero.lead === RU_SUBHEAD && en.hero.lead === EN_SUBHEAD,
);
check(
  'hero names ChatGPT and the competitor question',
  ru.hero.title.includes('ChatGPT') &&
    /конкурент/i.test(ru.hero.lead) &&
    en.hero.title.includes('ChatGPT') &&
    /competitor/i.test(en.hero.lead),
);
check(
  'hero badges carry no sign-up, 10 seconds and the real market average',
  ru.hero.badges.length === 2 &&
    en.hero.badges.length === 2 &&
    ru.hero.badges[0] === 'Без регистрации' &&
    en.hero.badges[0] === 'No sign-up' &&
    ru.hero.badges[1] === '10 секунд' &&
    en.hero.badges[1] === '10 seconds' &&
    ru.hero.marketBadge.includes('{score}') &&
    en.hero.marketBadge.includes('{score}') &&
    ru.hero.marketBadge.replace('{score}', String(AEO_AUDIT_PROOF.calibration.averageScore)) ===
      'Средний балл рынка: 66/100',
);
check(
  'the first screen has one action: no pricing CTA in the hero',
  !('primaryCta' in ru.hero) &&
    !('secondaryCta' in ru.hero) &&
    !('note' in ru.hero) &&
    !('chips' in ru.hero),
);
check('EN copy has no Cyrillic', !CYRILLIC.test(JSON.stringify(en)), (JSON.stringify(en).match(CYRILLIC) ?? [''])[0]);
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

/* ------------------------------- методика -------------------------------- */

check('method has five groups', ru.method.items.length === 5 && en.method.items.length === 5);
check(
  'method explains AI access, offer understanding, discovery, answer and trust in business terms',
  /нейросети читать/i.test(ru.method.items[0].title) &&
    /услуги и цены/i.test(ru.method.items[1].title) &&
    /все ваши страницы/i.test(ru.method.items[2].title) &&
    /ответ/i.test(ru.method.items[3].title) &&
    /довери/i.test(ru.method.items[4].title) &&
    /Can AI read/i.test(en.method.items[0].title) &&
    /services and prices/i.test(en.method.items[1].title),
);
const countOf = (value: string) => Number(/\d+/.exec(value)?.[0] ?? 0);
check(
  'method counts sum to 24 in both languages',
  ru.method.items.reduce((sum, item) => sum + countOf(item.count), 0) === 24 &&
    en.method.items.reduce((sum, item) => sum + countOf(item.count), 0) === 24,
);
check(
  'method explains that the score is an algorithm against an open methodology',
  /алгоритм/i.test(ru.method.lead) &&
    /открытой методике/i.test(ru.method.lead) &&
    /algorithm/i.test(en.method.lead) &&
    /open methodology/i.test(en.method.lead),
);
check(
  'method carries the non-guarantee disclaimer',
  /не гарантирует/i.test(ru.method.note) && /does not guarantee/i.test(en.method.note),
);

/* ------------------------- бизнес-язык вместо сленга --------------------- */

const checkCopy = Object.values(AUDIT_CHECK_META).map((meta) => ({
  pain: meta.pain,
  why: meta.why,
  fix: meta.fix,
}));
const categoryCopy = Object.values(AUDIT_CATEGORY_META).map((meta) => meta.label);
/** Всё, что реально рендерится клиенту: словари лендинга, виджета, проблем и отчёта. */
const CUSTOMER_UI = JSON.stringify({
  leadGen: LEAD_GEN,
  auditUi: AUDIT_UI,
  execSummary: AUDIT_EXEC_SUMMARY,
  report: AUDIT_REPORT_UI,
  bands: AUDIT_BAND_META,
  categories: categoryCopy,
  checks: checkCopy,
});
check(
  'customer UI has no llms.txt / JSON-LD / robots.txt / canonical jargon',
  !/llms\.txt|JSON-LD|robots\.txt|sitemap\.xml|canonical|\bschema\b|HTML|\bJS\b/i.test(CUSTOMER_UI),
  (CUSTOMER_UI.match(/llms\.txt|JSON-LD|robots\.txt|canonical/i) ?? [''])[0],
);
check(
  'the subheadline sells the ChatGPT recommendation question, not a parameter count',
  !/24 параметр/i.test(ru.hero.lead) &&
    !/24 parameters/i.test(en.hero.lead) &&
    /ChatGPT/i.test(ru.hero.lead) &&
    /ChatGPT/i.test(en.hero.lead),
);
check(
  'modal title is a business result, not a technical readiness report',
  AUDIT_UI.ru.modalTitle === 'Ваш результат' &&
    AUDIT_UI.en.modalTitle === 'AI Visibility Score' &&
    !/technical readiness/i.test(JSON.stringify(AUDIT_UI)),
);
check(
  'score verdict uses the same four bands as the rubric',
  AUDIT_BAND_META.critical.headline.ru ===
    'Критически невидимы. ChatGPT советует клиентам ваших конкурентов.' &&
    AUDIT_BAND_META.watch.headline.ru ===
      'Вас можно найти, но ChatGPT чаще выбирает конкурентов.' &&
    AUDIT_BAND_META.stable.headline.ru === 'Вас замечают, но конкуренты обгоняют.' &&
    AUDIT_BAND_META.strong.headline.ru === 'AI вас рекомендует. Удержите позицию.' &&
    auditVisibilityBand(0) === 'critical' &&
    auditVisibilityBand(39) === 'critical' &&
    auditVisibilityBand(40) === 'watch' &&
    auditVisibilityBand(59) === 'watch' &&
    auditVisibilityBand(60) === 'stable' &&
    auditVisibilityBand(79) === 'stable' &&
    auditVisibilityBand(80) === 'strong',
);
check(
  'top issues are pains, not crawler errors',
  AUDIT_CHECK_META.llms_txt.pain.ru ===
    'ChatGPT не знает карту вашего сайта. Он не может найти ваши услуги.' &&
    AUDIT_CHECK_META.jsonld_organization.pain.ru ===
      'Нейросети не знают, где вы находитесь и как с вами связаться.' &&
    !/HTTP 404|Missing Organization|llms\.txt|JSON-LD/i.test(JSON.stringify(checkCopy)),
);
check(
  'every check explains the money consequence for the owner',
  Object.values(AUDIT_CHECK_META).every(
    (meta) => meta.why.ru.length >= 40 && meta.why.en.length >= 40,
  ) &&
    !/llms\.txt|JSON-LD|robots\.txt|sitemap\.xml|canonical|\bschema\b|Organization|FAQPage|HTTP/i.test(
      JSON.stringify(Object.values(AUDIT_CHECK_META).map((meta) => meta.why)),
    ),
);
check(
  'the exportable report is a sales document, not a crawl log',
  AUDIT_REPORT_UI.ru.chartTitle === 'Вы vs Конкуренты' &&
    AUDIT_REPORT_UI.en.chartTitle === 'You vs Competitors' &&
    // 2026-11-09: оффер отчёта ведёт в Agent OS по подписке, а не в разовый
    // пакет $199 — это текущая воронка из data/ai-audit.ts (source of truth).
    // Проверка держит смысл: в отчёте продаётся продукт, а не показывается лог
    // краулера.
    AUDIT_REPORT_UI.ru.offer.includes('Agent OS') &&
    AUDIT_REPORT_UI.en.offer.includes('Agent OS') &&
    !/HTTP|evidence|llms\.txt|JSON-LD|robots/i.test(
      JSON.stringify({ ru: AUDIT_REPORT_UI.ru, en: AUDIT_REPORT_UI.en }),
    ) &&
    !/\$199|48 (?:hours|часов)/i.test(
      JSON.stringify({ ru: AUDIT_REPORT_UI.ru, en: AUDIT_REPORT_UI.en }),
    ),
);

/* ---------------------------- три шага ----------------------------------- */

const stepTitles = (copy: LeadGenCopy) => copy.how.steps.map((step) => step.title).join(',');
/** Разовые пакеты, счёт, смета, USDT и 48-часовое внедрение — легаси. */
const LEGACY = /\$199|\$499|\$999|USDT|TRC20|48 hours|48 часов|Starter|Agency|\binvoice\b|счёт|смет|внедрен/i;

check(
  'RU has exactly three SaaS steps: free scan -> Agent OS -> hire an agent',
  ru.how.steps.length === 3 && stepTitles(ru) === 'Бесплатный скан,Подключение Agent OS,Найм агента',
  stepTitles(ru),
);
check(
  'EN has exactly three SaaS steps: free scan -> Agent OS -> hire an agent',
  en.how.steps.length === 3 && stepTitles(en) === 'Free scan,Connect Agent OS,Hire an agent',
  stepTitles(en),
);
check(
  'the how block no longer promises invoice-first payment or 48-hour implementation',
  !LEGACY.test(`${ru.how.title} ${ru.how.lead} ${JSON.stringify(ru.how.steps)}`) &&
    !LEGACY.test(`${en.how.title} ${en.how.lead} ${JSON.stringify(en.how.steps)}`),
);
check(
  'every step explains itself and has at least three bullets',
  [ru, en].every((copy) => copy.how.steps.every((step) => step.desc.length > 40 && step.bullets.length >= 3)),
);

const [enScan, enOs, enHire] = en.how.steps;
const scanText = `${enScan.desc} ${enScan.bullets.join(' ')}`;
const osText = `${enOs.desc} ${enOs.bullets.join(' ')}`;
const hireText = `${enHire.desc} ${enHire.bullets.join(' ')}`;

check(
  'the free scan step sells 10 seconds and a score, not a parameter count',
  scanText.includes('10 seconds') &&
    scanText.includes('0–100') &&
    !/24 (parameters|checks)/i.test(scanText),
);
check(
  'the Agent OS step names the $29/mo subscription and the credits',
  osText.includes('$29') && /credits/i.test(osText) && /dashboard/i.test(osText),
);
check(
  'the agent step names the $49/mo subscription, site fixes and 24/7 monitoring',
  hireText.includes('$49') &&
    /fix/i.test(hireText) &&
    /24\/7/.test(hireText) &&
    /no one-off audits/i.test(hireText),
);
check(
  'RU and EN no longer carry any legacy one-off package wording',
  !LEGACY.test(JSON.stringify(LEAD_GEN)),
  (JSON.stringify(LEAD_GEN).match(LEGACY) ?? [''])[0],
);

/* -------------------------------- тарифы --------------------------------- */

check(
  'pricing is one wide offer, not a grid of one-off packages',
  !('tiers' in ru.pricing) &&
    !('tiers' in en.pricing) &&
    Boolean(ru.pricing.offer) &&
    Boolean(en.pricing.offer),
);
check(
  'the offer card carries the approved subscription headline and body',
  ru.pricing.offer.title === 'Хотите исправить это навсегда?' &&
    /Больше не нужно платить за разовые аудиты/.test(ru.pricing.offer.text) &&
    /AEO-Агента/.test(ru.pricing.offer.text) &&
    /24\/7/.test(ru.pricing.offer.text) &&
    en.pricing.offer.title === 'Want to fix this for good?' &&
    /No more paying for one-off audits/.test(en.pricing.offer.text) &&
    /24\/7/.test(en.pricing.offer.text),
);
check(
  'the single card prices Agent OS at $29/mo and the AEO agent at $49/mo',
  ru.pricing.offer.plans.map((plan) => `${plan.name}|${plan.price}`).join(',') ===
    'Agent OS|$29/мес,AEO-агент|$49/мес' &&
    en.pricing.offer.plans.map((plan) => `${plan.name}|${plan.price}`).join(',') ===
      'Agent OS|$29/mo,AEO agent|$49/mo',
);
check(
  'the primary CTA buys the AEO agent and opens its marketplace card',
  ru.pricing.offer.primary.label === 'Купить AEO-агента за $49/мес' &&
    ru.pricing.offer.primary.href === '/agents/aeo-auditor' &&
    en.pricing.offer.primary.href === '/en/agents/aeo-auditor',
);
check(
  'the secondary CTA opens the marketplace catalog',
  ru.pricing.offer.secondary.label === 'Посмотреть все решения' &&
    ru.pricing.offer.secondary.href === '/agents' &&
    en.pricing.offer.secondary.href === '/en/agents',
);
check(
  'the offer carries no setup, quote or USDT fine print',
  !/Setup|смет|USDT|TRC20|quote|invoice|счёт/i.test(JSON.stringify(ru.pricing.offer)) &&
    !/Setup|смет|USDT|TRC20|quote|invoice|счёт/i.test(JSON.stringify(en.pricing.offer)),
);
check(
  'pricing opens with a transition from the audit score',
  ru.pricing.transition === 'Узнали оценку? Теперь исправим.' &&
    en.pricing.transition === "Got your score? Now let's fix it." &&
    !('title' in ru.pricing),
);
check(
  'the landing keeps only SaaS subscription prices and no SMB offer',
  !JSON.stringify(LEAD_GEN).includes('$300/mo') &&
    !JSON.stringify(LEAD_GEN).includes('$300/мес') &&
    !LEGACY.test(JSON.stringify(ru.pricing)) &&
    !LEGACY.test(JSON.stringify(en.pricing)),
);

/* --------------------------------- CTA ----------------------------------- */

check(
  'the final CTA moves the visitor to the marketplace',
  ru.finalCta.primary === 'Выбрать агента' &&
    ru.finalCta.primaryHref === '/agents' &&
    en.finalCta.primary === 'Browse agents' &&
    en.finalCta.primaryHref === '/en/agents',
);
check(
  'the secondary final CTA keeps a human question route',
  ru.finalCta.secondary === 'Задать вопрос' &&
    ru.finalCta.secondaryHref === '/contact' &&
    en.finalCta.secondaryHref === '/en/contact',
);
check(
  'the old launch CTA is gone from both dictionaries',
  !JSON.stringify(LEAD_GEN).includes('Обсудить запуск') && !JSON.stringify(LEAD_GEN).includes('Discuss launch'),
);

/* ------------------------------ proof ------------------------------------ */

check(
  'proof has a real calibration payload',
  AEO_AUDIT_PROOF.enabled === true &&
    AEO_AUDIT_PROOF.calibration.sites > 0 &&
    typeof AEO_AUDIT_PROOF.calibration.averageScore === 'number' &&
    typeof AEO_AUDIT_PROOF.calibration.medianScore === 'number',
  JSON.stringify(AEO_AUDIT_PROOF.calibration),
);
check(
  'proof has client zero for our own site',
  AEO_AUDIT_PROOF.clientZero.domain === 'getmono.site' &&
    typeof AEO_AUDIT_PROOF.clientZero.after === 'number',
  JSON.stringify(AEO_AUDIT_PROOF.clientZero),
);
check(
  'proof copy is present in both languages',
  [ru, en].every((copy) => copy.proof.title.length > 0 && copy.proof.disclaimer.includes('{date}')),
);

/* ------------------------------ RU/EN parity ----------------------------- */

const shape = (copy: LeadGenCopy) => [
  copy.hero.badges.length,
  copy.problem.items.length,
  copy.method.items.length,
  copy.how.steps.length,
  ...copy.how.steps.map((step) => step.bullets.length),
  copy.pricing.offer.plans.length,
  copy.pricing.offer.plans.filter((plan) => plan.note.length > 0 && plan.href.length > 0).length,
  copy.faq.items.length,
];
check(
  'RU and EN describe the same product with the same structure',
  shape(ru).join('|') === shape(en).join('|'),
  `${shape(ru).join('|')} / ${shape(en).join('|')}`,
);
check('both languages cover the problem with three arguments', ru.problem.items.length === 3 && en.problem.items.length === 3);
check(
  'problem cards cover lost leads, missed revenue and an invisible brand',
  /заявк/i.test(ru.problem.items[0]) &&
    /выручк/i.test(ru.problem.items[2]) &&
    /бренд/i.test(ru.problem.items[2]) &&
    /lead/i.test(en.problem.items[0]) &&
    /revenue/i.test(en.problem.items[2]) &&
    /brand/i.test(en.problem.items[2]),
);
check('both languages answer at least six FAQ questions', ru.faq.items.length >= 6 && en.faq.items.length >= 6);
const faqText = (copy: LeadGenCopy) => copy.faq.items.map((item) => `${item.q} ${item.a}`).join(' ');
check(
  'FAQ explains Agent OS $29/mo and agents from $49/mo instead of the old packages',
  /Agent OS/.test(faqText(ru)) &&
    /\$29\/мес/.test(faqText(ru)) &&
    /\$49\/мес/.test(faqText(ru)) &&
    !/Starter|\$199|\$99/i.test(faqText(ru)) &&
    /Agent OS/.test(faqText(en)) &&
    /\$29\/mo/.test(faqText(en)) &&
    /\$49\/mo/.test(faqText(en)) &&
    !/Starter|\$199|\$99/i.test(faqText(en)),
);
check(
  'FAQ does not ask for manual webmaster work',
  !/вебмастер|webmaster/i.test(faqText(ru)) && !/вебмастер|webmaster/i.test(faqText(en)),
);
check('copy lookup returns the requested language', leadGenCopy('ru') === ru && leadGenCopy('en') === en);
check(
  'meta titles sell the ChatGPT question and the 10-second check, without AEO jargon',
  /ChatGPT/i.test(ru.meta.title) &&
    /10 секунд/i.test(ru.meta.title) &&
    !/AEO/i.test(ru.meta.title) &&
    /ChatGPT/i.test(en.meta.title) &&
    /10-second/i.test(en.meta.title) &&
    !/AEO/i.test(en.meta.title),
);
check(
  'meta descriptions sell the $29/$49 subscriptions, not one-off packages',
  /Agent OS/.test(ru.meta.description) &&
    /\$29\/мес/.test(ru.meta.description) &&
    /\$49\/мес/.test(ru.meta.description) &&
    !LEGACY.test(ru.meta.description) &&
    /Agent OS/.test(en.meta.description) &&
    /\$29\/mo/.test(en.meta.description) &&
    /\$49\/mo/.test(en.meta.description) &&
    !LEGACY.test(en.meta.description),
);

/* ------------------------------ компонент -------------------------------- */

const LANDING = 'components/lead-gen/landing.tsx';
const landingSrc = read(LANDING);
check(`${LANDING} exists`, exists(LANDING));
check(
  'landing renders the expected section anchors',
  ['id="method"', 'id="proof"', 'id="problem"', 'id="how"', 'id="pricing"', 'id="faq"'].every((id) =>
    landingSrc.includes(id),
  ),
);
check(
  'sections use the shared border and scroll offset',
  (landingSrc.match(/border-b border-agentos-line/g) ?? []).length >= 5 &&
    (landingSrc.match(/scroll-mt-20/g) ?? []).length >= 4,
);
check('landing keeps <main id="main-content"> on the pages, not in the component', !landingSrc.includes('id="main-content"'));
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
check(
  'landing renders the single subscription card from the dictionary',
  landingSrc.includes('<PricingOfferCard offer={copy.pricing.offer}') &&
    landingSrc.includes('offer.plans.map') &&
    !landingSrc.includes('copy.pricing.tiers') &&
    !landingSrc.includes('PriceCard'),
);
check(
  'the subscription card has one primary and one secondary action',
  landingSrc.includes('offer.primary.href') &&
    landingSrc.includes('offer.primary.label') &&
    landingSrc.includes('offer.secondary.href') &&
    landingSrc.includes('offer.secondary.label'),
);

const idx = (needle: string) => landingSrc.indexOf(needle);
check(
  'the hero is one centered column with a wide command bar',
  landingSrc.includes('flex max-w-[1100px] flex-col items-center') &&
    landingSrc.includes('max-w-2xl') &&
    landingSrc.includes('text-balance') &&
    !landingSrc.includes('lg:grid-cols-[1.05fr_0.95fr]'),
);
check(
  'the hero background is a token hairline grid fading at the edges, no imagery',
  landingSrc.includes('var(--mono-grid)') &&
    landingSrc.includes('[mask-image:radial-gradient(') &&
    !landingSrc.includes('<img') &&
    !landingSrc.includes('picsum'),
);
check(
  'sections flow: problem → how → method → proof → pricing → faq',
  idx('id="problem"') < idx('id="how"') &&
    idx('id="how"') < idx('id="method"') &&
    idx('id="method"') < idx('id="proof"') &&
    idx('id="proof"') < idx('id="pricing"') &&
    idx('id="pricing"') < idx('id="faq"'),
  `${idx('id="method"')} / ${idx('id="proof"')} / ${idx('id="pricing"')}`,
);

const WIDGET = 'components/lead-gen/audit-widget.tsx';
const widgetSrc = read(WIDGET);
check(
  'the audit widget keeps its API call and gains the URL hint',
  widgetSrc.includes("fetch('/api/ai-search/audit/'") &&
    widgetSrc.includes('copy.urlHint') &&
    AUDIT_UI.ru.urlHint === 'Не знаете свой URL? Введите домен вашего сайта' &&
    AUDIT_UI.en.urlHint === "Don't know your URL? Enter your site domain",
);
check(
  'the audit widget stacks field and button on mobile, not on desktop',
  widgetSrc.includes('flex-col') && widgetSrc.includes('sm:flex-row'),
);

const MODAL = 'components/lead-gen/audit-result-modal.tsx';
check(`${MODAL} exists`, exists(MODAL));
const modalSrc = exists(MODAL) ? read(MODAL) : '';

const ACTIONS = 'components/lead-gen/audit-export-actions.tsx';
const CARD = 'components/lead-gen/audit-export-card.tsx';
check(`${ACTIONS} exists`, exists(ACTIONS));
const actionsSrc = exists(ACTIONS) ? read(ACTIONS) : '';
check(`${CARD} exists`, exists(CARD));
const cardSrc = exists(CARD) ? read(CARD) : '';

check(
  'the result opens in a centered Radix dialog instead of a card under the hero',
  modalSrc.includes("from '@radix-ui/react-dialog'") &&
    modalSrc.includes('Dialog.Overlay') &&
    modalSrc.includes('Dialog.Content') &&
    modalSrc.includes('Dialog.Close') &&
    modalSrc.includes('fixed left-1/2 top-1/2') &&
    modalSrc.includes('-translate-x-1/2') &&
    modalSrc.includes('-translate-y-1/2') &&
    widgetSrc.includes('<AuditResultModal'),
);
check(
  'the hero keeps only the command bar and opens the modal on submit',
  widgetSrc.includes('<form onSubmit={handleSubmit}') &&
    /function handleSubmit[\s\S]{0,300}setOpen\(true\)/.test(widgetSrc) &&
    widgetSrc.includes("fetch('/api/ai-search/audit/'") &&
    !widgetSrc.includes('AUDIT_CATEGORY_ORDER') &&
    !widgetSrc.includes('ScoreRing'),
);
check(
  'closing the modal resets the widget to idle with an empty URL',
  /function reset\(\)[\s\S]{0,200}abortRef\.current\?\.abort\(\)/.test(widgetSrc) &&
    widgetSrc.includes('onOpenChange={handleOpenChange}') &&
    /setStatus\('idle'\)/.test(widgetSrc) &&
    /setUrl\(''\)/.test(widgetSrc),
);
check(
  'the modal scans for 2–3 seconds before showing the answer',
  /MIN_SCAN_MS = 2400/.test(widgetSrc) &&
    /await waitFor\(MIN_SCAN_MS - elapsed/.test(widgetSrc) &&
    widgetSrc.indexOf('await waitFor(') < widgetSrc.indexOf('setResult(data)') &&
    modalSrc.includes('copy.scanningSteps.map') &&
    modalSrc.includes('copy.loadingNote'),
);
check(
  'the dialog keeps title, description, lang and an aria-label on the close button',
  modalSrc.includes('Dialog.Title') &&
    modalSrc.includes('Dialog.Description') &&
    modalSrc.includes('lang={lang}') &&
    modalSrc.includes('aria-label={copy.closeAria}') &&
    modalSrc.includes("aria-busy={status === 'scanning'}") &&
    modalSrc.includes("role=\"status\" aria-live=\"polite\""),
);
check(
  'the result shows the big score, the business verdict, three pains with their money cost and the categories',
  modalSrc.includes('topIssues.slice(0, 3)') &&
    modalSrc.includes('copy.categoriesTitle') &&
    modalSrc.includes('copy.issuesTitle') &&
    modalSrc.includes('copy.scoreSuffix') &&
    modalSrc.includes('text-h1') &&
    modalSrc.includes('visibility.headline[lang]') &&
    modalSrc.includes('meta.pain[lang]') &&
    modalSrc.includes('meta.why[lang]') &&
    modalSrc.includes('meta.fix[lang]') &&
    !modalSrc.includes('meta.label[lang]') &&
    !modalSrc.includes('check.evidence'),
);
check(
  'the result exposes two tabs and opens the business report by default',
  modalSrc.includes("useState<'audit' | 'tech' | 'report'>('audit')") &&
    modalSrc.includes('AUDIT_TAB_ORDER') &&
    modalSrc.includes('role="tablist"') &&
    modalSrc.includes('role="tab"') &&
    modalSrc.includes("aria-selected={view === 'audit'}") &&
    modalSrc.includes("aria-selected={view === 'tech'}") &&
    modalSrc.includes('AUDIT_TECH_UI[lang]') &&
    modalSrc.includes('techCopy.tabBusiness') &&
    modalSrc.includes('techCopy.tabTech'),
);
const TECH = 'components/lead-gen/audit-tech-report.tsx';
check(`${TECH} exists`, exists(TECH));
const techSrc = exists(TECH) ? read(TECH) : '';
check(
  'the technical tab renders every check grouped by category with ID, Pass/Fail and raw evidence',
  techSrc.includes('groupAuditChecks') &&
    techSrc.includes('AUDIT_TECH_CATEGORY_META') &&
    techSrc.includes('isAuditTechPass') &&
    techSrc.includes('check.id') &&
    techSrc.includes('check.evidence') &&
    techSrc.includes('check.points') &&
    techSrc.includes('font-mono') &&
    techSrc.includes('text-agentos-upText') &&
    techSrc.includes('text-agentos-down') &&
    techSrc.includes('AUDIT_TECH_UI'),
);
check(
  'the technical tab copies Markdown and downloads a technical-only CSV',
  techSrc.includes('showActions') &&
    techSrc.includes('auditTechMarkdown(result, lang)') &&
    techSrc.includes('copyTextToClipboard') &&
    techSrc.includes('auditTechCsv(result, lang)') &&
    techSrc.includes('text/csv;charset=utf-8') &&
    techSrc.includes('saveBlob') &&
    techSrc.includes('copy.downloadCsv') &&
    techSrc.includes('print:hidden') &&
    modalSrc.includes('showActions'),
);
check(
  'tech actions carry copy and CSV labels in both languages',
  AUDIT_TECH_UI.ru.copy === 'Копировать' &&
    AUDIT_TECH_UI.en.copy === 'Copy' &&
    AUDIT_TECH_UI.ru.copied === 'Скопировано' &&
    AUDIT_TECH_UI.en.copied === 'Copied' &&
    AUDIT_TECH_UI.ru.downloadCsv === 'Скачать CSV' &&
    AUDIT_TECH_UI.en.downloadCsv === 'Download CSV',
);

/* ------------------------- пейволл техотчёта ----------------------------- */

const PAYWALL = 'components/lead-gen/audit-paywall.tsx';
check(`${PAYWALL} exists`, exists(PAYWALL));
const paywallSrc = exists(PAYWALL) ? read(PAYWALL) : '';
check(
  'the technical tab is paywalled for guests and stays open for admins',
  modalSrc.includes('AuditPaywall') &&
    modalSrc.includes("view === 'tech' && !isAdmin") &&
    modalSrc.includes('showActions') &&
    modalSrc.includes('isAdmin && result && readable'),
);
check(
  'the paywall shows a lucide lock and the exact promise, without emoji',
  paywallSrc.includes("from 'lucide-react'") &&
    paywallSrc.includes('Lock') &&
    paywallSrc.includes('AUDIT_PAYWALL_UI') &&
    AUDIT_PAYWALL_UI.ru.title.length > 0 &&
    AUDIT_PAYWALL_UI.ru.text.includes('24 проверки') &&
    AUDIT_PAYWALL_UI.ru.text.includes('после покупки') &&
    !/[\u{1F300}-\u{1FAFF}]/u.test(paywallSrc),
);
check(
  'the buy CTA keeps the two-word rule and shows the one-time price',
  AUDIT_PAYWALL_UI.ru.cta.split(/\s+/).filter(Boolean).length <= 2 &&
    AUDIT_PAYWALL_UI.en.cta.split(/\s+/).filter(Boolean).length <= 2 &&
    AUDIT_PAYWALL_UI.ru.priceNote.includes('$49') &&
    /разовый|one-time/i.test(AUDIT_PAYWALL_UI.ru.priceNote) &&
    AUDIT_PAYWALL_UI.en.priceNote.includes('$49') &&
    !CYRILLIC.test(JSON.stringify(AUDIT_PAYWALL_UI.en)),
);
check(
  'the paywall sells the report and the plan, not the implementation',
  AUDIT_PAYWALL_UI.ru.title === 'Получите полный технический план правок' &&
    /PDF/i.test(AUDIT_PAYWALL_UI.ru.text) &&
    AUDIT_PAYWALL_UI.en.title === 'Get the full technical action plan' &&
    !/закроет|закрыть правки|внедрен|под ключ/i.test(JSON.stringify(AUDIT_PAYWALL_UI)) &&
    !/will fix|fix these|turnkey/i.test(JSON.stringify(AUDIT_PAYWALL_UI)),
);
check(
  'the locked Share leads to the paywall CTA, and no footer CTA is left',
  modalSrc.includes('onLockedClick={openPaywall}') &&
    modalSrc.includes("document.getElementById('audit-paywall-cta')") &&
    paywallSrc.includes('id="audit-paywall-cta"') &&
    !modalSrc.includes('audit-offer-cta') &&
    !modalSrc.includes('activeOffer') &&
    !actionsSrc.includes('setStatus({ text: copy.export.locked'),
);
check(
  'the guest loses PDF/PNG/CSV but keeps a locked Share button',
  modalSrc.includes('locked={!isAdmin}') &&
    actionsSrc.includes('locked') &&
    actionsSrc.includes('aria-disabled={locked') &&
    actionsSrc.includes('onLockedClick') &&
    actionsSrc.includes('Lock') &&
    actionsSrc.includes('copy.export.locked') &&
    AUDIT_UI.ru.export.locked === 'Доступно после покупки' &&
    AUDIT_UI.en.export.locked === 'Available after purchase',
);
check(
  'the access tier comes from the API response, not from a client guess',
  modalSrc.includes('access: AuditAccess') &&
    widgetSrc.includes('isAdminAccess(data.access)') &&
    widgetSrc.includes('access={access}') &&
    widgetSrc.includes("useState<AuditAccess>('guest')"),
);
check(
  'the tab bar is keyboard-navigable ARIA tabs and stays out of print',
  modalSrc.includes('handleTabKeyDown') &&
    modalSrc.includes('ArrowRight') &&
    modalSrc.includes('ArrowLeft') &&
    modalSrc.includes('Home') &&
    modalSrc.includes('End') &&
    modalSrc.includes('print:hidden') &&
    modalSrc.includes('role={isResultView ? \'tabpanel\' : undefined}'),
);
check(
  'executive summary covers every visibility band in both languages with a real issue count',
  (['critical', 'watch', 'stable', 'strong'] as const).every(
    (band) =>
      AUDIT_EXEC_SUMMARY.ru.byBand[band].includes('{count}') &&
      AUDIT_EXEC_SUMMARY.en.byBand[band].includes('{count}'),
  ) &&
    AUDIT_EXEC_SUMMARY.ru.title === 'Резюме для руководителя' &&
    AUDIT_EXEC_SUMMARY.en.title === 'Executive summary' &&
    Boolean(AUDIT_EXEC_SUMMARY.ru.none) &&
    Boolean(AUDIT_EXEC_SUMMARY.en.none),
);
check(
  'the executive summary sits above top issues and substitutes the issue count',
  modalSrc.includes('AUDIT_EXEC_SUMMARY') &&
    modalSrc.includes('execCopy.title') &&
    modalSrc.includes("execCopy.byBand[band].replace('{count}', String(issues.length))") &&
    modalSrc.indexOf('execCopy.title') < modalSrc.indexOf('copy.issuesTitle'),
);
check(
  'the PDF action opens the report step, which prints #printable-audit-report',
  modalSrc.includes("import AuditReport from '@/components/lead-gen/audit-report'") &&
    modalSrc.includes('<AuditReport') &&
    modalSrc.includes("view === 'report'") &&
    modalSrc.includes('window.print()'),
);
check(
  'the result keeps export under the score: share, PDF and PNG',
  modalSrc.includes("import AuditExportActions from '@/components/lead-gen/audit-export-actions'") &&
    modalSrc.includes('<AuditExportActions') &&
    !modalSrc.includes('copy.reportButton') &&
    !modalSrc.includes('<Download') &&
    actionsSrc.includes('copy.export.share') &&
    actionsSrc.includes('downloadPdf') &&
    actionsSrc.includes('copy.export.png'),
);
check(
  'PNG and share are rendered from the hidden document, not from the modal',
  modalSrc.includes("import AuditExportCard from '@/components/lead-gen/audit-export-card'") &&
    modalSrc.includes('<AuditExportCard') &&
    modalSrc.includes('ref={exportRef}') &&
    actionsSrc.includes('renderAuditPngFile') &&
    actionsSrc.includes('saveBlob') &&
    actionsSrc.includes('shareAudit'),
);
check(
  'no offer block is left in the modal, so nothing can leak into the file',
  !modalSrc.includes('activeOffer') &&
    !modalSrc.includes('audit-offer-cta') &&
    !modalSrc.includes("'no-export mt-3'") &&
    read('lib/audit-export.ts').includes('NO_EXPORT_CLASS') &&
    read('lib/audit-export.ts').includes('ignoreElements'),
);
check(
  'the export card carries the logo, date, domain and three pains with their money cost',
  exists(CARD) &&
    cardSrc.includes('audit-export-logo') &&
    cardSrc.includes('formatReportDate(result.checkedAt') &&
    cardSrc.includes('shortDomain(result.url.final || url)') &&
    cardSrc.includes('topIssues.slice(0, 3)') &&
    cardSrc.includes('meta.pain[lang]') &&
    cardSrc.includes('meta.why[lang]') &&
    !cardSrc.includes('BUY_AGENT_LABEL') &&
    !cardSrc.includes('reportCopy.offer'),
);
check(
  'export uses html2canvas only: no jspdf and no file-saver',
  read('package.json').includes('"html2canvas"') &&
    !read('package.json').includes('"jspdf"') &&
    !read('package.json').includes('"file-saver"'),
);

const REPORT = 'components/lead-gen/audit-report.tsx';
check(`${REPORT} exists`, exists(REPORT));
const reportSrc = exists(REPORT) ? read(REPORT) : '';
check(
  'the PDF prints the business page first and the technical checklist as page two',
  reportSrc.includes('printable-audit-report') &&
    reportSrc.includes('reportCopy.chartTitle') &&
    reportSrc.includes('reportCopy.competitorLabel') &&
    reportSrc.includes('AUDIT_BAND_META') &&
    reportSrc.includes('verdict') &&
    reportSrc.includes('meta.pain[lang]') &&
    reportSrc.includes('meta.why[lang]') &&
    reportSrc.includes('reportCopy.offer') &&
    reportSrc.includes('window.print()') &&
    reportSrc.includes("import AuditTechReport") &&
    reportSrc.includes('<AuditTechReport') &&
    reportSrc.includes('printable-audit-tech') &&
    reportSrc.includes('audit-print-page') &&
    !reportSrc.includes('downloadAuditReportPng') &&
    !reportSrc.includes('llms.txt') &&
    !reportSrc.includes('JSON-LD'),
);
check(
  'the technical page starts on a new printed page and keeps table headers',
  read('app/globals.css').includes('.audit-print-page') &&
    read('app/globals.css').includes('break-before: page') &&
    read('app/globals.css').includes('table-header-group') &&
    // Скоуп именно по отчёту: скрытое мобильное меню тоже role="dialog" и
    // раньше прятало от печати только часть лендинга, а не весь.
    read('app/globals.css').includes(
      'body:has(.audit-report-dialog) > *:not(:has(.audit-report-dialog))',
    ),
);
check(
  'the PNG document carries the same 24-check technical section',
  cardSrc.includes('AUDIT_TECH_UI') &&
    cardSrc.includes('groupAuditChecks') &&
    cardSrc.includes('isAuditTechPass') &&
    cardSrc.includes('audit-export-page') &&
    cardSrc.includes('check.evidence') &&
    cardSrc.includes('audit-export-tech-row') &&
    read('app/globals.css').includes('.audit-export-tech-row'),
);
check(
  'the export buttons are described as containing both sections',
  actionsSrc.includes('copy.export.fileNote') &&
    actionsSrc.includes('aria-describedby={fileNoteId}') &&
    AUDIT_UI.ru.export.fileNote.includes('технический') &&
    AUDIT_UI.en.export.fileNote.includes('technical'),
);
check(
  'the PDF header carries the mono. logo and the checked date',
  reportSrc.includes('mono<span') &&
    reportSrc.includes('{checkedAt}') &&
    reportSrc.includes('{domain || \'—\'}'),
);
check(
  'the Canvas 2D PNG module is deleted, not left as dead code',
  !exists('lib/audit-report-png.ts'),
);
check(
  'failures show the API reason and a way to try another site',
  widgetSrc.includes("lang === 'ru' && detail ? detail : copy.errorHint") &&
    modalSrc.includes('FailureBody') &&
    modalSrc.includes('copy.reset'),
);
check(
  'the only purchase action is the paywall CTA, and it does not open a guest checkout',
  modalSrc.includes('DEFAULT_BUY') &&
    modalSrc.includes('/agents/aeo-auditor/') &&
    modalSrc.includes('<AuditPaywall') &&
    !modalSrc.includes('activeOffer') &&
    !modalSrc.includes('startCheckout') &&
    !modalSrc.includes("view === 'checkout'") &&
    !modalSrc.includes('<CheckoutStep'),
);

/* ------------------------------- чекаут ---------------------------------- */

check(
  'the paid guest checkout is removed from the public AEO page',
  !exists('components/lead-gen/checkout-step.tsx') &&
    !exists('components/lead-gen/competitor-form.tsx') &&
    !exists('components/lead-gen/competitor-result.tsx') &&
    !modalSrc.includes('/api/payments/checkout/') &&
    !modalSrc.includes('/api/competitor-report'),
);
check(
  'the old one-off offer data is gone from the audit dictionary',
  !('offer' in AUDIT_UI.ru) &&
    !('offer' in AUDIT_UI.en) &&
    !LEGACY.test(JSON.stringify({ ru: AUDIT_UI.ru, en: AUDIT_UI.en })),
);

const JSONLD = 'components/seo/json-ld.tsx';
const jsonLdSrc = read(JSONLD);
check(
  'the Service schema lists the two subscriptions from the pricing card',
  jsonLdSrc.includes('copy.pricing.offer.plans.map') &&
    jsonLdSrc.includes("'@type': 'Offer'") &&
    jsonLdSrc.includes('OfferCatalog') &&
    !jsonLdSrc.includes('copy.pricing.tiers') &&
    !/\$199|\$499|\$999|USDT/.test(jsonLdSrc),
);
check(
  'EN audit, report, technical and checkout copy has no Cyrillic',
  !CYRILLIC.test(
    JSON.stringify({
      modal: AUDIT_UI.en,
      report: AUDIT_REPORT_UI.en,
      tech: AUDIT_TECH_UI.en,
      proof: AEO_AUDIT_PROOF,
      checkout: CHECKOUT_UI.en,
    }),
  ),
);
check(
  'technical copy covers both languages, all seven categories and the export note',
  (['ru', 'en'] as const).every(
    (lang) =>
      Boolean(AUDIT_TECH_UI[lang].tabBusiness) &&
      Boolean(AUDIT_TECH_UI[lang].tabTech) &&
      AUDIT_TECH_UI[lang].summary.includes('{total}') &&
      AUDIT_TECH_UI[lang].summary.includes('{pass}') &&
      AUDIT_TECH_UI[lang].summary.includes('{fail}') &&
      AUDIT_TECH_UI[lang].metaLine.includes('{status}') &&
      AUDIT_TECH_UI[lang].metaLine.includes('{version}') &&
      AUDIT_TECH_UI[lang].metaLine.includes('{date}') &&
      Boolean(AUDIT_TECH_UI[lang].exportNote),
  ) &&
    AUDIT_CATEGORY_ORDER.every(
      (category) =>
        Boolean(AUDIT_TECH_CATEGORY_META[category].label.ru) &&
        Boolean(AUDIT_TECH_CATEGORY_META[category].label.en),
    ),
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
  'both pages use the shared landing, FAQ + Service schema and chrome',
  [ruPage, enPage].every(
    (src) =>
      src.includes('LeadGenLanding') &&
      src.includes('FaqJsonLd') &&
      src.includes('AiSearchServiceJsonLd') &&
      src.includes('<SiteHeader') &&
      src.includes('<SiteFooter') &&
      src.includes('id="main-content"'),
  ),
);
check('EN page renders the EN footer and lang', enPage.includes('<SiteFooter lang="en"') && enPage.includes('lang="en"'));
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

const navRu = barNav('ru');
const navEn = barNav('en');
const navHrefs = (items: ReturnType<typeof barNav>) =>
  items.flatMap((item) => item.links ?? []).map((link) => link.href);
check(
  'AI Search is the header action, not a dropdown row',
  !navHrefs(navRu).includes('/ai-search') &&
    !navHrefs(navEn).includes('/en/ai-search') &&
    ctaFor('/ai-search', 'ru').href === '/ai-search',
);
const footerSrc = read('components/site-footer.tsx');
check(
  'AI Search stays a live, indexed page but leaves the footer',
  exists('app/ai-search/page.tsx') &&
    read('app/sitemap.ts').includes("ru: '/ai-search'") &&
    !footerSrc.includes("href: '/ai-search'") &&
    !footerSrc.includes("href: '/en/ai-search'"),
);

/* ------------------------------ DEV_PAGES -------------------------------- */

check(
  'the AEO landing is out of the noindex DEV_PAGES registry',
  !DEV_PAGES.some((page) => (page.id as string) === 'lead-gen') &&
    !DEV_PAGES.some((page) => page.ru.path === '/ai-search' || page.en.path === '/en/ai-search'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
