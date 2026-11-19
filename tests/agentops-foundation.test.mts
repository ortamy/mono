// Phase 0 AgentOps: фундамент B2A-платформы.
//
// Проверяем то, что нельзя увидеть «на глаз» и что дороже всего ломается:
//   • ключи ingest: формат, префикс, хеш, сравнение, маска;
//   • identity: claim ≠ fact (tier ≤ 1), приоритет, UA не создаёт актора;
//   • события: нормализация, окна времени, лимиты, дедуп, sampling;
//   • догфуд-рекордер: факт оплаты только из PAYMENT-RESPONSE, IP только хешем;
//   • доступ: сессия → аккаунт, чужой проект → 404, allowlist;
//   • миграции 130/131: таблицы, RLS, grants, идемпотентность, бэкфилл;
//   • роуты: tenant-контур закрыт guard'ом, ingest проверяет ключ.
//
// Сеть и Supabase не нужны: все функции чистые либо не доходят до БД.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  agentOpsAccessReason,
  agentOpsSessionDecision,
  deriveAgentOpsSlug,
  isAgentOpsProjectOwned,
  isValidAgentOpsSlug,
  parseAgentOpsAllowlist,
} from '../lib/agentops/access.ts';
import {
  buildAgentOpsEvent,
  declineCodeForStatus,
  declineCodeOf,
  normalizeAgentOpsBatch,
  normalizeRoute,
  shouldSampleAgentOpsEvent,
  statusClassOf,
} from '../lib/agentops/events.ts';
import {
  actorInputFor,
  identityFromHeaders,
  resolveClaimIdentity,
  sanitizeAgentOpsClaim,
} from '../lib/agentops/identity.ts';
import {
  hashAgentOpsIngestKey,
  ingestKeyPrefixOf,
  isAgentOpsIngestKey,
  maskAgentOpsIngestKey,
  mintAgentOpsIngestKey,
  verifyAgentOpsIngestKey,
} from '../lib/agentops/keys.ts';
import { agentOpsEventFromExchange } from '../lib/agentops/record.ts';
import { agentOpsProjectFromRow } from '../lib/agentops/store.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const NOW = new Date('2026-11-19T12:00:00.000Z');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------- Ключи ------------------------------------ */

const minted = mintAgentOpsIngestKey();

check('key has the public prefix', minted.value.startsWith('aops_live_'), minted.value.slice(0, 12));
check('key format is accepted', isAgentOpsIngestKey(minted.value));
check('prefix is derived from the secret', minted.prefix === ingestKeyPrefixOf(minted.value), minted.prefix);
check('prefix is short and displayable', minted.prefix.length === 'aops_live_'.length + 6, minted.prefix);
check('prefix is not the secret', minted.prefix !== minted.value);
check('hash is sha-256 hex', /^[a-f0-9]{64}$/.test(minted.hash));
check('hash is stable', hashAgentOpsIngestKey(minted.value) === minted.hash);
check('verification accepts the real key', verifyAgentOpsIngestKey(minted.value, minted.hash));
check('verification rejects another key', !verifyAgentOpsIngestKey(minted.value + 'x', minted.hash));
check('verification rejects a broken stored hash', !verifyAgentOpsIngestKey(minted.value, 'not-a-hash'));
check('foreign strings are not keys', !isAgentOpsIngestKey('sk_live_' + 'a'.repeat(32)));
check('empty string is not a key', !isAgentOpsIngestKey(''));
check('two keys differ', mintAgentOpsIngestKey().value !== minted.value);
check('mask hides the secret', maskAgentOpsIngestKey(minted.prefix).endsWith('••••'));

/* ------------------------------ Identity ---------------------------------- */

const claimHeaders = new Headers({
  'x-agent-id': 'urn:agent:acme:support-bot',
  'x-agent-name': 'Support Bot',
  'x-agent-operator': 'acme.com',
  'x-agent-version': '2.3.1',
  'user-agent': 'langgraph/0.3',
});

const headerClaims = identityFromHeaders(claimHeaders);
check('headers fill the id claim', headerClaims.id === 'urn:agent:acme:support-bot');
check('headers fill the name claim', headerClaims.name === 'Support Bot');

