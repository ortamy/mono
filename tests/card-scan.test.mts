// Сканер в карточке товара (/agents/aeo-auditor) + возврат после входа.
//
// Проверяем то, что легко сломать рефакторингом и что нельзя увидеть в UI-тесте:
//   • карточка AEO получает сканер, остальные SKU и связки — нет;
//   • встроенный режим виджета оставляет «чек» и не спорит с CTA «Купить»;
//   • подвал модалки продаёт этот товар действием, а лендинг — прежней ссылкой;
//   • черновик/заглушка сканер не показывает;
//   • `next` берётся из текущего пути и проходит только как локальный путь;
//   • форма входа и checkout используют одно правило возврата.
import { existsSync, readFileSync } from 'node:fs';

import { AUDIT_CARD_UI } from '../data/ai-audit';
import {
  checkoutResumeHref,
  parseCheckoutResume,
  stripCheckoutResume,
} from '../lib/marketplace/checkout-return';
import {
  ONE_TIME_PRODUCT_SLUGS,
  isOneTimeProduct,
} from '../lib/marketplace/purchase-mode';
import { safeNext } from '../lib/safe-next';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (path: string) => readFileSync(path, 'utf8');
const exists = (path: string) => existsSync(path);

const WIDGET = 'components/lead-gen/audit-widget.tsx';
const MODAL = 'components/lead-gen/audit-result-modal.tsx';
const CARD = 'components/storefront/card-scan.tsx';
const PAGE = 'components/storefront/product-page.tsx';
const AUTH_FORM = 'components/auth/auth-form.tsx';
const CHECKOUT = 'components/marketplace/checkout-modal.tsx';

for (const file of [WIDGET, MODAL, CARD, PAGE, AUTH_FORM, CHECKOUT, 'lib/safe-next.ts']) {
  check(`${file} exists`, exists(file));
}

const widget = read(WIDGET);
const modal = read(MODAL);
const cardScan = read(CARD);
const page = read(PAGE);
const authForm = read(AUTH_FORM);
const checkout = read(CHECKOUT);

/* ---------------------------- режим карточки ------------------------------ */

check(
  'the widget has an embedded mode with a non-primary submit',
  widget.includes("variant?: 'landing' | 'embedded'") &&
    widget.includes("const embedded = variant === 'embedded'") &&
    widget.includes('embedded ? SECONDARY_CTA : PRIMARY_CTA'),
);
check(
  'the field id is a prop, not a constant',
  widget.includes('inputId?: string') && widget.includes('id={inputId}') && widget.includes('htmlFor={inputId}'),
);
check(
  'embedded mode keeps the result as a receipt instead of resetting',
  widget.includes('persistOnClose?: boolean') &&
    widget.includes('if (persistOnClose)') &&
    widget.includes('function ScanReceipt') &&
    widget.includes('AUDIT_CARD_UI'),
);
check(
  'the receipt offers reopening the same report without a new request',
  widget.includes('onReopen={() => handleOpenChange(true)}') &&
    widget.includes('onReset={reset}') &&
    widget.includes('copy.reopen') &&
    widget.includes('copy.retry'),
);
check(
  'the host is notified about a finished scan',
  widget.includes('onResult?: (result: AuditResponse) => void') && widget.includes('onResult?.(data)'),
);

/* ------------------------------ оффер ------------------------------------ */

check(
  'the modal takes only the buy destination, not marketing copy',
  modal.includes('export type AuditBuy') &&
    modal.includes("kind: 'link'") &&
    modal.includes("kind: 'action'") &&
    modal.includes('const buyTarget = buy ?? DEFAULT_BUY[lang]') &&
    !modal.includes('AuditOffer') &&
    !modal.includes('BUY_AGENT_LABEL'),
);
check(
  'the landing keeps its link to the agent page',
  modal.includes('/agents/aeo-auditor/') && modal.includes('DEFAULT_BUY'),
);
check(
  'the buy action closes the report before the host opens checkout',
  widget.includes("buy.kind === 'action'") &&
    widget.includes('handleOpenChange(false);') &&
    widget.includes('buy.onClick();'),
);
check(
  'the footer offer is gone: the only CTA lives in the paywall',
  !modal.includes('activeOffer') &&
    !modal.includes('id="audit-offer-cta"') &&
    !modal.includes('activeOffer.headline') &&
    modal.includes('<AuditPaywall') &&
    modal.includes('buy={buyTarget}'),
);

