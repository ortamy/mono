// Синхронизация витрины: `scripts/sync-catalog.ts` — единственный источник
// `public/llms.txt` и `data/marketplace.ts`. Тест статический: ни сети, ни
// Supabase — генератор прогоняется на committed snapshot.
//
// Сторожит три вещи, которые легко разъедутся без ручного вмешательства:
//   • три разовых аудита (AEO, Web3 Trust, B2A) есть в llms.txt и в сиде
//     с актуальными ценами;
//   • файлы воспроизводятся генератором из snapshot (идемпотентность), то есть
//     после `npm run build` не появится незакоммиченный дифф;
//   • prebuild действительно запускает синк.
import { readFileSync } from 'node:fs';

import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import { mergeCatalog, renderLlms, renderMarketplace } from '../scripts/sync-catalog.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const llms = read('public/llms.txt');
const seedSource = read('data/marketplace.ts');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const bySlug = new Map(MARKETPLACE_SEED.map((product) => [product.slug, product]));

/* --------------------- Критерий: AEO, Web3 Trust, B2A --------------------- */

const AUDITS = [
  ['aeo-auditor', 49],
  ['web3-trust-audit', 149],
  ['b2a-readiness-audit', 149],
] as const;

for (const [slug, price] of AUDITS) {
  const product = bySlug.get(slug);
  const line = llms.split('\n').find((item) => item.includes(`/agents/${slug}/`)) ?? '';

  check(`seed keeps ${slug}`, product !== undefined);
  check(
    `seed sells ${slug} at $${price}`,
    product?.status === 'live' && product?.tiers.some((tier) => tier.priceUsd === price),
    `${product?.status}`,
  );
  check(`llms.txt links ${slug}`, line.includes(`https://getmono.site/agents/${slug}/`));
  check(`llms.txt prices ${slug} at $${price}`, line.includes(`$${price}`), line.slice(0, 120));
}

check(`llms.txt doesn't advertise dead draft pages`, !llms.includes('/agents/cro-inspector/'));

/* --------------------------- Сгенерированные файлы ------------------------ */

check(
  'llms.txt keeps the llms.txt header and catalog section',
  llms.startsWith('# mono.\n') && llms.includes('\n## Каталог AI-агентов\n'),
);
check(
  'llms.txt no longer carries the stale hardcoded price range',
  !llms.includes('от $79 до $299'),
);
check(
  'marketplace seed carries the generated header',
  seedSource.includes('ВНИМАНИЕ: файл сгенерирован') &&
    seedSource.includes('scripts/sync-catalog.ts'),
);
check('catalog snapshot exists', read('data/catalog-snapshot.json').length > 0);

/* ----------------------- Воспроизводимость и идемпотентность -------------- */

interface SnapshotFile {
  version: number;
  source: string;
  products: typeof MARKETPLACE_SEED;
}

const snapshot = JSON.parse(read('data/catalog-snapshot.json')) as SnapshotFile;
const catalog = mergeCatalog(MARKETPLACE_SEED, snapshot.products);

check('snapshot has products', snapshot.products.length > 0);
check(
  'llms.txt is reproducible from the generator',
  renderLlms(catalog) === llms,
);
check(
  'data/marketplace.ts is reproducible from the generator',
  renderMarketplace(catalog) === seedSource,
);

const first = JSON.stringify(catalog);
const second = JSON.stringify(mergeCatalog(MARKETPLACE_SEED, snapshot.products));
check('merge is idempotent (same input → same catalog)', first === second);

const slugs = catalog.map((product) => product.slug);
check('catalog has no duplicate slugs', new Set(slugs).size === slugs.length);

/* --------------------------- Новый товар из БД ---------------------------- */

const source = MARKETPLACE_SEED[0];
const fresh = {
  ...structuredClone(source),
  id: '00000000-0000-4000-8000-000000000000',
  slug: 'new-live-agent',
  status: 'live' as const,
  kind: 'agent' as const,
  sortOrder: 999,
};
const withFresh = mergeCatalog(MARKETPLACE_SEED, [fresh]);
check(
  'a new live agent from the DB lands on the shelf automatically',
  withFresh.some((product) => product.slug === 'new-live-agent'),
);

const draftOnly = { ...fresh, slug: 'draft-only-agent', status: 'draft' as const };
check(
  'draft products from the DB are not published to the fallback',
  !mergeCatalog(MARKETPLACE_SEED, [draftOnly]).some(
    (product) => product.slug === 'draft-only-agent',
  ),
);

/* -------------------------------- prebuild -------------------------------- */

check(
  'prebuild runs the catalog sync',
  pkg.scripts.prebuild === 'tsx scripts/sync-catalog.ts',
  pkg.scripts.prebuild,
);
check('manual sync command exists', pkg.scripts['sync:catalog'] === 'tsx scripts/sync-catalog.ts');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
