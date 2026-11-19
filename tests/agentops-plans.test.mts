// Тарифы AgentOps (Phase 3): каталог, квоты и статическая проводка.
//
// Проверяем то, что видит клиент в счёте: цены, лимиты, месячное окно и то,
// что ingest действительно упирается в квоту, а не пишет «принято» молча.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  AGENTOPS_PLANS,
  FREE_ACCOUNT_PLAN,
  betterPlan,
  clampRetention,
  isAgentOpsPlanSku,
  monthStartIso,
  planById,
  planBySku,
  planRank,
} from '../lib/agentops/plans.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------- Каталог ---------------------------------- */

const plans = Object.keys(AGENTOPS_PLANS);

check('four plans exist', plans.length === 4, plans.join(','));
check(
  'skus are unique and stable',
  new Set(plans.map((key) => AGENTOPS_PLANS[key as keyof typeof AGENTOPS_PLANS].sku)).size === 4,
);
check('free plan is free', AGENTOPS_PLANS.free.priceUsd === 0);
check('starter is $99', AGENTOPS_PLANS.starter.priceUsd === 99);
check('growth is $299', AGENTOPS_PLANS.growth.priceUsd === 299);
check('scale is $999', AGENTOPS_PLANS.scale.priceUsd === 999);
check(
  'event limits grow with price',
  AGENTOPS_PLANS.free.limits.eventsPerMonth < AGENTOPS_PLANS.starter.limits.eventsPerMonth &&
    AGENTOPS_PLANS.starter.limits.eventsPerMonth < AGENTOPS_PLANS.growth.limits.eventsPerMonth &&
    AGENTOPS_PLANS.growth.limits.eventsPerMonth < AGENTOPS_PLANS.scale.limits.eventsPerMonth,
);
check(
  'project limits grow with price',
  AGENTOPS_PLANS.free.limits.projects === 1 &&
    AGENTOPS_PLANS.scale.limits.projects === 20,
);
check(
  'retention stays inside the events table contract',
  AGENTOPS_PLANS.scale.limits.retentionDays === 365,
);
check('free has no status page', AGENTOPS_PLANS.free.limits.statusPages === false);
check('starter unlocks status page', AGENTOPS_PLANS.starter.limits.statusPages === true);

check('sku lookup works', planBySku('agentops-growth')?.id === 'growth');
check('unknown sku gives null', planBySku('agentops-nope') === null);
check('plan id fallback is free', planById('nope').id === 'free' && planById(null).id === 'free');
check('sku prefix detector', isAgentOpsPlanSku('agentops-starter') && !isAgentOpsPlanSku('os-base'));
check('plan rank ordering', planRank('free') < planRank('starter') && planRank('growth') < planRank('scale'));

const upgraded = betterPlan(FREE_ACCOUNT_PLAN, {
  plan: AGENTOPS_PLANS.starter,
  sku: 'agentops-starter',
  source: 'entitlement',
  expiresAt: null,
});
check('better plan wins', upgraded.plan.id === 'starter');
const downgraded = betterPlan(upgraded, {
  plan: AGENTOPS_PLANS.free,
  sku: 'agentops-free',
  source: 'entitlement',
  expiresAt: null,
});
check('worse plan does not replace', downgraded.plan.id === 'starter');

check('retention clamps to plan', clampRetention(AGENTOPS_PLANS.free, 90) === 7);
check('retention keeps a smaller value', clampRetention(AGENTOPS_PLANS.scale, 30) === 30);
check(
  'month starts at UTC midnight',
  monthStartIso(new Date('2026-11-19T23:59:00.000Z')) === '2026-11-01T00:00:00.000Z',
  monthStartIso(new Date('2026-11-19T23:59:00.000Z')),
);

/* ------------------------------- Миграция --------------------------------- */

const migration = read('supabase/migrations/132_agentops_plans.sql');
check('migration seeds four products', (migration.match(/'agentops-(free|starter|growth|scale)'/g) ?? []).length >= 4);
check('migration uses subscription kind', migration.includes("'subscription'"));
check('migration stores quotas in limits', migration.includes('eventsPerMonth'));
check('migration is idempotent', migration.includes('on conflict (slug) do update'));
check('migration self-registers', /insert into public\.applied_migrations[\s\S]{0,120}'132'/.test(migration));

/* -------------------------------- Проводка -------------------------------- */

const ingest = read('app/api/agentops/v1/events/route.ts');
check('ingest reads the account plan', ingest.includes('agentOpsPlanForAccount'));
check('ingest counts monthly usage', ingest.includes('monthlyEventUsage'));
check('ingest answers 429 on quota', ingest.includes('429'));
check('ingest reports skipped events honestly', ingest.includes('quotaSkipped'));
check('ingest exposes usage headers', ingest.includes("'x-agentops-limit'") && ingest.includes("'x-agentops-used'"));

const projects = read('app/api/agentops/projects/route.ts');
check('project limit comes from the plan', projects.includes('agentOpsPlanForAccount'));
check('project retention clamps to the plan', projects.includes('clampRetention'));

const usage = read('app/api/agentops/usage/route.ts');
check('usage route is tenant-guarded', usage.includes('withAgentOpsTenant'));
check('usage route reports the month', usage.includes('monthStartIso'));
check('usage route keeps the studio unlimited', usage.includes("scope: 'studio'") && usage.includes('unlimited: true'));
check('usage route exposes plan limits', usage.includes('limits: plan.plan.limits'));

const store = read('lib/agentops/store.ts');
check('store resolves the plan', store.includes('agentOpsPlanForAccount'));
check('store counts the month', store.includes('monthlyEventUsage'));
check('expired entitlement falls back to free', store.includes('expiresMs <= now'));

const docs = read('docs/03-development/AGENTOPS.md');
check('docs describe the plans', docs.includes('AgentOps Starter') && docs.includes('eventsPerMonth'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