const resolved = resolveClaimIdentity(headerClaims);
check('claim identity is tier 1', resolved.tier === 1);
check('claim identity source is claim', resolved.source === 'claim');
check('actor key prefers id', resolved.actorKey === 'id:urn:agent:acme:support-bot', String(resolved.actorKey));
check('display name prefers name', resolved.displayName === 'Support Bot');
check('claims keep only allowlisted fields', resolved.claims.version === '2.3.1');
check('raw claims do not contain user-agent', !Object.prototype.hasOwnProperty.call(resolved.claims, 'user_agent'));

const nameOnly = resolveClaimIdentity({ name: 'Researcher', operator: 'Globex' });
check(
  'name+operator makes a stable actor key',
  nameOnly.actorKey === 'name:globex|researcher',
  String(nameOnly.actorKey),
);

const signatureOnly = resolveClaimIdentity({ signatureAgent: 'https://agent.example/key' });
check('signature-agent is a claim, not proof', signatureOnly.tier === 1);
check('signature-agent source is honest', signatureOnly.source === 'signature_unverified');
check('signature-agent actor key is namespaced', signatureOnly.actorKey === 'sig:agent.example', String(signatureOnly.actorKey));

const uaOnly = resolveClaimIdentity({});
check('no claims → tier 0', uaOnly.tier === 0);
check('no claims → no actor', uaOnly.actorKey === null);
check('unknown agent label is honest', uaOnly.displayName === 'Unknown agent');

const sanitized = identityFromHeaders(
  new Headers({
    'x-agent-id': '  urn:agent:acme:support-bot  ',
    'x-agent-name': 'x'.repeat(300),
  }),
);
check(
  'control chars are stripped',
  sanitizeAgentOpsClaim('  a\u0000g\u0007ent  ', 128) === 'a g ent',
  String(sanitizeAgentOpsClaim('  a\u0000g\u0007ent  ', 128)),
);
check('id claim is trimmed', sanitized.id === 'urn:agent:acme:support-bot', String(sanitized.id));
check('long names are truncated to 80', (sanitized.name ?? '').length === 80, String((sanitized.name ?? '').length));

const actor = actorInputFor('project-1', resolved, NOW.toISOString());
check('actor carries the project', actor?.project_id === 'project-1');
check('actor never exceeds claim tier', actor?.trust_tier === 1);
check('actor keeps first/last seen', actor?.first_seen_at === NOW.toISOString() && actor?.last_seen_at === NOW.toISOString());
check('actor is null without identity', actorInputFor('p', uaOnly, NOW.toISOString()) === null);

/* ------------------------------- События ---------------------------------- */

check('status class 200 is 2xx', statusClassOf(200) === '2xx');
check('status class 402 is 4xx', statusClassOf(402) === '4xx');
check('status class 503 is 5xx', statusClassOf(503) === '5xx');
check('status class 101 is 1xx', statusClassOf(101) === '1xx');

check('402 → payment_required', declineCodeForStatus(402) === 'payment_required');
check('429 → rate_limited', declineCodeForStatus(429) === 'rate_limited');
check('503 → upstream_5xx', declineCodeForStatus(503) === 'upstream_5xx');
check('200 → no decline', declineCodeForStatus(200) === null);
check('explicit allowlisted class wins', declineCodeOf(500, 'timeout') === 'timeout');
check('unknown explicit class is ignored', declineCodeOf(404, 'weird_class') === 'not_found');
check('success cannot carry a decline', declineCodeOf(200, 'timeout') === null);

check('route drops query', normalizeRoute('/v1/search?email=a@b.c') === '/v1/search', normalizeRoute('/v1/search?email=a@b.c'));
check('route gets a leading slash', normalizeRoute('v1/search') === '/v1/search');
check('empty route stays empty', normalizeRoute('   ') === '');

const validBatch = normalizeAgentOpsBatch(
  {
    events: [
      {
        id: 'evt-1',
        occurredAt: NOW.toISOString(),
        route: '/v1/search',
        method: 'post',
        status: 200,
        latencyMs: 42,
        requestId: 'req-1',
        identity: { id: 'urn:agent:acme:support-bot', name: 'Support Bot' },
        payment: { rail: 'x402', status: 'settled', amountUsd: 0.01, txHash: '0x' + 'a'.repeat(64), payer: '0x' + 'b'.repeat(40), asset: 'usdc', network: 'eip155:8453' },
      },
    ],
  },
  { projectId: 'project-1', now: NOW, headers: claimHeaders },
);

