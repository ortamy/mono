// Вкладка «Датасеты» (миграция 129): статический контракт + чистые правила.
//
// Тест без сети и без Supabase: проверяет, что миграция действительно создаёт
// две таблицы с RLS, что API закрыт `withAdmin`, что экспорт собирается теми же
// функциями, что у CLI, и что панель подключена к дашборду и словарю.
//
// Отдельно проверяется, что `--onSiteDone` в генераторе умеет `async`: на этом
// держится сохранение строки до следующего сайта в админском воркере.

import { readFileSync } from 'node:fs';

import { isCanceledDataset } from '../lib/datasets/admin-types.ts';
import { generateDataset, type ScanSite } from '../lib/datasets/generate.ts';
import { isDatasetClaimable, DATASET_RUNNING_STALE_MS } from '../lib/datasets/reports.ts';
import { ADMIN_DATASETS_EN, ADMIN_DATASETS_RU } from '../lib/admin-i18n-datasets.ts';
import type { AeoScanResult } from '../lib/aeo-audit/run.ts';
import type { AuditCheckResult, AuditResponse } from '../lib/aeo-audit/types.ts';
import type { SiteFacts } from '../lib/site-facts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* -------------------------------------------------------------------------- */
/* Миграция                                                                   */
/* -------------------------------------------------------------------------- */

const migration = read('supabase/migrations/129_datasets.sql');

check(
  'migration: две таблицы',
  migration.includes('create table if not exists public.datasets') &&
    migration.includes('create table if not exists public.dataset_sites'),
);
check(
  'migration: один активный прогон глобально',
  migration.includes('datasets_one_active_idx') &&
    migration.includes("where status in ('pending', 'running')"),
);
check(
  'migration: строки сайтов каскадны и уникальны по line',
  migration.includes('references public.datasets (id) on delete cascade') &&
    migration.includes('unique (dataset_id, line)'),
);
check(
  'migration: самозапись в applied_migrations (соглашение 042)',
  migration.includes("values ('129', '129_datasets')"),
);
check(
  'migration: RLS включён, anon закрыт, service_role открыт',
  migration.includes('alter table public.datasets enable row level security') &&
    migration.includes('alter table public.dataset_sites enable row level security') &&
    migration.includes('revoke all on public.datasets from public, anon, authenticated') &&
    migration.includes('revoke all on public.dataset_sites from public, anon, authenticated') &&
    migration.includes('grant all on public.datasets to service_role') &&
    migration.includes('grant all on public.dataset_sites to service_role'),
);

/* -------------------------------------------------------------------------- */
/* Claim                                                                      */
/* -------------------------------------------------------------------------- */

const now = new Date('2026-11-19T00:00:00.000Z');
const stale = new Date(now.getTime() - DATASET_RUNNING_STALE_MS - 1_000).toISOString();
const fresh = new Date(now.getTime() - 1_000).toISOString();

check(
  'claim: свежий pending берём',
  isDatasetClaimable({ status: 'pending', attempts: 0, startedAt: null }, now),
);
check(
  'claim: свежий running — чужой воркер',
  !isDatasetClaimable({ status: 'running', attempts: 1, startedAt: fresh }, now),
);
check(
  'claim: зависший running перехватываем',
  isDatasetClaimable({ status: 'running', attempts: 1, startedAt: stale }, now),
);
check(
  'claim: completed/failed не трогаем',
  !isDatasetClaimable({ status: 'completed', attempts: 1, startedAt: null }, now) &&
    !isDatasetClaimable({ status: 'failed', attempts: 1, startedAt: null }, now),
);
check(
  'claim: попытки исчерпаны',
  !isDatasetClaimable({ status: 'pending', attempts: 2, startedAt: null }, now),
);

/* -------------------------------------------------------------------------- */
/* Async onSiteDone                                                           */
/* -------------------------------------------------------------------------- */

