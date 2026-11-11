// Профиль отчёта «Web3 Trust Audit»: акцент без изменения рубрики.
//
// Сторожит ровно обещание продукта и запрет из ТЗ:
//   1. приоритет профиля — Organization → sameAs → FAQPage → llms.txt;
//   2. топ-3 и план действий Web3 начинаются с Organization/sameAs, даже если
//      H1 потерял больше баллов;
//   3. AEO-профиль остаётся прежним: топ-3 — из `audit.topIssues`, план — по
//      потерянным баллам (старые отчёты не меняются);
//   4. балл, чек-лист и trust-сводка не подменяют общий скор;
//   5. миграция 120 и файловый сид описывают один и тот же товар.
//
// Тест статический и без БД: Supabase здесь не нужен.
import { readFileSync } from 'node:fs';

import { buildClientReport } from '../lib/admin/aeo/build.ts';
import {
  profileForProductSlug,
  rankFailedChecks,
  trustSignalSummary,
} from '../lib/admin/aeo/profiles.ts';
import type { AeoReportProfileId } from '../lib/admin/aeo/types.ts';
import type { AuditCheckResult, AuditResponse } from '../lib/aeo-audit/types.ts';
import { MARKETPLACE_SEED } from '../data/marketplace.ts';
import { ONE_TIME_PRODUCT_SLUGS } from '../lib/marketplace/purchase-mode.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function result(
  partial: Pick<AuditCheckResult, 'id' | 'category' | 'weight' | 'points' | 'status'>,
  evidence = '',
): AuditCheckResult {
  return { ...partial, evidence };
}

/** Сайт, где Organization, sameAs и H1 провалены: этого достаточно для акцента. */
const organization = result(
  { id: 'jsonld_organization', category: 'schema', weight: 5, points: 0, status: 'fail' },
  'schema: no Organization/LocalBusiness',
);
const sameAs = result(
  { id: 'jsonld_sameas', category: 'schema', weight: 2, points: 0, status: 'fail' },
  'schema: no sameAs',
);
const faq = result(
  { id: 'jsonld_faq', category: 'schema', weight: 4, points: 0, status: 'fail' },
  'schema: no FAQPage',
);
const llms = result(
  { id: 'llms_txt', category: 'llms', weight: 8, points: 8, status: 'pass' },
  'llms.txt: 212 chars',
);
const h1 = result(
  { id: 'heading_structure', category: 'structure', weight: 5, points: 0, status: 'fail' },
  'H1 count: 0',
);
const contact = result(
  { id: 'contact', category: 'trust', weight: 6, points: 6, status: 'pass' },
  'contact links: 2',
);

function audit(
  checks: AuditCheckResult[],
  topIssues: AuditResponse['topIssues'],
): AuditResponse {
  return {
    ok: true,
    version: 'aeo-readiness-v1',
    readable: true,
    score: 60,
    band: 'watch',
    categories: [],
    checks,
    topIssues,
    meta: { httpStatus: 200, jsRendered: false, truncated: false },
    checkedAt: '2026-11-12T10:00:00.000Z',
    url: { requested: 'https://project.xyz', final: 'https://project.xyz/' },
  };
}

/* ------------------------------- профили ---------------------------------- */

check(
  'web3-trust привязан к товару web3-trust-audit',
  profileForProductSlug('web3-trust-audit').id === 'web3-trust',
);
check('aeo-аудитор остаётся на профиле aeo', profileForProductSlug('aeo-auditor').id === 'aeo');
check('незнакомый слаг — безопасный AEO-профиль', profileForProductSlug('nope').id === 'aeo');

const web3 = profileForProductSlug('web3-trust-audit');
check(
  'приоритет профиля: Organization → sameAs → FAQ → llms.txt',
  web3.priorityChecks.slice(0, 4).join(',') ===
    'jsonld_organization,jsonld_sameas,jsonld_faq,llms_txt',
  web3.priorityChecks.slice(0, 4).join(','),
);
check('у AEO-профиля пересборки нет', profileForProductSlug('aeo-auditor').rerank === false);

/* ------------------------------- ранжирование ----------------------------- */

const checks = [h1, organization, sameAs, faq, llms, contact];
const ranked = rankFailedChecks(checks, web3);
check(
  'рангер ставит Organization и sameAs выше H1',
  ranked[0]?.id === 'jsonld_organization' &&
    ranked[1]?.id === 'jsonld_sameas' &&
    ranked.indexOf(h1) > 1,
  ranked.map((item) => item.id).join(','),
);
check(
  'рангер не тащит пройденные и недоступные проверки',
  ranked.every((item) => item.status !== 'pass') &&
    !ranked.some((item) => item.id === 'llms_txt' || item.id === 'contact'),
);

