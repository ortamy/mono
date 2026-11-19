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
  buildAgentOpsAgentDetail,
  buildAgentOpsRequests,
  loadAgentOpsAdminOverview,
  normalizeAdminWindow,
  percentile,
  UNKNOWN_AGENT_KEY,
  type AgentOpsAdminActorRow,
  type AgentOpsAdminEventRow,
} from '../lib/admin/agentops.ts';
import {
  agentOpsCsvFilename,
  buildAgentOpsDailyCsv,
  buildAgentOpsEventsCsv,
  csvCell,
} from '../lib/admin/agentops-csv.ts';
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
    first_seen_at: '2026-11-17T08:00:00.000Z',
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
    first_seen_at: '2026-11-16T08:00:00.000Z',
    last_seen_at: '2026-11-17T09:00:00.000Z',
  },
];

function event(overrides: Partial<AgentOpsAdminEventRow> = {}): AgentOpsAdminEventRow {
  return {
    id: 'event-1',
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
    raw_claims: { name: 'Support Bot', version: '2.3.1' },
    ...overrides,
  };
}

const EVENTS: AgentOpsAdminEventRow[] = [
  event(),
  event({
    id: 'event-2',
    occurred_at: '2026-11-19T09:00:00.000Z',
    status_code: 429,
    status_class: '4xx',
    latency_ms: 200,
    payment_status: 'required',
    amount_usd: null,
    decline_code: 'rate_limited',
    raw_claims: null,
  }),
  event({
    id: 'event-3',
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
    raw_claims: null,
  }),
  event({
    id: 'event-4',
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
    raw_claims: null,
  }),
  // Старше семидневного окна: в 7-дневный срез не входит.
  event({
    id: 'event-5',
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
    raw_claims: null,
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

/* --------------------------- Запросы и паспорт ---------------------------- */

const requestsAll = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: {},
});
check('requests keep only the window', requestsAll.total === 4, String(requestsAll.total));
check('requests are newest first', requestsAll.rows[0]?.occurredAt === '2026-11-19T10:00:00.000Z');
check('requests expose the agent passport key', requestsAll.rows[0]?.agentKey === 'actor-support');
check('request facets list three agents', requestsAll.filters.agents.length === 3);
check('request facets lead with the busiest', requestsAll.filters.agents[0]?.name === 'SupportBot');
check(
  'request facets list status classes',
  requestsAll.filters.statusClasses.map((row) => row.value).join(',') === '2xx,4xx,5xx',
  requestsAll.filters.statusClasses.map((row) => row.value).join(','),
);
check('request facets list decline codes', requestsAll.filters.declineCodes.length === 2);

const paged = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { limit: 2, offset: 0 },
});
check('pagination returns the page size', paged.rows.length === 2, String(paged.rows.length));
check('pagination keeps the total', paged.total === 4);

const pageTwo = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { limit: 2, offset: 2 },
});
check('second page does not repeat rows', pageTwo.rows[0]?.occurredAt === '2026-11-18T09:00:00.000Z');

const byStatus = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { statusClass: '4xx' },
});
check('filter by status class', byStatus.total === 1 && byStatus.rows[0]?.statusCode === 429);

const byAgent = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { agentKey: 'actor-support' },
});
check('filter by agent', byAgent.total === 2);

const byUnknown = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { agentKey: UNKNOWN_AGENT_KEY },
});
check('filter by unknown identity', byUnknown.total === 1);

const byRoute = buildAgentOpsRequests({
  events: EVENTS,
  actors: ACTORS,
  windowDays: 7,
  now: NOW,
  query: { route: 'SEARCH' },
});
check('route filter is case-insensitive', byRoute.total === 4);

const support = buildAgentOpsAgentDetail({
  events: EVENTS,
  actors: ACTORS,
  agentKey: 'actor-support',
  windowDays: 7,
  now: NOW,
});
check('passport finds the agent', support !== null);
check('passport calls', support?.calls === 2, String(support?.calls));
check('passport errors', support?.errors === 1);
check('passport success rate', support?.successRatePct === 50, String(support?.successRatePct));
check('passport share of all calls', support?.sharePct === 50, String(support?.sharePct));
check('passport exposes identity key', support?.identityKey === 'id:urn:agent:acme:support-bot');
check('passport keeps claims', (support?.claims ?? []).length === 2, String((support?.claims ?? []).length));
check('passport groups routes', support?.routes.length === 1, String(support?.routes.length));
check('passport recent is agent-only', support?.recent.length === 2);
check('passport first seen prefers the actor record', support?.firstSeenAt === '2026-11-17T08:00:00.000Z');

const unknownDetail = buildAgentOpsAgentDetail({
  events: EVENTS,
  actors: ACTORS,
  agentKey: UNKNOWN_AGENT_KEY,
  windowDays: 7,
  now: NOW,
});
check('unknown passport exists', unknownDetail?.calls === 1);
check('unknown passport has no identity', unknownDetail?.identityKey === null);
check('unknown passport has no claims', (unknownDetail?.claims ?? []).length === 0);

const missingAgent = buildAgentOpsAgentDetail({
  events: EVENTS,
  actors: ACTORS,
  agentKey: 'nope',
  windowDays: 7,
  now: NOW,
});
check('missing agent gives null', missingAgent === null);

check('window normalizer keeps 7', normalizeAdminWindow(7) === 7);
check('window normalizer clamps unknown values', normalizeAdminWindow(5) === 30);