check('valid batch has no batch error', validBatch.batchError === null);
check('valid batch accepts one event', validBatch.accepted.length === 1, String(validBatch.accepted.length));
const event = validBatch.accepted[0];
check('event id is kept', event?.row.event_id === 'evt-1');
check('method is normalized to upper case', event?.row.method === 'POST');
check('status class is denormalized', event?.row.status_class === '2xx');
check('payment status is settled', event?.row.payment_status === 'settled');
check('amount is rounded to 6 decimals', event?.row.amount_usd === 0.01, String(event?.row.amount_usd));
check('asset is normalized to USDC', event?.row.asset === 'USDC');
check('tx hash is kept', (event?.row.tx_hash ?? '').startsWith('0x'));
check('identity from body merges with headers', event?.row.identity_tier === 1 && event?.row.raw_claims?.operator === 'acme.com');
check('actor is attached to the event', event?.actor?.identity_key === 'id:urn:agent:acme:support-bot');
check('received_at equals the fixed now', event?.row.received_at === NOW.toISOString());

const rejected = normalizeAgentOpsBatch(
  {
    events: [
      { status: 200, occurredAt: new Date(NOW.getTime() + 60 * 60 * 1000).toISOString() },
      { status: 200, occurredAt: new Date(NOW.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString() },
      { status: 200, method: 'TRACE' },
      { status: 200, route: '/' + 'a'.repeat(600) },
      { status: 200, meta: { blob: 'x'.repeat(5000) } },
      { status: 200, id: 'dup' },
      { status: 200, id: 'dup' },
      { status: 200, identity: { name: 'ok' }, extra: true },
    ],
  },
  { projectId: 'project-1', now: NOW },
);

check('bad events do not fail the batch', rejected.batchError === null);
check('future timestamp is rejected', rejected.rejected.some((row) => row.reason === 'occurred_at_in_future'));
check('too old timestamp is rejected', rejected.rejected.some((row) => row.reason === 'occurred_at_too_old'));
check('unknown method is rejected', rejected.rejected.some((row) => row.reason === 'invalid_method'));
check('long route is rejected', rejected.rejected.some((row) => row.reason === 'route_too_long'));
check('oversized meta is rejected', rejected.rejected.some((row) => row.reason === 'meta_too_large'));
check('duplicate id inside batch is rejected', rejected.rejected.some((row) => row.reason === 'duplicate_event_id'));
check('extra fields are stripped, not fatal', rejected.accepted.length === 2, String(rejected.accepted.length));

const badShapes = normalizeAgentOpsBatch({ events: [] }, { projectId: 'p', now: NOW });
check('empty events array is a batch error', badShapes.batchError !== null);
const tooMany = normalizeAgentOpsBatch(
  { events: Array.from({ length: 101 }, () => ({ status: 200 })) },
  { projectId: 'p', now: NOW },
);
check('over 100 events is a batch error', tooMany.batchError !== null);
const notAnObject = normalizeAgentOpsBatch([], { projectId: 'p', now: NOW });
check('bare array is a batch error', notAnObject.batchError !== null);

const built = buildAgentOpsEvent({
  projectId: 'project-1',
  eventId: 'evt-built',
  occurredAt: NOW,
  receivedAt: NOW,
  route: '/v1/' + 'x'.repeat(700),
  method: 'POST',
  statusCode: 500,
  latencyMs: 999_999,
  identity: uaOnly,
  userAgent: 'u'.repeat(400),
  ipHash: 'f'.repeat(32),
  country: 'ge',
  payment: null,
  declineCode: declineCodeForStatus(500),
  errorDetail: 'e'.repeat(900),
});
check('route is capped at 500', (built.row.route ?? '').length === 500, String((built.row.route ?? '').length));
check('latency is capped at 10 minutes', built.row.latency_ms === 600_000, String(built.row.latency_ms));
check('user-agent is capped at 300', (built.row.user_agent ?? '').length === 300, String((built.row.user_agent ?? '').length));
check('error detail is capped at 500', (built.row.error_detail ?? '').length === 500, String((built.row.error_detail ?? '').length));
check('country is upper-cased', built.row.country === 'GE');
check('no identity → tier 0 and no actor', built.row.identity_tier === 0 && built.actor === null);
check('500 without identity still records decline', built.row.decline_code === 'upstream_5xx');

check(
  'sampling keeps errors',
  shouldSampleAgentOpsEvent({ status_class: '5xx', payment_status: 'none' }, 0.01, 0.99),
);
check(
  'sampling keeps payments',
  shouldSampleAgentOpsEvent({ status_class: '2xx', payment_status: 'settled' }, 0.01, 0.99),
);
check(
  'sampling drops some successes',
  !shouldSampleAgentOpsEvent({ status_class: '2xx', payment_status: 'none' }, 0.01, 0.99),
);
check(
  'sampling keeps all at rate 1',
  shouldSampleAgentOpsEvent({ status_class: '2xx', payment_status: 'none' }, 1, 0.99),
);

/* ------------------------------- Рекордер -------------------------------- */

const settledReceipt = Buffer.from(
  JSON.stringify({
    success: true,
    transaction: '0x' + 'a'.repeat(64),
    network: 'eip155:8453',
    payer: '0x' + 'b'.repeat(40),
    amount: '10000',
  }),
  'utf8',
).toString('base64');

const paidRequest = new Request('https://getmono.site/api/ai-search/audit/paid/', {
  method: 'POST',
  headers: {
    'user-agent': 'agent/1.0',
    'x-agent-id': 'urn:agent:acme:support-bot',
    'x-agent-name': 'Support Bot',
    'x-forwarded-for': '203.0.113.7',
    traceparent: '00-' + 'c'.repeat(32) + '-' + 'd'.repeat(16) + '-01',
  },
});

const recorded = agentOpsEventFromExchange(
  paidRequest,
  new Response('{}', { status: 200, headers: { 'payment-response': settledReceipt } }),
  'project-1',
  { latencyMs: 120, requestId: 'req-1', eventId: 'evt-record', now: NOW },
);

check('recorder builds an event', recorded !== null);
check('recorder records settled payment', recorded?.row.payment_status === 'settled');
check('recorder converts atomic amount', recorded?.row.amount_usd === 0.01, String(recorded?.row.amount_usd));
check('recorder keeps payer and tx', (recorded?.row.tx_hash ?? '').startsWith('0x') && (recorded?.row.payer ?? '').startsWith('0x'));
check('recorder keeps identity claim', recorded?.row.identity_tier === 1);
check('recorder hashes ip, never stores it', (recorded?.row.ip_hash ?? '').length === 32);
check(
  'recorder output has no raw ip',
  !JSON.stringify(recorded?.row ?? {}).includes('203.0.113.7'),
);
check('recorder parses traceparent', recorded?.row.trace_id === 'c'.repeat(32), String(recorded?.row.trace_id));
check('recorder keeps request id', recorded?.row.request_id === 'req-1');

const getRecorded = agentOpsEventFromExchange(
  new Request('https://getmono.site/api/ai-search/audit/paid/', { method: 'GET' }),
  new Response('{}', { status: 402 }),
  'project-1',
  { now: NOW },
);
check('discovery GET is not recorded', getRecorded === null);

const challengeRecorded = agentOpsEventFromExchange(
  paidRequest,
  new Response('{}', { status: 402 }),
  'project-1',
  { now: NOW },
);
check('402 is recorded as required', challengeRecorded?.row.payment_status === 'required');
check('402 has no revenue', challengeRecorded?.row.amount_usd === null);
check('402 is a decline', challengeRecorded?.row.decline_code === 'payment_required');

const upstreamRecorded = agentOpsEventFromExchange(
  paidRequest,
  new Response('{}', { status: 502 }),
  'project-1',
  { now: NOW },
);
check('502 without receipt is not a payment attempt', upstreamRecorded?.row.payment_status === 'none');
check('502 maps to upstream_5xx', upstreamRecorded?.row.decline_code === 'upstream_5xx');

/* -------------------------------- Доступ --------------------------------- */

check('admin gets access', agentOpsAccessReason({ role: 'admin', email: 'x@y.z' }, {}) === 'admin');
check(
  'allowlisted email gets access',
  agentOpsAccessReason({ role: 'user', email: 'Owner@Acme.com' }, { AGENTOPS_ALLOWLIST: 'other@x.y, owner@acme.com' }) === 'allowlist',
);
check('unknown email is refused', agentOpsAccessReason({ role: 'user', email: 'nobody@acme.com' }, { AGENTOPS_ALLOWLIST: 'owner@acme.com' }) === 'none');
check('empty allowlist refuses everyone', agentOpsAccessReason({ role: 'user', email: 'a@b.c' }, {}) === 'none');
check('allowlist parser drops blanks', parseAgentOpsAllowlist(' a@b.c, ,B@C.d ').join(',') === 'a@b.c,b@c.d');

check(
  'admin session outranks an account session',
  agentOpsSessionDecision({ hasAdminSession: true, accountAllowed: true, hasAccountSession: true }) === 'studio',
);
check(
  'allowed account without admin gets account scope',
  agentOpsSessionDecision({ hasAdminSession: false, accountAllowed: true, hasAccountSession: true }) === 'account',
);
check(
  'account session without access is forbidden',
  agentOpsSessionDecision({ hasAdminSession: false, accountAllowed: false, hasAccountSession: true }) === 'forbidden',
);
check(
  'no session is unauthenticated',
  agentOpsSessionDecision({ hasAdminSession: false, accountAllowed: false, hasAccountSession: false }) === 'unauthenticated',
);

check('slug is derived from an ascii name', deriveAgentOpsSlug('Acme API') === 'acme-api');
check('slug is trimmed of dashes', deriveAgentOpsSlug('  --Acme  API--  ') === 'acme-api');
check('non-ascii name gives no slug', deriveAgentOpsSlug('Клиент №1') === null);
check('too short slug is invalid', !isValidAgentOpsSlug('a'));
check('valid slug passes', isValidAgentOpsSlug('acme-api'));
check('uppercase slug is invalid', !isValidAgentOpsSlug('Acme-API'));

check(
  'own project is visible',
  isAgentOpsProjectOwned({ accountId: 'acc-1' }, 'acc-1'),
);
check(
  'foreign project is not visible',
  !isAgentOpsProjectOwned({ accountId: 'acc-2' }, 'acc-1'),
);
check(
  'first-party project belongs to nobody',
  !isAgentOpsProjectOwned({ accountId: null }, 'acc-1'),
);

/* ------------------------------ DTO проекта ------------------------------ */

const projectRow = agentOpsProjectFromRow({
  id: 'a1',
  account_id: 'acc-1',
  slug: 'acme-api',
  name: 'Acme API',
  kind: 'tenant',
  environment: 'staging',
  status: 'paused',
  retention_days: 30,
  sampling_rate: '0.5000',
  created_at: NOW.toISOString(),
  updated_at: NOW.toISOString(),
});
check('project row maps to DTO', projectRow?.slug === 'acme-api' && projectRow?.environment === 'staging');
check('sampling from numeric string is a number', projectRow?.samplingRate === 0.5, String(projectRow?.samplingRate));
check('broken project row is null', agentOpsProjectFromRow({ id: 'a1', slug: 'x' }) === null);
check('unknown kind is null', agentOpsProjectFromRow({ id: 'a1', slug: 'x', name: 'X', kind: 'other' }) === null);

/* ------------------------------- Миграции -------------------------------- */

const migration130 = readFileSync(join(ROOT, 'supabase', 'migrations', '130_agentops_foundation.sql'), 'utf8');
const migration131 = readFileSync(join(ROOT, 'supabase', 'migrations', '131_agentops_mono_project.sql'), 'utf8');

check('migration 130 creates projects', migration130.includes('create table if not exists public.agentops_projects'));
check('migration 130 creates ingest keys', migration130.includes('create table if not exists public.agentops_ingest_keys'));
check('migration 130 creates actors', migration130.includes('create table if not exists public.agentops_agent_actors'));
check('migration 130 creates events', migration130.includes('create table if not exists public.agentops_events'));
check('migration 130 enables RLS on all four tables', (migration130.match(/enable row level security/g) ?? []).length === 4);
check('migration 130 revokes anon access', /revoke all on public\.agentops_events\s+from public, anon, authenticated/.test(migration130));
check('migration 130 grants service_role', /grant all on public\.agentops_events\s+to service_role/.test(migration130));
check('migration 130 has idempotency index', migration130.includes('agentops_events_project_event_uidx') && migration130.includes('(project_id, event_id)'));
check('migration 130 keeps claim tier under control', migration130.includes('identity_tier between 0 and 4'));
const eventsDdl = migration130.slice(
  migration130.indexOf('create table if not exists public.agentops_events'),
);
check(
  'migration 130 is not partitioned yet (documented decision)',
  eventsDdl.length > 0 && !/partition\s+by\s+range/i.test(eventsDdl.split(';', 1)[0]),
);
check('migration 130 self-registers', /insert into public\.applied_migrations[\s\S]{0,120}'130'/.test(migration130));

check('migration 131 seeds mono-main', migration131.includes("'mono-main'") && migration131.includes("'first_party'"));
check('migration 131 is idempotent', migration131.includes('on conflict (slug) do update'));
check('migration 131 backfills payments', migration131.includes("'x402p:'"));
check('migration 131 backfills paid challenges', migration131.includes("'x402c:'") && migration131.includes("c.kind = 'paid'"));
check('migration 131 skips double counting', migration131.includes('not exists'));
check('migration 131 is compatible before 128', migration131.includes('to_jsonb(p)') && migration131.includes("to_regclass('public.x402_challenges')"));
check('migration 131 self-registers', /insert into public\.applied_migrations[\s\S]{0,120}'131'/.test(migration131));

/* -------------------------------- Роуты ---------------------------------- */

function listRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listRouteFiles(full));
    else if (entry === 'route.ts') out.push(full);
  }
  return out;
}