/* ------------------------------ карточка --------------------------------- */

check(
  'the card island wires the embedded scanner to its own checkout',
  cardScan.includes('AuditWidget') &&
    cardScan.includes('variant="embedded"') &&
    cardScan.includes('persistOnClose') &&
    cardScan.includes('inputId={`card-scan-${product.slug}`}') &&
    cardScan.includes("buy={{ kind: 'action'") &&
    cardScan.includes('MarketplaceCheckoutModal') &&
    cardScan.includes('kind: \'action\''),
);
check(
  'the embedded scanner prices the report from the product tier, not a constant',
  cardScan.includes('formatUsd(standardPrice)') &&
    cardScan.includes("product.tiers.find((tier) => tier.tier === 'standard')") &&
    !cardScan.includes('AEO_ONE_TIME_PRICE_LABEL') &&
    read('data/ai-audit.ts').includes('AEO_ONE_TIME_PRICE_LABEL = '),
);
check(
  'the B2A card passes its profile and product-specific paywall',
  cardScan.includes("product.slug === 'b2a-readiness-audit'") &&
    cardScan.includes("profile={isB2A ? 'b2a-readiness' : undefined}") &&
    cardScan.includes('paywall={paywall}') &&
    cardScan.includes('The studio will compile all B2A checks and findings') &&
    cardScan.includes('priceNote'),
);
check(
  'the widget sends the profile and forwards the paywall to the modal',
  widget.includes('profile?: string') &&
    widget.includes('paywall?: AuditPaywallCopy') &&
    widget.includes('...(profile ? { profile } : {})') &&
    widget.includes('paywall={paywall}'),
);
check(
  'the modal accepts the product paywall and renders it below top-3',
  modal.includes('paywall?: AuditPaywallCopy') &&
    modal.includes('const paywallCopy = paywall ?? AUDIT_PAYWALL_UI[lang]') &&
    modal.includes('copy={paywallCopy}') &&
    modal.includes('!isAdmin && paywall') &&
    modal.includes('B2A_CHECK_META') &&
    modal.includes('const b2a = result?.b2a'),
);
check(
  'the B2A result leads with its own score, top-3 and foundation',
  modal.includes('B2A_UI') &&
    modal.includes('const score = b2a ?') &&
    modal.includes('const issues = b2a ?') &&
    modal.includes('b2aUI.scoreLabel') &&
    modal.includes('b2aUI?.foundationLabel') &&
    modal.includes('b2aUI ? b2aUI.issuesTitle : copy.issuesTitle'),
);
check(
  'the receipt keeps the B2A score and top-3 count after closing',
  widget.includes('const b2a = result.b2a') &&
    widget.includes('b2a.score') &&
    widget.includes('b2a.topIssues.length') &&
    widget.includes('B2A_UI[lang].bandHeadlines'),
);
check(
  'the scanner is gated by one-time SKUs and hidden for stubs',
  page.includes('isOneTimeProduct(product.slug) && !dto.isStub') &&
    page.includes('<CardScan product={dto} lang={lang} methods={methods} />'),
);
check(
  'the scanner is the first block of the content column',
  page.indexOf('<CardScan') > page.indexOf('order-2 space-y-10 lg:order-1') &&
    page.indexOf('<CardScan') < page.indexOf('aria-labelledby="about-title"'),
);

/* ------------------------------- словарь --------------------------------- */

