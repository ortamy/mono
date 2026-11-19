// Вкладка «AgentOps»: чистые агрегаты дашборда + статическая проводка в админку.
//
// Проверяем то, что нельзя увидеть «на глаз»:
//   • деньги считаются только по settled, у failed сумма — не выручка;
//   • identity coverage и verified coverage не путаются с выдуманными именами;
//   • окно отсекает старые события, дневной ряд строится по дням Тбилиси;
//   • топ агентов включает «Unknown agent», чтобы доли сходились;
//   • Pareto считается от ошибок, а не от всех вызовов;
//   • вкладка реально вшита в TABS, панель, словари и API под withAdmin.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

import {
  buildAgentOpsAdminOverview,
  loadAgentOpsAdminOverview,
  percentile,
  type AgentOpsAdminActorRow,
  type AgentOpsAdminEventRow,
} from '../lib/admin/agentops.ts';
import type { AgentOpsProject } from '../lib/agentops/types.ts';
import { adminMessages } from '../lib/admin-i18n.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const NOW = new Date('2026-11-19T12:00:00.000Z');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------- Фикстуры -------------------------------- */

const PROJECT: AgentOpsProject = {
  id: 'project-1',
  accountId: null,
  slug: 'mono-main',
  name: 'mono. API',
  kind: 'first_party',
  environment: 'production',
  status: 'active',
  retentionDays: 90,
  samplingRate: 1,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
};

const ACTORS: AgentOpsAdminActorRow[] = [
  {
    id: 'actor-support',
    identity_key: 'id:urn:agent:acme:support-bot',
    display_name: 'SupportBot',
    operator: 'acme.com',
    framework: 'langgraph',
    trust_tier: 1,
    identity_source: 'claim',
    last_seen_at: '2026-11-19T10:00:00.000Z',
  },
  {
    id: 'actor-paid',
    identity_key: 'wallet:eip155:8453:0xabc',
    display_name: 'PaidBot',
    operator: null,
    framework: null,
    trust_tier: 2,
    identity_source: 'wallet',
    last_seen_at: '2026-11-17T09:00:00.000Z',
  },
];

function event(overrides: Partial<AgentOpsAdminEventRow> = {}): AgentOpsAdminEventRow {
  return {
    occurred_at: '2026-11-19T10:00:00.000Z',
    status_code: 200,
    status_class: '2xx',
    route: '/v1/search',
    method: 'POST',
    latency_ms: 100,
    agent_actor_id: 'actor-support',
    identity_tier: 1,
    identity_source: 'claim',
    payment_status: 'settled',
    amount_usd: 0.01,
    decline_code: null,
    ...overrides,
  };
}

const EVENTS: AgentOpsAdminEventRow[] = [
  event(),
  event({
    occurred_at: '2026-11-19T09:00:00.000Z',
    status_code: 429,
    status_class: '4xx',
    latency_ms: 200,
    payment_status: 'required',
    amount_usd: null,
    decline_code: 'rate_limited',
  }),
  event({
    occurred_at: '2026-11-18T09:00:00.000Z',
    status_code: 500,
    status_class: '5xx',
    latency_ms: 300,
    agent_actor_id: null,
    identity_tier: 0,
    identity_source: 'none',
    payment_status: 'none',
    amount_usd: null,
    decline_code: 'upstream_5xx',
  }),
  event({
    occurred_at: '2026-11-17T09:00:00.000Z',
    status_code: 200,
    status_class: '2xx',
    latency_ms: 400,
    agent_actor_id: 'actor-paid',
    identity_tier: 2,
    identity_source: 'wallet',
    payment_status: 'settled',
    amount_usd: 0.02,
    decline_code: null,
  }),
  // Старше семидневного окна: в 7-дневный срез не входит.
  event({
    occurred_at: '2026-11-01T09:00:00.000Z',
    status_code: 401,
    status_class: '4xx',
    latency_ms: 50,
    agent_actor_id: 'actor-paid',
    identity_tier: 2,
    identity_source: 'wallet',
    payment_status: 'none',
    amount_usd: null,
    decline_code: 'auth_invalid',
  }),
];