const summary = trustSignalSummary(checks, web3);
check(
  'trust-сводка считается только по сигналам профиля',
  summary.rows.length === 5 &&
    summary.weight === 25 &&
    summary.points === 14 &&
    summary.percent === 56 &&
    summary.passed === 2,
  `${summary.points}/${summary.weight} = ${summary.percent}`,
);

/* --------------------------- отчёт: два лица ------------------------------- */

const topIssues: AuditResponse['topIssues'] = [
  { id: 'heading_structure', points: 5, severity: 'high' },
  { id: 'jsonld_organization', points: 5, severity: 'high' },
  { id: 'jsonld_sameas', points: 2, severity: 'low' },
];
// Для AEO важен исходный порядок проверок: так же, как их вернула рубрика.
const aeoAudit = audit([h1, organization, sameAs, faq], topIssues);

const aeoReport = buildClientReport({ audit: aeoAudit });
check(
  'AEO: топ-3 остаётся из topIssues (H1 первым)',
  aeoReport.impact.items.map((item) => item.checkId).join(',') ===
    'heading_structure,jsonld_organization,jsonld_sameas',
  aeoReport.impact.items.map((item) => item.checkId).join(','),
);
check(
  'AEO: план действий по потерянным баллам, H1 первым',
  aeoReport.actionPlan[0]?.checkId === 'heading_structure',
  aeoReport.actionPlan.map((item) => item.checkId).join(','),
);
check('AEO: профиль в отчёте — aeo', aeoReport.profile === 'aeo');

const web3Audit = audit([h1, organization, sameAs, faq], topIssues);
const web3Report = buildClientReport({
  audit: web3Audit,
  profile: 'web3-trust' satisfies AeoReportProfileId,
});
check(
  'Web3: топ-3 начинается с Organization и sameAs',
  web3Report.impact.items[0]?.checkId === 'jsonld_organization' &&
    web3Report.impact.items[1]?.checkId === 'jsonld_sameas',
  web3Report.impact.items.map((item) => item.checkId).join(','),
);
check(
  'Web3: план действий тоже начинается с Organization',
  web3Report.actionPlan[0]?.checkId === 'jsonld_organization',
  web3Report.actionPlan.map((item) => item.checkId).join(','),
);
check('Web3: профиль в отчёте — web3-trust', web3Report.profile === 'web3-trust');
check(
  'акцент не меняет общий балл и чек-лист',
  web3Report.score === aeoReport.score &&
    web3Report.checks.length === aeoReport.checks.length &&
    web3Report.impact.headlineUsd?.high === aeoReport.impact.headlineUsd?.high,
);
check(
  'trustNote и trustTitle описывают акцент, а не второй балл',
  web3.trustNote.ru.includes('не второй балл') && Boolean(web3.trustTitle.en),
);

/* ------------------------- миграция, сид, оплата --------------------------- */

const migration = read('supabase/migrations/120_web3_trust_audit.sql');
check(
  'миграция снимает agent_uidx с обоснованием',
  migration.includes('drop index if exists public.marketplace_products_agent_uidx') &&
    migration.includes('Почему снимаем уникальный индекс'),
);
check(
  'миграция добавляет profile в aeo_reports',
  migration.includes("add column if not exists profile text not null default 'aeo'"),
);
check(
  'миграция создаёт товар и цену $149',
  migration.includes("'web3-trust-audit'") &&
    migration.includes("'client-aeo-auditor'") &&
    migration.includes("'standard', 'Standard', 149"),
);
check(
  'миграция саморегистрируется в журнале',
  /insert\s+into\s+public\.applied_migrations[\s\S]{0,120}?'120'/.test(migration),
);

const seedProduct = MARKETPLACE_SEED.find((item) => item.slug === 'web3-trust-audit');
check(
  'сид содержит товар Standard $149, assisted, без беты',
  Boolean(seedProduct) &&
    seedProduct?.deliveryMode === 'assisted' &&
    seedProduct?.isBeta === false &&
    seedProduct?.tiers.find((tier) => tier.tier === 'standard')?.priceUsd === 149,
  JSON.stringify(
    seedProduct?.tiers.map((tier) => `${tier.tier}:${tier.priceUsd}`),
  ),
);
check(
  'оба разовых SKU продаются без Agent OS',
  (ONE_TIME_PRODUCT_SLUGS as readonly string[]).includes('web3-trust-audit') &&
    (ONE_TIME_PRODUCT_SLUGS as readonly string[]).includes('aeo-auditor'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