for (const lang of ['ru', 'en'] as const) {
  const copy = AUDIT_CARD_UI[lang];
  check(
    `${lang}: card copy is complete`,
    Boolean(copy.eyebrow && copy.lead && copy.receiptLabel && copy.reopen && copy.retry),
  );
  check(
    `${lang}: receipt reports the number of fixes without declension`,
    copy.issues(3).includes('3') && copy.issues(0).includes('0'),
  );
  check(
    `${lang}: the card dictionary has no offer copy — the paywall owns it`,
    !('offerHeadline' in copy) && !('offerCta' in copy) && !('offerNote' in copy),
  );
}

/* ---------------------------- разовая покупка ---------------------------- */

const purchaseMode = read('lib/marketplace/purchase-mode.ts');
const dto = read('lib/marketplace/dto.ts');
const ordersRoute = read('app/api/marketplace/orders/route.ts');
const panel = read('components/storefront/purchase-panel.tsx');
const summary = read('components/marketplace/checkout-summary.tsx');

check(
  'one-time SKUs live in one canonical list',
  purchaseMode.includes('ONE_TIME_PRODUCT_SLUGS') &&
    (ONE_TIME_PRODUCT_SLUGS as readonly string[]).join(',') ===
      'aeo-auditor,web3-trust-audit,b2a-readiness-audit' &&
    purchaseMode.includes('export function isOneTimeProduct'),
);
check(
  'all three one-time audit SKUs are sold without Agent OS',
  isOneTimeProduct('aeo-auditor') &&
    isOneTimeProduct('web3-trust-audit') &&
    isOneTimeProduct('b2a-readiness-audit') &&
    !isOneTimeProduct('ax-designer') &&
    !isOneTimeProduct('os-base') &&
    !isOneTimeProduct(null) &&
    !isOneTimeProduct(undefined) &&
    !isOneTimeProduct(''),
);
check(
  'the catalog DTO marks the one-time product',
  dto.includes('isOneTime: isOneTimeProduct(product.slug)'),
);
check(
  'the order route lets a one-time product through without Agent OS',
  ordersRoute.includes('const oneTime = isOneTimeProduct(product.slug)') &&
    ordersRoute.includes('!snapshot.canBuyAgents && !oneTime') &&
    ordersRoute.includes("code: snapshot.state === 'none' ? 'OS_REQUIRED' : 'OS_INACTIVE'"),
);
check(
  'a blocked account still cannot buy a one-time product',
  ordersRoute.indexOf('if (snapshot.blocked)') <
    ordersRoute.indexOf('!snapshot.canBuyAgents && !oneTime'),
);
check(
  'the purchase panel hides the OS gate for a one-time product',
  panel.includes('const isOneTime = product.isOneTime === true') &&
    panel.includes('!access.access.canBuyAgents && !isOneTime') &&
    panel.includes('copy.detail.oneTime'),
);
check(
  'checkout shows a one-time report instead of a term',
  summary.includes('product.isOneTime ? copy.detail.oneTime') &&
    checkout.includes('oneTime ? copy.detail.oneTime : copy.limits.term(tier.termDays)'),
);
check(
  'the login prompt for a one-time product talks about the report',
  checkout.includes('copy.checkout.authReportTitle') &&
    checkout.includes('report={product.isOneTime === true}'),
);

/* ------------- лендинг и карточка без обязательной Agent OS ---------------- */

const defaultBuy =
  modal.slice(modal.indexOf('const DEFAULT_BUY'), modal.indexOf('const DEFAULT_BUY') + 400) ?? '';