const agentopsRoutes = listRouteFiles(join(ROOT, 'app', 'api', 'agentops'))
  .map((full) => relative(ROOT, full).replace(/\\/g, '/'))
  .sort();

check('agentops routes exist', agentopsRoutes.length >= 5, String(agentopsRoutes.length));

const tenantRoutes = agentopsRoutes.filter((file) => file.includes('/projects'));
check('tenant routes are guarded', tenantRoutes.length >= 3, tenantRoutes.join(','));
for (const file of tenantRoutes) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  check(`tenant route uses the session guard: ${file}`, source.includes('withAgentOpsTenant'));
  check(`tenant route does not take accountId from input: ${file}`, !source.includes('accountId: payload') && !source.includes('accountId: body'));
}

for (const file of ['app/api/agentops/v1/events/route.ts', 'app/api/agentops/v1/config/route.ts']) {
  const source = readFileSync(join(ROOT, file), 'utf8');
  check(`ingest route checks the project key: ${file}`, source.includes('projectForAgentOpsIngestKey'));
  check(`ingest route is capped by size: ${file}`, source.includes('maxBodyBytes'));
}

const ingestSource = readFileSync(join(ROOT, 'app/api/agentops/v1/events/route.ts'), 'utf8');
check('ingest answers 202', ingestSource.includes('202'));
check('ingest dedupes by event id', ingestSource.includes('insertAgentOpsEvents'));
check('ingest has rate limiting', ingestSource.includes('checkRateLimit'));