/* --------------------------------- CSV ------------------------------------ */

check('csv escapes formulas', csvCell('=cmd|calc') === "'=cmd|calc", csvCell('=cmd|calc'));
check('csv guards plus and minus', csvCell('+1') === "'+1" && csvCell('-1') === "'-1");
check('csv quotes commas', csvCell('a,b') === '"a,b"');
check('csv doubles quotes', csvCell('he"llo') === '"he""llo"');
check('csv keeps numbers', csvCell(42) === '42');

const csvMeta = {
  projectSlug: 'mono-main',
  projectName: 'mono. API',
  windowDays: 7,
  generatedAt: NOW.toISOString(),
};

const dailyCsv = buildAgentOpsDailyCsv(week, csvMeta);
check('daily csv starts with BOM', dailyCsv.charCodeAt(0) === 0xfeff);
check('daily csv has a header', dailyCsv.includes('identity_coverage_pct'));
check('daily csv has totals', dailyCsv.includes('TOTAL'));
check('daily csv uses CRLF', dailyCsv.includes('\r\n'));
check('daily csv carries settled totals', dailyCsv.includes('0.03'));
check('daily csv has one row per day', (dailyCsv.match(/^2026-11-/gm) ?? []).length === 7, String((dailyCsv.match(/^2026-11-/gm) ?? []).length));

const eventsCsv = buildAgentOpsEventsCsv(requestsAll.rows, csvMeta);
check('events csv has the header', eventsCsv.includes('occurred_at,method,route'));
check('events csv resolves agent names', eventsCsv.includes('SupportBot'));
check('events csv keeps settled amounts', eventsCsv.includes('0.010000'));

const injectionCsv = buildAgentOpsEventsCsv(
  [
    {
      id: 'x',
      agentKey: 'a',
      occurredAt: NOW.toISOString(),
      route: '/v1/search',
      method: 'POST',
      statusCode: 200,
      statusClass: '2xx',
      latencyMs: 1,
      agentName: '=HYPERLINK("http://evil")',
      tier: 1,
      paymentStatus: 'none',
      amountUsd: null,
      declineCode: null,
    },
  ],
  csvMeta,
);
check('events csv neutralizes formulas in data', injectionCsv.includes("'=HYPERLINK"), injectionCsv.slice(0, 120));

check(
  'csv filename is safe',
  /^agentops-mono-main-7d-\d{4}-\d{2}-\d{2}-events\.csv$/.test(agentOpsCsvFilename(csvMeta, 'events')),
  agentOpsCsvFilename(csvMeta, 'events'),
);
check(
  'csv filename strips unsafe project slugs',
  agentOpsCsvFilename({ ...csvMeta, projectSlug: '../evil path' }, 'summary').includes('---evil-path'),
  agentOpsCsvFilename({ ...csvMeta, projectSlug: '../evil path' }, 'summary'),
);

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
check('client keeps the server module out of the bundle', client.includes("AgentOpsAdminOverview,") && client.includes("} from './agentops'"));
check('client exposes requests and passport', client.includes('fetchAdminAgentOpsRequests') && client.includes('fetchAdminAgentOpsAgent'));
check('client exposes the csv link builder', client.includes('agentOpsExportHref'));

/* ------------------------------ Phase 2 wiring ----------------------------- */

const requestsApi = read('app/api/admin/agentops/requests/route.ts');
check('requests api is guarded', requestsApi.includes('withAdmin'));
check('requests api validates filters', requestsApi.includes('statusClass'));
check('requests api caps the page size', requestsApi.includes('limit: z.number().int().min(1).max(500)'));

const agentApi = read('app/api/admin/agentops/agent/route.ts');
check('agent api is guarded', agentApi.includes('withAdmin'));
check('agent api returns 404 for unknown agents', agentApi.includes('404'));

const exportApi = read('app/api/admin/agentops/export/route.ts');
check('export api is guarded', exportApi.includes('withAdmin'));
check('export api serves csv', exportApi.includes('text/csv'));
check('export api caps rows', exportApi.includes('MAX_EXPORT_ROWS'));
check('export api supports summary and events', exportApi.includes("=== 'events'"));

const requestsPanel = read('components/admin/agentops/requests.tsx');
check('requests panel paginates', requestsPanel.includes('PAGE_SIZE') && requestsPanel.includes('offset'));
check('requests panel links to the passport', requestsPanel.includes('onOpenAgent(row.agentKey)'));
check('requests panel exports csv', requestsPanel.includes('agentOpsExportHref'));

const passportPanel = read('components/admin/agentops/passport.tsx');
check('passport shows identity evidence', passportPanel.includes('identityKey') && passportPanel.includes('claims'));
check('passport warns about unknown agents', passportPanel.includes('unknownHint'));

check('panel wires the requests view', panel.includes('<AgentOpsRequests'));
check('panel wires the passport view', panel.includes('<AgentOpsPassport'));
check('panel has overview/requests sub-tabs', panel.includes('copy.overviewTab') && panel.includes('copy.requestsTab'));
check('panel exports the daily csv', panel.includes('scope: \'summary\''));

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
check(
  'requests and passport copy is bilingual',
  Boolean(
    ru.agentops.requests.title &&
      en.agentops.requests.title &&
      ru.agentops.passport.title &&
      en.agentops.passport.title,
  ),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