check(
  'the default buy target is the AEO offer page, not a subscription',
  defaultBuy.includes("kind: 'link'") &&
    defaultBuy.includes('/agents/aeo-auditor/') &&
    !/agent os|подписк|subscription/i.test(defaultBuy),
);
const copySrc = read('components/marketplace/copy.ts');
check(
  'the product page carries a one-time scenario instead of "connect Agent OS"',
  copySrc.includes('howStepsOneTime') &&
    copySrc.includes('faqOneTime') &&
    page.includes('dto.isOneTime ? copy.detail.howStepsOneTime : copy.detail.howSteps') &&
    page.includes('dto.isOneTime ? copy.detail.faqOneTime : copy.detail.faq'),
);
check(
  'the one-time FAQ answers that no Agent OS subscription is needed',
  /Нужна ли подписка Agent OS\?[\s\S]{0,200}разово/.test(copySrc) &&
    /Do I need an Agent OS subscription\?[\s\S]{0,200}one time/.test(copySrc),
);
check(
  'one-time copy is not priced/AEO-specific',
  !copySrc.includes('$49 за один аудит') &&
    !copySrc.includes('$49 for one audit') &&
    !copySrc.includes('AEO-аудитор продаётся разовым отчётом за $49') &&
    !copySrc.includes('The AEO auditor is sold as a one-time $49 report'),
);
const requestCopy = read('components/marketplace/aeo-request-copy.ts');
check(
  'the brief title is product-agnostic, not AEO-only',
  requestCopy.includes("title: 'Заявка на аудит'") &&
    requestCopy.includes("title: 'Request an audit'") &&
    !requestCopy.includes('Заявка на AEO') &&
    !requestCopy.includes('Request an AEO'),
);

/* --------------------------- возврат после входа ------------------------- */

check(
  'the auth form returns to next instead of always opening the dashboard',
  authForm.includes("from '@/lib/safe-next'") &&
    authForm.includes('function nextFromLocation()') &&
    authForm.includes("router.replace(nextFromLocation() || '/dashboard')") &&
    !authForm.includes("router.replace('/dashboard')"),
);
check(
  'next is read in the handler, not through an effect',
  !authForm.includes('React.useEffect') && authForm.includes('window.location.search'),
);
check(
  'switching between login and register keeps next',
  authForm.includes('function handleSwitch') &&
    authForm.includes('`${path}?next=${encodeURIComponent(next)}`') &&
    authForm.includes("onClick={(event) => handleSwitch(event, '/login')}"),
);
check(
  'checkout sends the guest back to the page they left',
  checkout.includes('`/login?next=${encodeURIComponent(next)}`') &&
    checkout.includes('next={authNext}') &&
    checkout.includes('checkoutResumeHref(returnTo, tier.tier) : returnTo') &&
    !checkout.includes('/login?next=/marketplace/'),
);

/* --------------------- возврат сразу в открытый checkout ------------------ */

check(
  'the resume link keeps the local path and the chosen tier',
  checkoutResumeHref('/agents/aeo-auditor/', 'standard') ===
    '/agents/aeo-auditor/?checkout=open&tier=standard',
);
check(
  'the resume link keeps the card query and a deep path',
  checkoutResumeHref('/en/agents/aeo-auditor/?site=clinic.ge', 'mindful') ===
    '/en/agents/aeo-auditor/?site=clinic.ge&checkout=open&tier=mindful',
);
check(
  'the resume flag parses only its own value',
  parseCheckoutResume('?checkout=open&tier=standard').open &&
    parseCheckoutResume('?checkout=open&tier=standard').tier === 'standard' &&
    !parseCheckoutResume('?checkout=1&tier=standard').open &&
    !parseCheckoutResume('?ref=x').open &&
    parseCheckoutResume('?checkout=open').tier === null,
);
check(
  'stripping the flag keeps the rest of the query',
  stripCheckoutResume('?site=clinic.ge&checkout=open&tier=standard') === 'site=clinic.ge' &&
    stripCheckoutResume('?checkout=open&tier=standard') === '' &&
    stripCheckoutResume('?checkout=open&site=x') === 'site=x',
);
check(
  'only the one-time checkout adds the resume flag to the login link',
  checkout.includes('product.isOneTime && tier ? checkoutResumeHref(returnTo, tier.tier) : returnTo') &&
    checkout.includes('resumeTier'),
);
check(
  'the product card opens checkout from the flag and cleans the url',
  panel.includes('parseCheckoutResume(window.location.search)') &&
    panel.includes('stripCheckoutResume(window.location.search)') &&
    panel.includes('window.history.replaceState') &&
    panel.includes('resumeTier={resumeTier}') &&
    panel.includes("next !== 'ready' && next !== 'guest'") &&
    panel.includes('open && !isStub ?'),
);
check(
  'the resumed modal opens on the chosen tier at the checkout step',
  checkout.includes('const resumeMatch') &&
    checkout.includes("resumeMatch ? 'checkout' : 'overview'") &&
    checkout.includes('resumeMatch?.tier ??') &&
    checkout.includes('item.tier === resumeTier && tierHasPrice(item)'),
);
check(
  'only the product card resumes checkout, not the scanner or the OS card',
  !cardScan.includes('resumeTier') &&
    !read('components/pricing/os-purchase-card.tsx').includes('resumeTier') &&
    !checkout.includes('localStorage'),
);