/* ---------------------- Доступ через админку (studio) --------------------- */

const tenantSource = readFileSync(join(ROOT, 'lib/agentops/tenant.ts'), 'utf8');
check(
  'tenant resolves the admin cookie',
  tenantSource.includes('readAdminToken') && tenantSource.includes('ADMIN_COOKIE_NAME'),
);
check('studio scope uses first-party projects', tenantSource.includes('agentOpsProjectForStudio'));

const storeSource = readFileSync(join(ROOT, 'lib/agentops/store.ts'), 'utf8');
check('store can read first-party projects', storeSource.includes('agentOpsProjectForStudio'));
check('store lists studio projects', storeSource.includes('listStudioAgentOpsProjects'));

const projectsSource = readFileSync(join(ROOT, 'app/api/agentops/projects/route.ts'), 'utf8');
check(
  'studio creates first-party projects without an account',
  projectsSource.includes("kind: isStudio ? 'first_party' : 'tenant'") &&
    projectsSource.includes('accountId: isStudio ? null : tenant.account.id'),
);
check('projects list reports the scope', projectsSource.includes('scope: tenant.kind'));

/* ------------------------------ Документация ----------------------------- */

const docsRegistry = readFileSync(join(ROOT, 'lib', 'docs.ts'), 'utf8');
check('agentops doc is registered in the sidebar', docsRegistry.includes("'03-development/AGENTOPS.md'"));
check('agentops doc has a short title', docsRegistry.includes("'03-development/AGENTOPS.md':"));

const docsFile = readFileSync(join(ROOT, 'docs', '03-development', 'AGENTOPS.md'), 'utf8');
check('agentops doc starts with an H1', docsFile.trimStart().startsWith('# '));
check('agentops doc describes the claim rule', docsFile.includes('claim'));
check('agentops doc explains the admin entry', docsFile.includes('admin_token'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
