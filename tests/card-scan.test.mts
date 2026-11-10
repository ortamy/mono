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
  'the modal footer is driven by an offer prop',
  modal.includes('export type AuditOffer') &&
    modal.includes("kind: 'link'") &&
    modal.includes("kind: 'action'") &&
    modal.includes('const activeOffer = offer ?? DEFAULT_OFFER[lang]'),
);
check(
  'the landing keeps its link to the agent page',
  modal.includes('BUY_AGENT_LABEL') &&
    modal.includes('/agents/aeo-auditor/') &&
    modal.includes('DEFAULT_OFFER'),
);
check(
  'the offer action closes the report before the host opens checkout',
  widget.includes('offer.kind === \'action\'') &&
    widget.includes('handleOpenChange(false);') &&
    widget.includes('offer.onClick();'),
);
check(
  'one offer component instead of two hardcoded footers',
  (modal.match(/activeOffer\.label/g) ?? []).length === 2 &&
    !modal.includes("lang === 'ru' ? 'Верните клиентов из ChatGPT'"),
);

/* ------------------------------ карточка --------------------------------- */

check(
  'the card island wires the embedded scanner to its own checkout',
  cardScan.includes('AuditWidget') &&
    cardScan.includes('variant="embedded"') &&
    cardScan.includes('persistOnClose') &&
    cardScan.includes('inputId={`card-scan-${product.slug}`}') &&
    cardScan.includes('offer={offer}') &&
    cardScan.includes('MarketplaceCheckoutModal') &&
    cardScan.includes('kind: \'action\''),
);
check(
  'the offer price comes from the tier, not from a string',
  cardScan.includes('orderedTiers(product.tiers)') &&
    cardScan.includes('tierHasPrice') &&
    cardScan.includes('formatUsd(priced.priceUsd)') &&
    cardScan.includes('priced?.termDays ?? 30') &&
    cardScan.includes('card.offerNote(priceLabel, termDays)'),
);
check(
  'the scanner is gated by slug and hidden for stubs',
  page.includes("product.slug === 'aeo-auditor' && !dto.isStub") &&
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
    `${lang}: the offer note carries price and term`,
    copy.offerNote('$49', 30).includes('$49') &&
      copy.offerNote('$49', 30).includes('30') &&
      copy.offerNote('$49', 30).toLowerCase().includes('agent os'),
  );
  check(`${lang}: the offer button is a single word`, copy.offerCta.split(' ').length <= 2);
}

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
    checkout.includes('next={returnTo}') &&
    !checkout.includes('/login?next=/marketplace/'),
);

/* ------------------------- правило локального пути ----------------------- */

check('safe next keeps a local path', safeNext('/agents/aeo-auditor/?site=x') === '/agents/aeo-auditor/?site=x');
check('safe next rejects a protocol-relative host', safeNext('//evil.example') === '/dashboard');
check('safe next rejects an absolute url', safeNext('https://evil.example') === '/dashboard');
check('safe next rejects a backslash trick', safeNext('/\\evil.example') === '/dashboard');
check('safe next falls back when empty', safeNext(null) === '/dashboard' && safeNext('') === '/dashboard');
check('safe next can fall back to neutral', safeNext(null, '') === '' && safeNext('javascript:alert(1)', '') === '');

/* ----------------------------- канон цены -------------------------------- */

const catalog = read('data/marketplace.ts');
check(
  'the AEO tier still ships $49 / 30 days',
  /slug: 'aeo-auditor'/.test(catalog) &&
    /priceUsd: 49,\s*currency: 'USD',\s*termDays: 30/.test(catalog),
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
