/**
 * Калибровка AEO-рубрики на публичных сайтах.
 *
 * Скрипт бьёт по тому же API, что и виджет (`POST /api/ai-search/audit/`), и
 * считает средний балл и медиану по читаемым сайтам. Это единственный способ
 * получить честные цифры для `AEO_AUDIT_PROOF`: скоринг детерминированный,
 * поэтому один и тот же сайт даёт один и тот же результат.
 *
 * Запуск:
 *   AEO_AUDIT_BASE_URL=http://localhost:3007 \
 *   AEO_AUDIT_CALIBRATION_TOKEN=dev-calibration \
 *   npx tsx scripts/calibrate-aeo.mts
 *
 * Токен нужен, чтобы 20 запросов подряд не упирались в лимит 5/10 минут.
 * Сервер должен быть запущен с тем же `AEO_AUDIT_CALIBRATION_TOKEN`.
 *
 * Что пишет: таблицу в stdout, JSON в reports/aeo-calibration-<date>.json и
 * готовый фрагмент для data/ai-audit.ts. Никаких изменений в коде не делает.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

interface AuditCheck {
  id: string;
  points: number;
  status: string;
}

interface AuditApiResponse {
  ok: boolean;
  readable?: boolean;
  score?: number | null;
  band?: string | null;
  checks?: AuditCheck[];
  topIssues?: { id: string; points: number }[];
  error?: string;
}

interface Row {
  site: string;
  status: 'ok' | 'unreadable' | 'error';
  score: number | null;
  band: string | null;
  topIssues: string;
  detail: string;
}

const SITES = [
  'apple.com',
  'microsoft.com',
  'openai.com',
  'stripe.com',
  'vercel.com',
  'github.com',
  'hubspot.com',
  'shopify.com',
  'airbnb.com',
  'booking.com',
  'notion.so',
  'figma.com',
  'canva.com',
  'slack.com',
  'dropbox.com',
  'nike.com',
  'adidas.com',
  'coca-cola.com',
  'mcdonalds.com',
  'geoready.dev',
] as const;

const baseUrl = (process.env.AEO_AUDIT_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const token = process.env.AEO_AUDIT_CALIBRATION_TOKEN || '';
const endpoint = `${baseUrl}/api/ai-search/audit/`;

if (!token) {
  console.error(
    'AEO_AUDIT_CALIBRATION_TOKEN is required. Start the server with the same token and rerun.',
  );
  process.exit(1);
}

function round(value: number): number {
  return Math.round(value);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

async function audit(site: string): Promise<Row> {
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-aeo-calibration': token,
      },
      body: JSON.stringify({ url: `https://${site}` }),
      signal: AbortSignal.timeout(45_000),
    });

    if (response.status === 429) {
      return {
        site,
        status: 'error',
        score: null,
        band: null,
        topIssues: '',
        detail: '429: set AEO_AUDIT_CALIBRATION_TOKEN on the server',
      };
    }

    const data = (await response.json().catch(() => null)) as AuditApiResponse | null;
    if (!response.ok || !data?.ok) {
      return {
        site,
        status: 'error',
        score: null,
        band: null,
        topIssues: '',
        detail: `HTTP ${response.status}: ${data?.error ?? 'no JSON'}`,
      };
    }

    if (data.readable === false || typeof data.score !== 'number') {
      return {
        site,
        status: 'unreadable',
        score: null,
        band: null,
        topIssues: '',
        detail: data.error ?? 'not readable',
      };
    }

    return {
      site,
      status: 'ok',
      score: data.score,
      band: data.band ?? null,
      topIssues: (data.topIssues ?? []).map((issue) => `${issue.id}+${issue.points}`).join(', '),
      detail: data.band ?? '',
    };
  } catch (error) {
    return {
      site,
      status: 'error',
      score: null,
      band: null,
      topIssues: '',
      detail: error instanceof Error ? error.message.slice(0, 160) : 'unknown error',
    };
  }
}

const rows: Row[] = [];
for (const site of SITES) {
  process.stdout.write(`audit ${site} ... `);
  const row = await audit(site);
  rows.push(row);
  console.log(
    row.status === 'ok'
      ? `${row.score}/100 (${row.band})`
      : `${row.status}: ${row.detail}`,
  );
  // Пауза между запросами: чужой сайт не должен видеть шквал, даже с токеном.
  await new Promise((resolve) => setTimeout(resolve, 400));
}

const clientZero = await audit('getmono.site');
const readable = rows.filter((row) => row.status === 'ok' && typeof row.score === 'number');
const scores = readable.map((row) => row.score as number);
const average = scores.length > 0 ? round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0;
const medianScore = median(scores);
const measuredAt = new Date().toISOString();

console.log('\nSite scores');
for (const row of rows) {
  console.log(
    `${row.site.padEnd(18)} ${row.status === 'ok' ? String(row.score).padStart(3) : '  —'}  ${row.band ?? row.status}  ${row.topIssues}`,
  );
}

console.log('\nCalibration');
console.log(JSON.stringify({ sites: SITES.length, readable: readable.length, average, median: medianScore, measuredAt }, null, 2));
if (readable.length < 8) {
  console.error('Fewer than 8 readable sites: the sample is too small to publish.');
  process.exitCode = 1;
}

const report = {
  measuredAt,
  rubric: 'aeo-readiness-v1',
  baseUrl,
  sample: SITES,
  rows,
  stats: {
    sites: readable.length,
    average,
    median: medianScore,
    excluded: rows.length - readable.length,
  },
  clientZero,
};

await mkdir(join(process.cwd(), 'reports'), { recursive: true });
const file = join(process.cwd(), 'reports', `aeo-calibration-${measuredAt.slice(0, 10)}.json`);
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(`\nReport: ${file}`);

console.log('\nPaste into data/ai-audit.ts:');
console.log(`  enabled: true,
  calibration: {
    sites: ${readable.length},
    sampleSize: ${SITES.length},
    averageScore: ${average},
    medianScore: ${medianScore},
    measuredAt: '${measuredAt}',
  },
  clientZero: {
    domain: 'getmono.site',
    before: null,
    after: ${clientZero.status === 'ok' ? clientZero.score : 'null'},
    measuredAt: '${measuredAt}',
    reportHref: null,
  },`);
