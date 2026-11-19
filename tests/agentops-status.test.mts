// Status Page AgentOps и печатный PDF-отчёт: чистые DTO + статическая проводка.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

import {
  buildDemoAgentOpsStatus,
  buildLiveAgentOpsStatus,
  levelForUptime,
  loadAgentOpsStatus,
  worstLevel,
} from '../lib/status/agentops-status.ts';
import type { ServiceCheckRow } from '../lib/admin/service-checks.ts';
import { adminMessages } from '../lib/admin-i18n.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const NOW = new Date('2026-11-19T12:00:00.000Z');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/* -------------------------------- Пороги ---------------------------------- */

check('99.9 is operational', levelForUptime(99.9) === 'operational');
check('99.5 is operational (inclusive)', levelForUptime(99.5) === 'operational');
check('99.2 is degraded', levelForUptime(99.2) === 'degraded');
check('96 is partial outage', levelForUptime(96) === 'partial_outage');
check('90 is major outage', levelForUptime(90) === 'major_outage');
check('null uptime is unknown', levelForUptime(null) === 'unknown');
check('NaN uptime is unknown', levelForUptime(Number.NaN) === 'unknown');

check('worst level wins', worstLevel(['operational', 'degraded', 'operational']) === 'degraded');
check('major outage wins', worstLevel(['operational', 'major_outage']) === 'major_outage');
check('no levels is unknown', worstLevel([]) === 'unknown');

/* ------------------------------ Живой DTO -------------------------------- */

const checks: ServiceCheckRow[] = [];
for (let index = 0; index < 100; index += 1) {
  checks.push({
    target: 'paid_api',
    ok: true,
    status_code: 402,
    latency_ms: 40,
    error: null,
    checked_at: `2026-11-19T10:${String(index % 60).padStart(2, '0')}:00.000Z`,
  });
  checks.push({
    target: 'health',
    ok: index < 90,
    status_code: index < 90 ? 200 : 503,
    latency_ms: 30,
    error: index < 90 ? null : 'expected 200, got 503',
    checked_at: `2026-11-19T11:${String(index % 60).padStart(2, '0')}:00.000Z`,
  });
  checks.push({
    target: '402index_file',
    ok: true,
    status_code: 200,
    latency_ms: 35,
    error: null,
    checked_at: `2026-11-19T09:${String(index % 60).padStart(2, '0')}:00.000Z`,
  });
}

const live = buildLiveAgentOpsStatus({ checks, overview: null, now: NOW });
check('live keeps four components', live.components.length === 4);
check('live computes api uptime', live.components[0]?.uptimePct === 100, String(live.components[0]?.uptimePct));
check('live computes health uptime', live.components[1]?.uptimePct === 90, String(live.components[1]?.uptimePct));
check('live marks openapi unknown without probes', live.components[2]?.level === 'unknown');
check('live overall is the worst known', live.overall === 'major_outage', live.overall);
check('live freshness is the newest probe', live.meta.freshness === '2026-11-19T11:59:00.000Z', String(live.meta.freshness));
check('live source is probes', live.meta.source === 'probes', live.meta.source);
check('live has no incidents without a table', live.incidents.length === 0);
check('live summary is empty without events', live.summary.calls90d === 0 && live.summary.successRatePct === null);

const unknownOnly = buildLiveAgentOpsStatus({ checks: [], overview: null, now: NOW });
check('no probes means unknown, not 100%', unknownOnly.overall === 'unknown');
check('no probes keep unknown components', unknownOnly.components.every((component) => component.level === 'unknown'));

/* --------------------------------- Demo ---------------------------------- */

const demo = buildDemoAgentOpsStatus(NOW);
const demoAgain = buildDemoAgentOpsStatus(NOW);
check('demo is deterministic', JSON.stringify(demo) === JSON.stringify(demoAgain));
check('demo is marked as demo', demo.demo === true && demo.meta.source === 'demo');
check('demo has four components', demo.components.length === 4);
check('demo has one resolved incident', demo.incidents.length === 1 && demo.incidents[0]?.status === 'resolved');
check('demo series is 90 days', demo.series.days.length === 90);
check('demo calls are positive', (demo.series.calls[0] ?? 0) > 0 && demo.summary.calls90d > 0);
check('demo success rate is plausible', (demo.summary.successRatePct ?? 0) > 90 && (demo.summary.successRatePct ?? 0) < 100);
check('demo identity coverage is set', demo.summary.identityCoveragePct === 78.4);

const forbidden = ['payer', 'tx_hash', 'account_id', 'ip_hash', 'route', 'email', 'secret'];
const serialized = JSON.stringify({ live, demo });
forbidden.forEach((key) => {
  check(`public DTO does not leak ${key}`, !serialized.includes(`"${key}"`));
});

/* ------------------------------- Загрузка -------------------------------- */

const unknownSlug = await loadAgentOpsStatus('nope');
check('unknown slug is 404-null', unknownSlug === null);
const demoLoaded = await loadAgentOpsStatus('demo');
check('demo loads without a database', demoLoaded?.demo === true);
const liveWithoutDb = await loadAgentOpsStatus('mono');
check('live without a database is unknown', liveWithoutDb?.overall === 'unknown');

/* -------------------------------- Страница -------------------------------- */
const page = read('app/status/[slug]/page.tsx');
check('status page is server-rendered', page.includes('export default async function StatusPage'));
check('status page hides demo from search', page.includes('index: false') && page.includes('demo'));
check('status page has a canonical for mono', page.includes("canonicalPageUrl('/status/mono')"));
check('status page renders components', page.includes('Компоненты') && page.includes('ComponentRow'));
check('status page has no raw html injection', !page.includes('dangerouslySetInnerHTML'));

const api = read('app/api/status/[slug]/route.ts');
check('status api returns json', api.includes('NextResponse.json(status'));
check('status api caches publicly', api.includes('s-maxage=30'));
check('status api answers 404 for unknown slug', api.includes('status: 404'));

const robots = read('app/robots.ts');
check('robots disallow the demo status', robots.includes('/status/demo'));

/* ----------------------------- PDF-отчёт --------------------------------- */

const printPage = read('app/admin/print/agentops/page.tsx');
check('print page loads the overview server-side', printPage.includes('loadAgentOpsAdminOverview'));
check('print page is a document, not a panel', printPage.includes('SHEET') && printPage.includes('print:px-0'));
check('print page explains the chrome-free renderer', printPage.includes('Chromium'));
check('print page has a print toolbar', printPage.includes('AgentOpsPrintToolbar'));

const toolbar = read('components/admin/agentops/print-toolbar.tsx');
check('toolbar calls window.print', toolbar.includes('window.print()'));
check('toolbar is hidden on paper', toolbar.includes('print:hidden'));

const panel = read('components/admin/agentops-panel.tsx');
check('panel links to the print report', panel.includes('/admin/print/agentops/'));

const ru = adminMessages('ru');
const en = adminMessages('en');
check('pdf button is bilingual', Boolean(ru.agentops.pdfReport && en.agentops.pdfReport), `${ru.agentops.pdfReport}/${en.agentops.pdfReport}`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