function build(days: number, events: AgentOpsAdminEventRow[] = EVENTS) {
  return buildAgentOpsAdminOverview({
    events,
    actors: ACTORS,
    projects: [PROJECT],
    project: PROJECT,
    windowDays: days,
    now: NOW,
    truncated: true,
  });
}

/* ------------------------------- Агрегаты --------------------------------- */

const week = build(7);
const totals = week.totals;

check('source is supabase', week.source === 'supabase');
check('project is resolved', week.project?.slug === 'mono-main');
check('window is 7 days', week.windowDays === 7 && week.daily.length === 7);
check('truncated is passed through', week.truncated === true);
check('calls count only events inside the window', totals.calls === 4, String(totals.calls));
check('success counts 2xx only', totals.success === 2, String(totals.success));
check('errors count 4xx and 5xx', totals.errors === 2, String(totals.errors));
check('success rate is 50%', totals.successRatePct === 50, String(totals.successRatePct));
check('p50 latency', totals.p50Ms === 200, String(totals.p50Ms));
check('p95 latency', totals.p95Ms === 400, String(totals.p95Ms));
check('unique agents exclude unknown', totals.uniqueAgents === 2, String(totals.uniqueAgents));
check('unknown calls are counted separately', totals.unknownCalls === 1, String(totals.unknownCalls));
check('identity coverage is 75%', totals.identityCoveragePct === 75, String(totals.identityCoveragePct));
check('verified coverage is 25%', totals.verifiedCoveragePct === 25, String(totals.verifiedCoveragePct));
check('settled USD sums only settled', totals.settledUsd === 0.03, String(totals.settledUsd));
check('settled calls', totals.settledCalls === 2, String(totals.settledCalls));
check('402 attempts are required', totals.requiredCalls === 1, String(totals.requiredCalls));
check('failed payments are zero here', totals.failedCalls === 0);

const day19 = week.daily.find((point) => point.date === '2026-11-19');
check('daily bucket keeps the day', day19?.calls === 2 && day19?.errors === 1, JSON.stringify(day19));
const day17 = week.daily.find((point) => point.date === '2026-11-17');
check('daily revenue is bucketed', day17?.settledUsd === 0.02, JSON.stringify(day17));

check('top agents include unknown', week.topAgents.length === 3, String(week.topAgents.length));
check('top agent is the busiest', week.topAgents[0]?.name === 'SupportBot', week.topAgents[0]?.name);
check('unknown agent is last', week.topAgents[2]?.name === 'Unknown agent', week.topAgents[2]?.name);
check(
  'shares add up to 100',
  week.topAgents.reduce((sum, agent) => sum + agent.sharePct, 0) === 100,
  String(week.topAgents.reduce((sum, agent) => sum + agent.sharePct, 0)),
);
check('verified tier is preserved', week.topAgents[1]?.tier === 2, String(week.topAgents[1]?.tier));

check('failures count only errors', week.failures.length === 2, String(week.failures.length));
check(
  'failure share is relative to errors',
  week.failures[0]?.sharePct === 50 && week.failures[1]?.sharePct === 50,
  JSON.stringify(week.failures.map((row) => row.sharePct)),
);
check('failure keeps last seen', Boolean(week.failures[0]?.lastSeenAt));

check('recent keeps the window order', week.recent.length === 4, String(week.recent.length));
check(
  'recent is newest first',
  week.recent[0]?.occurredAt === '2026-11-19T10:00:00.000Z',
  week.recent[0]?.occurredAt,
);
check('recent resolves the agent name', week.recent[0]?.agentName === 'SupportBot');
check('recent marks unknown agent', week.recent[2]?.agentName === 'Unknown agent');