const facts: SiteFacts = {
  requestedUrl: 'https://clinic.ge/',
  origin: 'https://clinic.ge',
  fetchedAt: '2026-11-19T00:00:00.000Z',
  status: 200,
  ok: true,
  error: null,
  title: 'Clinic',
  description: 'Dental clinic in Tbilisi',
  siteName: 'Clinic',
  h1: 'Clinic',
  h1Count: 1,
  headings: [],
  lang: 'en',
  canonical: 'https://clinic.ge/',
  ogImage: '',
  noindex: false,
  firstParagraph: 'Dental clinic in Tbilisi with online booking.',
  wordCount: 320,
  imagesTotal: 1,
  imagesWithAlt: 1,
  hreflangCount: 0,
  textLength: 1200,
  jsonLd: { blocks: 1, types: ['Organization'], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
  robots: {
    ok: true,
    status: 200,
    text: 'User-agent: *\nAllow: /',
    sitemapLine: false,
    blockedBots: [],
    allowedBots: [],
    error: null,
  },
  llmsTxt: { ok: false, status: 404, text: '', chars: 0, finalUrl: '', error: 'not found', truncated: false },
  sitemap: { ok: false, status: 404, text: '', chars: 0, finalUrl: '', error: 'not found', truncated: false, urls: 0 },
  contactLinks: 1,
  socialLinks: 0,
  contactPageLink: true,
  reviewsSignal: false,
  jsRendered: false,
  truncated: false,
};

const checks: AuditCheckResult[] = [
  { id: 'llms_txt', category: 'llms', weight: 8, points: 0, status: 'fail', evidence: '' },
];
const response: AuditResponse = {
  ok: true,
  version: 'aeo-readiness-v1',
  readable: true,
  score: 72,
  band: 'stable',
  categories: [],
  checks,
  topIssues: [],
  meta: { httpStatus: 200, jsRendered: false, truncated: false },
  checkedAt: '2026-11-19T00:00:00.000Z',
  url: { requested: 'https://clinic.ge/', final: 'https://clinic.ge' },
};

const saved: number[] = [];
let inFlight = 0;
let peakInFlight = 0;

const fakeScan: ScanSite = async () => ({ response, facts }) as AeoScanResult;

const generated = await generateDataset({
  niche: 'Dental',
  rawInput: 'https://a.example\nhttps://b.example\nhttps://c.example',
  inputFile: 'admin',
  generatedAt: '2026-11-19T00:00:00.000Z',
  concurrency: 3,
  retries: 0,
  scan: fakeScan,
  onSiteDone: async (row, done) => {
    inFlight += 1;
    peakInFlight = Math.max(peakInFlight, inFlight);
    // Имитация записи в БД: строка должна сохраниться до следующего сайта.
    await new Promise((resolve) => setTimeout(resolve, 5));
    saved.push(row.line);
    inFlight -= 1;
    if (done === 3) saved.push(999);
  },
});

check(
  'async onSiteDone: дождались всех записей',
  saved.length === 4 && saved.includes(999),
  `saved=${saved.join(',')}`,
);
check('async onSiteDone: порядок строк сохранён генератором', generated.sites.map((s) => s.line).join(',') === '1,2,3');
check('async onSiteDone: пул не ждёт по одной — параллельность видна', peakInFlight > 1, String(peakInFlight));

/* -------------------------------------------------------------------------- */
/* API и UI                                                                   */
/* -------------------------------------------------------------------------- */

const listRoute = read('app/api/admin/datasets/route.ts');
const detailRoute = read('app/api/admin/datasets/[id]/route.ts');
const exportRoute = read('app/api/admin/datasets/[id]/export/route.ts');
const cancelRoute = read('app/api/admin/datasets/[id]/cancel/route.ts');
const retryRoute = read('app/api/admin/datasets/[id]/retry/route.ts');
const reports = read('lib/datasets/reports.ts');
const adminRun = read('lib/datasets/admin-run.ts');
const client = read('lib/admin/client.ts');
const panel = read('components/admin/datasets-panel.tsx');
const detailView = read('components/admin/datasets/dataset-detail-view.tsx');
const actions = read('components/admin/datasets/dataset-actions.tsx');
const dashboard = read('components/admin/admin-dashboard.tsx');
const i18n = read('lib/admin-i18n.ts');

check(
  'API: все роуты закрыты withAdmin',
  listRoute.includes('withAdmin(') &&
    detailRoute.includes('withAdmin(') &&
    exportRoute.includes('withAdmin('),
);
check(
  'API: create валидирует URL и лимит 500',
  listRoute.includes('parseUrlFile') &&
    listRoute.includes('MAX_URLS = 500') &&
    listRoute.includes('TOO_MANY_URLS'),
);
check(
  'API: create ставит прогон в after()',
  listRoute.includes('after(') && listRoute.includes('runDatasetGeneration'),
);
check(
  'API: экспорт использует те же datasetCsv/datasetJson, что CLI',
  exportRoute.includes('datasetCsv') && exportRoute.includes('datasetJson'),
);
check(
  'API: CRUD и отмена закрыты withAdmin',
  detailRoute.includes('export async function PATCH') &&
    detailRoute.includes('export async function DELETE') &&
    detailRoute.includes('withAdmin(') &&
    cancelRoute.includes('export async function POST') &&
    cancelRoute.includes('withAdmin(') &&
    retryRoute.includes('export async function POST') &&
    retryRoute.includes('withAdmin('),
);
check(
  'API: повтор ошибок создаёт новый прогон и ставит его в after()',
  retryRoute.includes('getRetrySource') &&
    retryRoute.includes('createDataset') &&
    retryRoute.includes('after('),
);
check(
  'storage: rename/delete/cancel/retry-источник',
  reports.includes('export async function renameDataset') &&
    reports.includes('export async function deleteDataset') &&
    reports.includes('export async function cancelDataset') &&
    reports.includes('export async function getRetrySource') &&
    reports.includes("error_code: 'canceled'"),
);
check(
  'worker: отмена останавливает воркер без failDataset',
  adminRun.includes('DatasetStoppedError') &&
    adminRun.includes('if (!alive) throw new DatasetStoppedError()'),
);
check(
  'canceled: failed + canceled — отдельное UI-состояние',
  isCanceledDataset({ status: 'failed', errorCode: 'canceled' }) &&
    !isCanceledDataset({ status: 'failed', errorCode: 'timeout' }) &&
    !isCanceledDataset({ status: 'completed', errorCode: null }),
);
check(
  'storage: claim/complete/fail и миграционная подсказка',
  reports.includes('export async function claimDataset') &&
    reports.includes('export async function completeDataset') &&
    reports.includes('export async function failDataset') &&
    reports.includes('129_datasets.sql'),
);
check(
  'worker: один сканер на CLI и админку',
  adminRun.includes('generateDataset(') && adminRun.includes('saveSiteResult('),
);
check(
  'client: три вызова API датасетов',
  client.includes('fetchAdminDatasets') &&
    client.includes('createAdminDataset') &&
    client.includes('fetchAdminDataset'),
);
check(
  'client: CRUD-вызовы датасетов',
  client.includes('renameAdminDataset') &&
    client.includes('deleteAdminDataset') &&
    client.includes('cancelAdminDataset') &&
    client.includes('retryAdminDataset'),
);
check(
  'UI: действия датасета на месте',
  actions.includes('renameAdminDataset') &&
    actions.includes('deleteAdminDataset') &&
    actions.includes('cancelAdminDataset') &&
    actions.includes('retryAdminDataset') &&
    panel.includes('DatasetActions') &&
    detailView.includes('DatasetActions'),
);
check(
  'UI: панель и таблица используют общие правила Error/n/a',
  panel.includes('DatasetsPanel') &&
    detailView.includes('totalScoreCell') &&
    detailView.includes('missingLlmsTxt') &&
    detailView.includes('missingJsonLd') &&
    detailView.includes('b2aReady'),
);
check(
  'UI: вкладка подключена к дашборду',
  dashboard.includes("| 'datasets'") &&
    dashboard.includes("id: 'datasets'") &&
    dashboard.includes('DatasetsPanel'),
);
check(
  'i18n: вкладка и тексты на обоих языках',
  i18n.includes('datasets: {') &&
    i18n.includes('datasets: ADMIN_DATASETS_RU') &&
    i18n.includes('datasets: ADMIN_DATASETS_EN') &&
    ADMIN_DATASETS_RU.heading === 'Датасеты' &&
    ADMIN_DATASETS_EN.heading === 'Datasets',
);
check(
  'i18n: статусы одинаковы в обоих словарях',
  Object.keys(ADMIN_DATASETS_RU.statuses).join(',') ===
    Object.keys(ADMIN_DATASETS_EN.statuses).join(','),
);
check(
  'i18n: отмена, CRUD и подтверждения переведены',
  Boolean(ADMIN_DATASETS_RU.canceled && ADMIN_DATASETS_EN.canceled) &&
    Boolean(ADMIN_DATASETS_RU.deleteHint && ADMIN_DATASETS_EN.deleteHint) &&
    Boolean(ADMIN_DATASETS_RU.retryHint && ADMIN_DATASETS_EN.retryHint) &&
    Boolean(ADMIN_DATASETS_RU.cancelHint && ADMIN_DATASETS_EN.cancelHint),
);
check(
  'страницы /admin/datasets и /admin/datasets/[id] существуют',
  read('app/admin/(panel)/datasets/page.tsx').includes('initialTab="datasets"') &&
    read('app/admin/(panel)/datasets/[id]/page.tsx').includes('DatasetDetailView'),
);

/* -------------------------------------------------------------------------- */

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
