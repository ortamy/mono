// Цены Маркетплейса, этап 3: Standard → Mindful ×3.5 → Super Custom.
//
// Тест чистый: ни сети, ни Supabase. Сторожит правило, которое легко «поправить
// на глаз» в одном месте и забыть в другом:
//  - Mindful считается только от Standard той же карточки;
//  - Super Smart остаётся нулём (Custom / Contact Sales), а не «бесплатным»;
//  - файловый сид и миграция 091 дают одинаковые числа;
//  - тариф с ценой 0 нельзя купить, но можно открыть ручной выдачей админа.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { readFileSync } = await import('node:fs');
const {
  MINDFUL_PRICE_MULTIPLIER,
  applyStage3Pricing,
  mindfulPriceFor,
  roundUsd,
  standardCreditsFor,
} = await import('../lib/marketplace/pricing.ts');
const { MARKETPLACE_SEED } = await import('../data/marketplace.ts');
const { isUnpaidTier } = await import('../lib/marketplace/credits.ts');
const { marketplaceCopy } = await import('../components/marketplace/copy.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* ------------------------------- Правило цены ------------------------------- */

check('multiplier is 3.5', MINDFUL_PRICE_MULTIPLIER === 3.5);
check('$49 becomes $171.50', mindfulPriceFor(49) === 171.5);
check('$99 becomes $346.50', mindfulPriceFor(99) === 346.5);
check('$149 becomes $521.50', mindfulPriceFor(149) === 521.5);
check('$199 becomes $696.50', mindfulPriceFor(199) === 696.5);
check('zero standard stays zero (no invented price)', mindfulPriceFor(0) === 0);
check('rounding keeps cents', roundUsd(171.499) === 171.5 || roundUsd(171.499) === 171.5);
check('credits formula matches 088', standardCreditsFor(99) === 5 && standardCreditsFor(49) === 3);

const ax = MARKETPLACE_SEED.find((product) => product.slug === 'ax-designer');
const standard = ax?.tiers.find((tier) => tier.tier === 'standard');
const mindful = ax?.tiers.find((tier) => tier.tier === 'mindful');
const superSmart = ax?.tiers.find((tier) => tier.tier === 'super-smart');

check('standard keeps the approved $99', standard?.priceUsd === 99);
check('mindful is standard x 3.5', mindful?.priceUsd === 346.5);
check('super-smart stays Custom (0)', superSmart?.priceUsd === 0);
check('mindful has finite runs', mindful?.limits.runsPerMonth === 10);
check('super-smart has finite runs', superSmart?.limits.runsPerMonth === 30);
check('mindful gets 4x standard credits', mindful?.limits.creditsPerMonth === 20);
check('super-smart gets 10x standard credits', superSmart?.limits.creditsPerMonth === 50);
check('super-smart is not purchasable', isUnpaidTier(superSmart?.priceUsd) === true);
check('mindful is purchasable after stage 3', isUnpaidTier(mindful?.priceUsd) === false);

/* ------------------------------ Все товары --------------------------------- */

/*
 * Семнадцать товаров: девять из 085/086 плюс AI Financial Analyst (миграция
 * 098), два анонса в статусе `draft` — Customer Insights Agent (110) и Eval
 * Agent (113), три анонса вертикалей: Legal, Support, Sales (118), Web3 Trust
 * Audit (120) и B2A Readiness Audit (123) — три разовых аудита на одном
 * сканере. Число проверяется явно, чтобы новая карточка не появилась «сама»
 * без обновления сида.
 */
check('seed has seventeen products', MARKETPLACE_SEED.length === 17);
for (const product of MARKETPLACE_SEED) {
  /*
   * Внутренние анонсы не продаются, поэтому правила тарифов к ним не
   * применяются: у `eval-agent` нет ни одного тарифа, и это его контракт
   * (иначе публичный каталог показал бы цену внутреннего инструмента).
   */
  if (product.category === 'internal') continue;

  const std = product.tiers.find((tier) => tier.tier === 'standard');
  const mid = product.tiers.find((tier) => tier.tier === 'mindful');
  const sup = product.tiers.find((tier) => tier.tier === 'super-smart');

  check(`${product.slug}: standard is priced`, (std?.priceUsd ?? 0) > 0);
  check(
    `${product.slug}: mindful = standard x 3.5`,
    mid?.priceUsd === roundUsd((std?.priceUsd ?? 0) * 3.5),
  );
  check(`${product.slug}: super-smart is Custom`, sup?.priceUsd === 0);
}

/*
 * Анонс живёт в сиде как `draft`: публичный каталог его не отдаёт, админка
 * видит. Проверяем сам факт статуса и утверждённую цену — это то, что нельзя
 * «поправить на глаз» в одном файле и забыть в миграции 109.
 */
const announced = MARKETPLACE_SEED.find((product) => product.slug === 'customer-insights');
check(
  'customer-insights is seeded as a draft at $149',
  announced?.status === 'draft' &&
    announced.tiers.find((tier) => tier.tier === 'standard')?.priceUsd === 149,
  `${announced?.status}/${announced?.tiers.find((tier) => tier.tier === 'standard')?.priceUsd}`,
);
check(
  'customer-insights is not featured and sits after the live shelf',
  announced?.featured === false && announced?.sortOrder === 110,
);

/*
 * Eval Agent — внутренний анонс. Тарифов нет намеренно: продавать нечего до
 * появления рантайма, а пустой `tiers` — это и есть «купить нельзя». Вместе со
 * статусом `draft` он держит карточку вне публичного каталога и вне checkout.
 */
const evalStub = MARKETPLACE_SEED.find((product) => product.slug === 'eval-agent');
check(
  'eval-agent is a draft internal agent stub',
  evalStub?.status === 'draft' &&
    evalStub.category === 'internal' &&
    evalStub.kind === 'agent' &&
    evalStub.agentSlug === 'eval-agent',
  `${evalStub?.status}/${evalStub?.category}/${evalStub?.kind}`,
);
check(
  'eval-agent has no sellable tiers yet',
  evalStub?.tiers.length === 0,
  String(evalStub?.tiers.length),
);
check(
  'eval-agent is not featured and sits after the announced shelf',
  evalStub?.featured === false && evalStub?.sortOrder === 120,
);

/*
 * Три анонса вертикалей (миграция 118). Контракт другой: `live`, потому что
 * карточка стоит в публичном каталоге, и `isBeta: false`, потому что раннего
 * доступа ещё нет. Продаваемость закрывает не статус, а `STUB_AGENT_SLUGS` —
 * поэтому проверяем оба поля сразу: живой товар без слага в списке стал бы
 * продаваемым агентом без рантайма.
 */
const { STUB_AGENT_SLUGS } = await import('../lib/agents/types.ts');
const ANNOUNCED_VERTICALS = [
  ['legal-doc-analyzer', 'legal', 199, 130],
  ['omnichannel-support', 'support', 149, 140],
  ['outbound-sales-hunter', 'sales', 99, 150],
] as const;

for (const [slug, category, priceUsd, sortOrder] of ANNOUNCED_VERTICALS) {
  const announcedStub = MARKETPLACE_SEED.find((product) => product.slug === slug);
  check(
    `${slug} is a published stub`,
    announcedStub?.status === 'live' &&
      announcedStub.isBeta === false &&
      announcedStub.kind === 'agent' &&
      announcedStub.category === category &&
      announcedStub.featured === false &&
      announcedStub.sortOrder === sortOrder,
    `${announcedStub?.status}/${announcedStub?.category}/${announcedStub?.isBeta}/${announcedStub?.sortOrder}`,
  );
  check(
    `${slug} is in STUB_AGENT_SLUGS, so it cannot be bought`,
    (STUB_AGENT_SLUGS as readonly string[]).includes(slug),
  );
  check(
    `${slug} keeps the approved $${priceUsd} and three tiers`,
    announcedStub?.tiers.length === 3 &&
      announcedStub.tiers.find((tier) => tier.tier === 'standard')?.priceUsd === priceUsd,
    `${announcedStub?.tiers.length}/${announcedStub?.tiers.find((tier) => tier.tier === 'standard')?.priceUsd}`,
  );
}

check(
  'applyStage3Pricing is idempotent',
  JSON.stringify(applyStage3Pricing(ax?.tiers ?? [])) === JSON.stringify(ax?.tiers ?? []),
);

/* -------------------------------- Копирайт --------------------------------- */

const ru = marketplaceCopy('ru');
const en = marketplaceCopy('en');
check('RU labels Super as Custom / Contact Sales', ru.limits.priceContactSales.length > 0);
check('EN labels Super as Custom / Contact Sales', en.limits.priceContactSales.includes('Contact Sales'));
check(
  'tier card shows the Custom label for super-smart',
  read('components/marketplace/checkout-modal.tsx').includes('priceContactSales'),
);
check(
  'checkout summary shows the Custom label',
  read('components/marketplace/checkout-summary.tsx').includes('priceContactSales'),
);

/* -------------------------------- Миграция --------------------------------- */

const migration = read('supabase/migrations/091_marketplace_prices_mindful.sql');
check('migration 091 exists', migration.length > 0);
check('migration computes mindful from standard', migration.includes('s.price_usd * 3.5'));
check('migration keeps super-smart at zero', /set price_usd = 0/.test(migration));
check('migration sets a 30-day term', migration.includes('term_days = 30'));
check('migration self-records 091', migration.includes("('091', '091_marketplace_prices_mindful')"));
check(
  '042 backfills 091',
  read('supabase/migrations/042_migration_guardian.sql').includes("'091', '091_marketplace_prices_mindful'"),
);

const stubMigration = read('supabase/migrations/118_marketplace_stub_agents.sql');
check(
  'migration 118 publishes the three announced stubs and registers itself',
  ANNOUNCED_VERTICALS.every(([slug]) => stubMigration.includes(`'${slug}'`)) &&
    /insert\s+into\s+public\.applied_migrations[\s\S]{0,120}?'118'/.test(stubMigration),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
