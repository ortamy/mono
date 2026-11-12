// Бета-статус витрины (ранний доступ).
//
// Сторожит решение, которое легко откатить незаметно:
//   • флаг живёт на товаре (`is_beta` / seed), а не литералом в JSX;
//   • бета — live-агенты, кроме AEO/Web3/B2A (эти три продаются без BETA);
//   • Agent OS и связки не бета;
//   • карточка, полка главной, детальная и checkout читают один и тот же флаг;
//   • тексты плашки и дисклеймера — в словаре RU/EN, а не в компонентах;
//   • миграция 115 существует и сама регистрируется в журнале.
//
// Тест статический: Supabase и сеть не нужны, seed читается из файла.
import { existsSync, readFileSync } from 'node:fs';

import { marketplaceCopy } from '../components/marketplace/copy.ts';
import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import { toCatalogProductDto } from '../lib/marketplace/dto.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/* --------------------------------- seed ---------------------------------- */

const bySlug = new Map(MARKETPLACE_SEED.map((product) => [product.slug, product]));

check('every seed product has a boolean isBeta', MARKETPLACE_SEED.every((product) => typeof product.isBeta === 'boolean'));
check('AEO auditor is not beta', bySlug.get('aeo-auditor')?.isBeta === false);
check('Web3 Trust Audit is not beta', bySlug.get('web3-trust-audit')?.isBeta === false);
check('B2A Readiness Audit is not beta', bySlug.get('b2a-readiness-audit')?.isBeta === false);

const BETA_SLUGS = [
  'ax-designer',
  'cro-inspector',
  'legal-compliance',
  'support-quality',
  'hr-lead-hunter',
  'content-agent',
  'research-agent',
  'sales-outreach',
  'ai-financial-analyst',
] as const;

for (const slug of BETA_SLUGS) {
  check(`seed marks ${slug} as beta`, bySlug.get(slug)?.isBeta === true);
}

check(
  'draft products are not marked beta',
  bySlug.get('customer-insights')?.isBeta === false && bySlug.get('eval-agent')?.isBeta === false,
);

const betaDto = toCatalogProductDto(MARKETPLACE_SEED[0]);
check('DTO carries the beta flag', betaDto.isBeta === true);
check(
  'DTO is honest for the non-beta AEO auditor',
  bySlug.get('aeo-auditor')
    ? toCatalogProductDto(bySlug.get('aeo-auditor')!).isBeta === false
    : false,
);

check('catalog mapper reads the DB column', read('lib/marketplace/catalog.ts').includes('row.is_beta === true'));
check('DTO maps the flag explicitly', read('lib/marketplace/dto.ts').includes('isBeta: product.isBeta === true'));

/*
 * Анонсы вертикалей (миграция 118) — не бета: раннего доступа ещё нет, продажи
 * тоже. Поэтому у них свой бейдж «В разработке» и флаг `isStub` в DTO. Смешать
 * два состояния легко: карточка с BETA обещала бы покупку, которой нет.
 */
const STUB_VERTICALS = [
  'legal-doc-analyzer',
  'omnichannel-support',
  'outbound-sales-hunter',
] as const;

check(
  'announced verticals are not marked beta',
  STUB_VERTICALS.every((slug) => bySlug.get(slug)?.isBeta === false),
);
check(
  'DTO carries the stub flag for the announced verticals',
  STUB_VERTICALS.every((slug) => {
    const product = bySlug.get(slug);
    return product ? toCatalogProductDto(product).isStub === true : false;
  }),
);
check(
  'DTO does not mark a live, sellable agent as a stub',
  toCatalogProductDto(bySlug.get('ax-designer')!).isStub === false,
);

/* -------------------------------- словарь --------------------------------- */

const ru = marketplaceCopy('ru');
const en = marketplaceCopy('en');

check('beta badge exists in both locales', ru.card.badgeBeta === 'BETA' && en.card.badgeBeta === 'BETA');
check(
  'RU detail banner keeps the approved wording',
  `${ru.detail.betaNote} ${ru.detail.betaContact}` ===
    'Агент в раннем доступе. Мы активно улучшаем его логику. Если найдете ошибку — напишите нам',
);
check(
  'EN detail banner is translated',
  Boolean(en.detail.betaNote && en.detail.betaContact) && !/[\u0400-\u04FF]/.test(en.detail.betaNote),
);
check(
  'RU checkout disclaimer keeps the approved wording',
  ru.checkout.betaDisclaimer ===
    'Покупая бета-версию, вы соглашаетесь с тем, что продукт может содержать недочеты. Мы гарантируем поддержку и доработку.',
);
check(
  'EN checkout disclaimer promises support too',
  /support/i.test(en.checkout.betaDisclaimer) && /improvement/i.test(en.checkout.betaDisclaimer),
);

/* ------------------------------- компоненты ------------------------------- */

check('beta badge component exists', exists('components/marketplace/beta-badge.tsx'));
const badge = read('components/marketplace/beta-badge.tsx');
check(
  'beta badge uses tokens only',
  badge.includes('border-agentos-warn') &&
    badge.includes('text-agentos-warn') &&
    !/#[0-9a-fA-F]{3,8}/.test(stripComments(badge)) &&
    !stripComments(badge).includes('dark:'),
);

const card = read('components/marketplace/product-card.tsx');
check('catalog card renders the beta badge from the flag', card.includes('product.isBeta') && card.includes('<BetaBadge label={copy.card.badgeBeta} />'));

const featured = read('components/marketplace/featured-agents.tsx');
check(
  'home shelf renders the beta badge from the flag',
  featured.includes('product.isBeta') && featured.includes('<BetaBadge label={copy.card.badgeBeta} />'),
);

const detail = read('components/storefront/product-page.tsx');
check(
  'agent detail renders the beta banner',
  detail.includes('product.isBeta') &&
    detail.includes('copy.detail.betaNote') &&
    detail.includes('copy.detail.betaContact') &&
    detail.includes('role="note"'),
);
check('agent detail banner links to support', detail.includes('TELEGRAM'));

const modal = read('components/marketplace/checkout-modal.tsx');
check(
  'checkout shows the beta disclaimer only for beta products',
  modal.includes('product.isBeta') && modal.includes('copy.checkout.betaDisclaimer'),
);

/* -------------------------------- миграция -------------------------------- */

const migrationFile = 'supabase/migrations/115_marketplace_beta.sql';
check('migration 115 exists', exists(migrationFile));
const migration = read(migrationFile);
check('migration adds is_beta', migration.includes('add column if not exists is_beta boolean'));
check(
  'migration sets the column contract',
  migration.includes('is_beta boolean not null default false') ||
    (migration.includes('alter column is_beta set default false') &&
      migration.includes('alter column is_beta set not null')),
);
check('migration keeps AEO out of beta', migration.includes("slug <> 'aeo-auditor'"));
check('migration limits the rule to agents', migration.includes("where kind = 'agent'"));
check(
  'migration registers itself in the ledger',
  /insert\s+into\s+public\.applied_migrations[\s\S]{0,120}?'115'/.test(migration),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