const month = build(30);
check('30-day window includes older events', month.totals.calls === 5, String(month.totals.calls));
check('30-day daily series has 30 points', month.daily.length === 30);

check('percentile of empty is null', percentile([], 95) === null);
check('percentile of one value', percentile([42], 95) === 42);
check('percentile picks the upper bound', percentile([1, 2, 3, 4], 95) === 4);

const empty = build(7, []);
check('empty events give no success rate', empty.totals.successRatePct === null);
check('empty events keep the daily skeleton', empty.daily.length === 7);
check('empty events have no top agents', empty.topAgents.length === 0);

/* ------------------------- Недоступное хранилище -------------------------- */

const unavailable = await loadAgentOpsAdminOverview({ days: 7 });
check('no supabase is an honest unavailable source', unavailable.source === 'unavailable');
check('unavailable has no project', unavailable.project === null);
check('unavailable keeps the requested window', unavailable.windowDays === 7);
check('unavailable daily has 7 points', unavailable.daily.length === 7);
check('unavailable is not a zero-success measurement', unavailable.totals.successRatePct === null);

/* -------------------------------- Проводка -------------------------------- */

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const dashboard = read('components/admin/admin-dashboard.tsx');
check('tab id is declared', dashboard.includes("| 'agentops'"));
check(
  'tab is wired into TABS with an icon',
  dashboard.includes("{ id: 'agentops', icon: Gauge }"),
);
check(
  'tab order keeps money first',
  dashboard.indexOf("id: 'payments'") < dashboard.indexOf("id: 'agentops'") &&
    dashboard.indexOf("id: 'agentops'") < dashboard.indexOf("id: 'funnels'"),
);
check(
  'panel is mounted',
  dashboard.includes('<AgentOpsPanel active={activeTab === \'agentops\'} />'),
);
check('deep link is mapped to the tab', dashboard.includes("'/admin/agentops': 'agentops'"));
check('tab path is canonical', dashboard.includes("if (tab === 'agentops') return '/admin/agentops/';"));

const panel = read('components/admin/agentops-panel.tsx');
check('panel loads through the admin client', panel.includes('fetchAdminAgentOps'));
check('panel is aria-labelled', panel.includes('aria-labelledby="admin-heading-agentops"'));
check('panel renders the period switch', panel.includes('aria-pressed={days === value}'));
check('panel does not import the server store', !panel.includes("from '@/lib/agentops/store'"));

const page = read('app/admin/(panel)/agentops/page.tsx');
check('deep-link page opens the tab', page.includes('initialTab="agentops"'));
check('deep-link page is noindex', page.includes('index: false'));

const api = read('app/api/admin/agentops/route.ts');
check('api is guarded by the admin wrapper', api.includes('withAdmin'));
check('api validates the window', api.includes('AGENTOPS_ADMIN_WINDOWS'));
check('api maps missing migration to 503', api.includes('MISSING_TABLE') && api.includes('503'));

const client = read('lib/admin/client.ts');
check('client exposes the fetcher', client.includes('fetchAdminAgentOps'));
check('client keeps the server module out of the bundle', client.includes("import type { AgentOpsAdminOverview } from './agentops'"));

const ru = adminMessages('ru');
const en = adminMessages('en');
check(
  'tab copy exists in both languages',
  Boolean(ru.shell.tabs.agentops?.label && en.shell.tabs.agentops?.label),
  `${ru.shell.tabs.agentops?.label}/${en.shell.tabs.agentops?.label}`,
);
check(
  'tab copy has title and description',
  Boolean(
    ru.shell.tabs.agentops.title &&
      ru.shell.tabs.agentops.description &&
      en.shell.tabs.agentops.title &&
      en.shell.tabs.agentops.description,
  ),
);
check('panel copy exists in both languages', Boolean(ru.agentops.heading && en.agentops.heading));
check(
  'panel copy explains claim vs verified',
  ru.agentops.coverageHint.includes('Phase 4') && en.agentops.coverageHint.includes('Phase 4'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
