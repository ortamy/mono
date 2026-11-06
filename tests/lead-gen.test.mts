// AI Search (AEO) — лендинг /ai-search и его EN-двойник.
//
// Контракт Phase 4 (фокус на одном действии):
//  - hero бьёт в боль потери клиентов в ChatGPT и зафиксирован дословно;
//  - первый экран — заголовок, подзаголовок, три бейджа и поле аудита;
//  - методика объясняет 24 проверки и 7 категорий, но стоит ниже hero;
//  - три шага всегда Аудит → Счёт → Внедрение за 48 часов;
//  - тарифы этого лендинга: Starter $199, Pro $499 + $99/мес,
//    Agency $999 + $299/мес, с переходом «Узнали оценку? Теперь исправим»;
//  - proof использует реальные цифры калибровки, без выдуманных логотипов;
//  - RU и EN — один продукт: одинаковая структура и никакой кириллицы в EN;
//  - страницы индексируются (без noindex) и обе стоят в app/sitemap.ts.
import { existsSync, readFileSync } from 'node:fs';
import { LEAD_GEN, leadGenCopy, type LeadGenCopy } from '../data/lead-gen.ts';
import {
  AEO_AUDIT_PROOF,
  AUDIT_CATEGORY_META,
  AUDIT_CHECK_META,
  AUDIT_REPORT_UI,
  AUDIT_UI,
  AUDIT_VISIBILITY_META,
  auditVisibilityBand,
} from '../data/ai-audit.ts';
import { CHECKOUT_UI } from '../data/checkout.ts';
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
  'hero badges carry no sign-up, 24 checks and the real market average',
  ru.hero.badges.length === 2 &&
    en.hero.badges.length === 2 &&
    ru.hero.badges[0] === 'Без регистрации' &&
    en.hero.badges[0] === 'No sign-up' &&
    /24/.test(ru.hero.badges[1]) &&
    /24/.test(en.hero.badges[1]) &&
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
  fix: meta.fix,
}));
const categoryCopy = Object.values(AUDIT_CATEGORY_META).map((meta) => meta.label);
/** Всё, что реально рендерится клиенту: словари лендинга, виджета, проблем и отчёта. */
const CUSTOMER_UI = JSON.stringify({
  leadGen: LEAD_GEN,
  auditUi: AUDIT_UI,
  report: AUDIT_REPORT_UI,
  visibility: AUDIT_VISIBILITY_META,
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
  'score verdict uses the three business bands from the brief',
  AUDIT_VISIBILITY_META.critical.headline.ru ===
    'Критически невидимы. ChatGPT рекомендует конкурентов.' &&
    AUDIT_VISIBILITY_META.watch.headline.ru === 'Вас можно найти, но конкуренты обгоняют.' &&
    auditVisibilityBand(0) === 'critical' &&
    auditVisibilityBand(49) === 'critical' &&
    auditVisibilityBand(50) === 'watch' &&
    auditVisibilityBand(80) === 'watch' &&
    auditVisibilityBand(81) === 'strong',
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
  'the exportable report is a sales document, not a crawl log',
  AUDIT_REPORT_UI.ru.chartTitle === 'Вы vs Конкуренты' &&
    AUDIT_REPORT_UI.en.chartTitle === 'You vs Competitors' &&
    AUDIT_REPORT_UI.ru.offer ===
      'Верните своих клиентов из ChatGPT. Запуск под ключ за 48 часов — $199' &&
    AUDIT_REPORT_UI.en.offer.includes('$199') &&
    !/HTTP|evidence|llms\.txt|JSON-LD|robots/i.test(
      JSON.stringify({ ru: AUDIT_REPORT_UI.ru, en: AUDIT_REPORT_UI.en }),
    ),
);

/* ---------------------------- три шага ----------------------------------- */

const stepTitles = (copy: LeadGenCopy) => copy.how.steps.map((step) => step.title).join(',');
check(
  'RU has exactly three steps: Audit -> Invoice -> Implementation in 48 hours',
  ru.how.steps.length === 3 && stepTitles(ru) === 'Аудит,Счёт,Внедрение за 48 часов',
  stepTitles(ru),
);
check(
  'EN has exactly three steps: Audit -> Invoice -> Implementation in 48 hours',
  en.how.steps.length === 3 && stepTitles(en) === 'Audit,Invoice,Implementation in 48 hours',
  stepTitles(en),
);
check(
  'the how block promises the 48-hour implementation and invoice-first payment',
  /48 часов/.test(ru.how.title) &&
    /invoice/i.test(en.how.title) &&
    /48 hours/i.test(en.how.title) &&
    /счёт/i.test(ru.how.lead) &&
    /invoice/i.test(en.how.lead),
);
check(
  'every step explains itself and has at least three bullets',
  [ru, en].every((copy) => copy.how.steps.every((step) => step.desc.length > 40 && step.bullets.length >= 3)),
);

const [enAudit, enPayment, enImplementation] = en.how.steps;
const auditText = `${enAudit.desc} ${enAudit.bullets.join(' ')}`;
const paymentText = `${enPayment.desc} ${enPayment.bullets.join(' ')}`;
const implementationText = `${enImplementation.desc} ${enImplementation.bullets.join(' ')}`;

check(
  'audit step names 24 checks, 10 seconds and a score',
  auditText.includes('24') && auditText.includes('10 seconds') && auditText.includes('0–100'),
);
check(
  'payment step names all three plans, the invoice and payment before implementation',
  paymentText.includes('$199') &&
    paymentText.includes('$499') &&
    paymentText.includes('$999') &&
    /invoice/i.test(paymentText) &&
    /before implementation/i.test(paymentText),
);
check(
  'implementation step names the site map, services, a guide and the 48-hour window',
  /site map/i.test(implementationText) &&
    /services and prices/i.test(implementationText) &&
    /guide/i.test(implementationText) &&
    /48 hours/i.test(implementationText),
);

/* -------------------------------- тарифы --------------------------------- */

check('pricing has three tiers', ru.pricing.tiers.length === 3 && en.pricing.tiers.length === 3);
check(
  'RU prices are Starter $199, Pro $499, Agency $999',
  ru.pricing.tiers.map((tier) => tier.price).join('|') === '$199|$499|$999',
  ru.pricing.tiers.map((tier) => tier.price).join('|'),
);
check(
  'EN prices match RU',
  en.pricing.tiers.map((tier) => tier.price).join('|') === '$199|$499|$999',
  en.pricing.tiers.map((tier) => tier.price).join('|'),
);
check(
  'Pro is marked popular and includes monthly monitoring',
  ru.pricing.tiers[1].badge === 'Популярный' &&
    en.pricing.tiers[1].badge === 'Popular' &&
    /мониторинг/i.test(ru.pricing.tiers[1].features.join(' ')) &&
    /monitoring/i.test(en.pricing.tiers[1].features.join(' ')),
);
check(
  'Agency covers up to five sites and white-label',
  /5 сайтов/i.test(ru.pricing.tiers[2].features.join(' ')) &&
    /white-label/i.test(en.pricing.tiers[2].features.join(' ')),
);
check(
  'the landing keeps its own prices and does not inherit the $300/mo SMB offer',
  !JSON.stringify(LEAD_GEN).includes('$300/mo') && !JSON.stringify(LEAD_GEN).includes('$300/мес'),
);
check(
  'every price card explains what is included',
  [ru, en].every((copy) => copy.pricing.tiers.every((tier) => tier.features.length >= 3)),
);
check(
  'price CTAs point at the matching contact page with the plan',
  ru.pricing.tiers.every((tier) => tier.href.startsWith('/contact?plan=')) &&
    en.pricing.tiers.every((tier) => tier.href.startsWith('/en/contact?plan=')),
  `${ru.pricing.tiers[0].href} / ${en.pricing.tiers[0].href}`,
);
check(
  'the footnote scopes the price and puts USDT payment before implementation',
  /USDT \(TRC20\)/i.test(ru.pricing.footnote) &&
    /USDT \(TRC20\)/i.test(en.pricing.footnote) &&
    /перед внедрением/i.test(ru.pricing.footnote) &&
    /before implementation/i.test(en.pricing.footnote) &&
    /после аудита/i.test(ru.pricing.footnote),
);

/* --------------------------------- CTA ----------------------------------- */

check(
  'the final CTA still leads to pricing and contact',
  ru.finalCta.primary === 'Выбрать тариф' &&
    ru.finalCta.primaryHref === '#pricing' &&
    en.finalCta.primary === 'Choose plan' &&
    ru.finalCta.secondaryHref === '/contact' &&
    en.finalCta.secondaryHref === '/en/contact',
);
check(
  'pricing opens with a transition from the audit score',
  ru.pricing.transition === 'Узнали оценку? Теперь давайте её исправим.' &&
    en.pricing.transition === 'Got your score? Now let us fix it.' &&
    !('title' in ru.pricing),
);
check(
  'every pricing CTA says Buy / Купить',
  ru.pricing.tiers.every((tier) => tier.cta === 'Купить') &&
    en.pricing.tiers.every((tier) => tier.cta === 'Buy'),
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
  copy.pricing.tiers.length,
  ...copy.pricing.tiers.map((tier) => tier.features.length),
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
check('copy lookup returns the requested language', leadGenCopy('ru') === ru && leadGenCopy('en') === en);
check(
  'meta titles name AEO and the score',
  /AEO/i.test(ru.meta.title) && /10 секунд/i.test(ru.meta.title) && /AEO audit/i.test(en.meta.title),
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
check('landing renders the pricing tiers from the dictionary', landingSrc.includes('copy.pricing.tiers.map'));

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
  'the result shows the big score, the business verdict, three pains and the categories',
  modalSrc.includes('topIssues.slice(0, 3)') &&
    modalSrc.includes('copy.categoriesTitle') &&
    modalSrc.includes('copy.issuesTitle') &&
    modalSrc.includes('copy.scoreSuffix') &&
    modalSrc.includes('text-h1') &&
    modalSrc.includes('visibility.headline[lang]') &&
    modalSrc.includes('meta.pain[lang]') &&
    !modalSrc.includes('meta.label[lang]') &&
    !modalSrc.includes('check.evidence') &&
    !modalSrc.includes('AUDIT_BAND_META'),
);
check(
  'the modal opens the exportable report with a download CTA',
  modalSrc.includes("import AuditReport from '@/components/lead-gen/audit-report'") &&
    modalSrc.includes('<AuditReport') &&
    modalSrc.includes('<Download') &&
    modalSrc.includes('copy.reportButton') &&
    modalSrc.includes("view === 'report'"),
);

const REPORT = 'components/lead-gen/audit-report.tsx';
check(`${REPORT} exists`, exists(REPORT));
const reportSrc = exists(REPORT) ? read(REPORT) : '';
check(
  'the report keeps only the score chart, business problems and the offer',
  reportSrc.includes('printable-audit-report') &&
    reportSrc.includes('reportCopy.chartTitle') &&
    reportSrc.includes('reportCopy.competitorLabel') &&
    reportSrc.includes('meta.pain[lang]') &&
    reportSrc.includes('reportCopy.offer') &&
    reportSrc.includes('window.print()') &&
    reportSrc.includes('downloadAuditReportPng') &&
    !reportSrc.includes('evidence') &&
    !reportSrc.includes('llms.txt') &&
    !reportSrc.includes('JSON-LD'),
);
check(
  'failures show the API reason and a way to try another site',
  widgetSrc.includes("lang === 'ru' && detail ? detail : copy.errorHint") &&
    modalSrc.includes('FailureBody') &&
    modalSrc.includes('copy.reset'),
);
check(
  'the modal opens the checkout with the starter and pro plans',
  modalSrc.includes('copy.offer.title') &&
    modalSrc.includes('copy.offer.primaryPlanId') &&
    modalSrc.includes('copy.offer.secondaryPlanId') &&
    modalSrc.includes('onClick={() => startCheckout(') &&
    modalSrc.includes("view === 'checkout'") &&
    modalSrc.includes('<CheckoutStep') &&
    modalSrc.includes("view === 'audit' && !isCheckout && status === 'result' && readable") &&
    modalSrc.includes('<footer') &&
    AUDIT_UI.ru.offer.title === 'Ваш сайт теряет клиентов. Исправим за 48 часов.' &&
    /USDT \(TRC20\)/.test(AUDIT_UI.ru.offer.note) &&
    /USDT \(TRC20\)/.test(AUDIT_UI.en.offer.note) &&
    AUDIT_UI.ru.offer.primaryPlanId === 'aeo_starter' &&
    AUDIT_UI.ru.offer.secondaryPlanId === 'aeo_pro' &&
    AUDIT_UI.en.offer.primaryPlanId === 'aeo_starter' &&
    AUDIT_UI.en.offer.secondaryPlanId === 'aeo_pro',
);

/* ------------------------------- чекаут ---------------------------------- */

const CHECKOUT = 'components/lead-gen/checkout-step.tsx';
check(`${CHECKOUT} exists`, exists(CHECKOUT));
const checkoutSrc = exists(CHECKOUT) ? read(CHECKOUT) : '';

check(
  'checkout starts a guest session with the audit context',
  checkoutSrc.includes('/api/payments/checkout/start/') &&
    checkoutSrc.includes('auditUrl') &&
    checkoutSrc.includes('auditScore') &&
    checkoutSrc.includes('consent: true'),
);
check(
  'checkout polls the status every 5 seconds',
  checkoutSrc.includes('/api/payments/checkout/status/') &&
    checkoutSrc.includes('POLL_INTERVAL_MS = 5000'),
);
check(
  'checkout shows QR, address and the 30-minute timer',
  checkoutSrc.includes('invoice.qr') &&
    checkoutSrc.includes('invoice.address') &&
    checkoutSrc.includes('formatTimer(secondsLeft)'),
);
check(
  'checkout keeps the other methods disabled with a Coming soon badge',
  checkoutSrc.includes('aria-disabled') &&
    checkoutSrc.includes('opacity-50') &&
    checkoutSrc.includes('copy.soon'),
);
check(
  'checkout handles paid, underpaid and expired states',
  checkoutSrc.includes("stage === 'paid'") &&
    checkoutSrc.includes("stage === 'underpaid'") &&
    checkoutSrc.includes("stage === 'expired'") &&
    checkoutSrc.includes('resetToForm'),
);
check(
  'the checkout header has a Back button',
  modalSrc.includes('ArrowLeft') &&
    modalSrc.includes('checkoutCopy.back') &&
    modalSrc.includes('handleBack'),
);
check(
  'checkout can cancel an open invoice with a confirmation warning',
  checkoutSrc.includes('/api/payments/checkout/cancel/') &&
    checkoutSrc.includes('window.confirm') &&
    checkoutSrc.includes('copy.cancelConfirm') &&
    checkoutSrc.includes('resetToForm') &&
    CHECKOUT_UI.ru.cancel === 'Отменить оплату' &&
    CHECKOUT_UI.en.cancel === 'Cancel payment' &&
    /Не отправляйте крипту/i.test(CHECKOUT_UI.ru.cancelConfirm) &&
    /Do not send crypto/i.test(CHECKOUT_UI.en.cancelConfirm) &&
    CHECKOUT_UI.ru.cancelNotAllowed.length > 0 &&
    CHECKOUT_UI.en.cancelNotAllowed.length > 0,
);
check(
  'checkout copy is bilingual and keeps five methods',
  CHECKOUT_UI.ru.pay === 'Оплатить' &&
    CHECKOUT_UI.en.pay === 'Pay' &&
    CHECKOUT_UI.ru.methods.length === 5 &&
    CHECKOUT_UI.en.methods.length === 5 &&
    CHECKOUT_UI.ru.methods.find((method) => method.id === 'crypto')?.hint.includes('TRC20') === true &&
    CHECKOUT_UI.en.methods.find((method) => method.id === 'crypto')?.hint.includes('TRC20') === true,
);
check(
  'the old invoice wording is gone from the offer and the landing footnote',
  !/Оплата по счёту/i.test(AUDIT_UI.ru.offer.note) &&
    !/Pay by invoice/i.test(AUDIT_UI.en.offer.note) &&
    !/Оплата по счёту/i.test(ru.pricing.footnote) &&
    !/Payment by invoice/i.test(en.pricing.footnote),
);
check(
  'EN audit, report and checkout copy has no Cyrillic',
  !CYRILLIC.test(
    JSON.stringify({
      modal: AUDIT_UI.en,
      report: AUDIT_REPORT_UI.en,
      proof: AEO_AUDIT_PROOF,
      checkout: CHECKOUT_UI.en,
    }),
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

const ruGroups = navGroups('ru');
const enGroups = navGroups('en');
check(
  'RU menu labels the AEO landing AI-поиск, without a badge',
  ruGroups[0].links.some((link) => link.label === 'AI-поиск' && link.href === '/ai-search' && !link.badge),
);
check(
  'EN menu labels the AEO landing AI Search, without a badge',
  enGroups[0].links.some((link) => link.label === 'AI Search' && link.href === '/en/ai-search' && !link.badge),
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