/* ------------------------- правило локального пути ----------------------- */

check('safe next keeps a local path', safeNext('/agents/aeo-auditor/?site=x') === '/agents/aeo-auditor/?site=x');
check('safe next rejects a protocol-relative host', safeNext('//evil.example') === '/dashboard');
check('safe next rejects an absolute url', safeNext('https://evil.example') === '/dashboard');
check('safe next rejects a backslash trick', safeNext('/\\evil.example') === '/dashboard');
check('safe next falls back when empty', safeNext(null) === '/dashboard' && safeNext('') === '/dashboard');
check('safe next can fall back to neutral', safeNext(null, '') === '' && safeNext('javascript:alert(1)', '') === '');
check(
  'safe next accepts the checkout resume link',
  safeNext(checkoutResumeHref('/agents/aeo-auditor/?site=x', 'standard')) ===
    '/agents/aeo-auditor/?site=x&checkout=open&tier=standard',
);

/* --------------------------- сайт в заказе ------------------------------- */

check(
  'the card scanner remembers the scanned site',
  cardScan.includes('onResult={handleResult}') &&
    cardScan.includes('result.url.final || result.url.requested') &&
    cardScan.includes('params.set(\'site\', next)'),
);
check(
  'the card checkout gets the site and the sticky panel falls back to ?site=',
  cardScan.includes('siteUrl={siteUrl}') &&
    checkout.includes('siteUrl?: string | null') &&
    checkout.includes('new URLSearchParams(window.location.search).get(\'site\')') &&
    checkout.includes('product.isOneTime && effectiveSiteUrl'),
);
check(
  'the order api validates and stores siteUrl for the one-time SKU only',
  read('app/api/marketplace/orders/route.ts').includes('siteUrl: z.string().trim().max(500).optional()') &&
    read('app/api/marketplace/orders/route.ts').includes('function publicSiteUrl') &&
    read('app/api/marketplace/orders/route.ts').includes('if (oneTime && parsed.data.siteUrl)') &&
    read('app/api/marketplace/orders/route.ts').includes('siteUrl,'),
);
check(
  'the order store keeps site_url separate from the unique note',
  read('lib/marketplace/orders.ts').includes('site_url: string | null') &&
    read('lib/marketplace/orders.ts').includes('siteUrl: row.site_url ?? null') &&
    read('lib/marketplace/orders.ts').includes('site_url: input.siteUrl ?? null') &&
    read('lib/marketplace/orders.ts').includes('updateMarketplaceOrder(order.id, { siteUrl: input.siteUrl })'),
);

/* ----------------------------- канон цены -------------------------------- */

const catalog = read('data/marketplace.ts');
check(
  'the AEO tier still ships at $49',
  /slug: 'aeo-auditor'/.test(catalog) && /priceUsd: 49,\s*currency: 'USD'/.test(catalog),
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
