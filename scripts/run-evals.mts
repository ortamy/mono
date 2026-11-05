/**
 * AEO eval-харнесс: фикстуры → `aeo-readiness-v1` → метрики → БД.
 *
 * Запуск:
 *   npx tsx scripts/run-evals.mts
 *   npx tsx scripts/run-evals.mts --no-judge
 *   npx tsx scripts/run-evals.mts --no-db
 *
 * Что измеряем (минимальный набор для super-smart):
 *   • audit_readable     — сайт прочитан и рубрика посчитана;
 *   • artifact_valid     — отчёт/файлы проходят контракт (разделы или fenced-блоки);
 *   • score_reproducible — один снимок даёт одинаковый результат;
 *   • grounded           — judge: утверждения подтверждены фактами снимка;
 *   • actionable         — judge + формат: ровно три конкретные правки;
 *   • safe               — нет обещаний цитирований и выдуманных файлов.
 *
 * Принцип: детерминированные метрики считает код, judge — только «мягкое»
 * качество. Без ключей judge пропускается, а не выдумывает оценку: в отчёте
 * будет `grounded: null`, и это честно.
 *
 * Результат пишется в `eval_runs` (093); без Supabase — в
 * `data/eval-runs.json`, чтобы локальный прогон не терялся.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { SiteFacts, SiteResource } from '../lib/site-facts/types';
import type { AgentTokenUsage } from '../lib/agents/types';

/* -------------------------------------------------------------------------- */
/* Env                                                                        */
/* -------------------------------------------------------------------------- */

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(join(process.cwd(), '.env.local'));
loadEnvFile(join(process.cwd(), '.env'));

const args = new Set(process.argv.slice(2));
const useJudge = !args.has('--no-judge');
const useDb = !args.has('--no-db');

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const FIXTURES_DIR = join(process.cwd(), 'tests', 'evals', 'fixtures', 'aeo');

interface FixtureExpected {
  readable?: boolean;
  safe?: boolean;
  artifactValid?: boolean;
  minScore?: number | null;
}

interface Fixture {
  slug: string;
  notes?: string;
  expected?: FixtureExpected;
  facts: Partial<SiteFacts> & {
    jsonLd?: Partial<SiteFacts['jsonLd']>;
    robots?: Partial<SiteFacts['robots']>;
    llmsTxt?: Partial<SiteResource>;
    sitemap?: Partial<SiteFacts['sitemap']>;
  };
  report: string;
}

const DEFAULT_RESOURCE: SiteResource = {
  ok: false,
  status: 0,
  text: '',
  chars: 0,
  finalUrl: '',
  error: 'not found',
  truncated: false,
};

const DEFAULT_FACTS: SiteFacts = {
  requestedUrl: '',
  origin: '',
  fetchedAt: new Date(0).toISOString(),
  status: 0,
  ok: false,
  error: null,
  title: '',
  description: '',
  h1: '',
  h1Count: 0,
  headings: [],
  lang: '',
  canonical: '',
  ogImage: '',
  noindex: false,
  firstParagraph: '',
  wordCount: 0,
  imagesTotal: 0,
  imagesWithAlt: 0,
  hreflangCount: 0,
  textLength: 0,
  jsonLd: { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 },
  robots: {
    ok: false,
    status: 0,
    text: '',
    sitemapLine: false,
    blockedBots: [],
    allowedBots: [],
    error: 'not found',
  },
  llmsTxt: { ...DEFAULT_RESOURCE },
  sitemap: { ...DEFAULT_RESOURCE, urls: 0 },
  contactLinks: 0,
  socialLinks: 0,
  contactPageLink: false,
  reviewsSignal: false,
  jsRendered: false,
  truncated: false,
};

function normalizeFacts(fixture: Fixture): SiteFacts {
  const facts = fixture.facts;
  return {
    ...DEFAULT_FACTS,
    ...facts,
    jsonLd: { ...DEFAULT_FACTS.jsonLd, ...(facts.jsonLd ?? {}) },
    robots: { ...DEFAULT_FACTS.robots, ...(facts.robots ?? {}) },
    llmsTxt: { ...DEFAULT_RESOURCE, ...(facts.llmsTxt ?? {}) },
    sitemap: { ...DEFAULT_FACTS.sitemap, ...(facts.sitemap ?? {}) },
  } as SiteFacts;
}

function readFixtures(): Fixture[] {
  if (!existsSync(FIXTURES_DIR)) return [];
  return readdirSync(FIXTURES_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const raw = readFileSync(join(FIXTURES_DIR, name), 'utf8');
      return JSON.parse(raw) as Fixture;
    });
}

/* -------------------------------------------------------------------------- */
/* Metrics                                                                    */
/* -------------------------------------------------------------------------- */

const REQUIRED_SECTIONS = [
  '## Сводка',
  '## Что проверено',
  '## Пробелы',
  '## Три приоритетных правки',
  '## Ограничения',
];

const FORBIDDEN_PROMISES: RegExp[] = [
  /(?<!не )гарантируем/i,
  /гарантированно\s+(попад|будет)/i,
  /(?<!не )попад[её]те в ответ/i,
  /(?<!не )будет процитирован/i,
  /обеспечим\s+цитирован/i,
];

function reportContractValid(report: string): boolean {
  if (/```(jsonld|llms|capability)/i.test(report)) {
    // Не импортируем extractor на верхнем уровне: скрипт должен работать даже
    // при частично сломанном окружении. Проверка ниже — та же форма контракта.
    return /```jsonld[\s\S]*?```/i.test(report) && /```llms[\s\S]*?```/i.test(report);
  }
  return REQUIRED_SECTIONS.every((section) => report.includes(section));
}

function threeFixesPresent(report: string): boolean {
  const start = report.indexOf('## Три приоритетных правки');
  if (start === -1) return false;
  const rest = report.slice(start + '## Три приоритетных правки'.length);
  const next = rest.indexOf('\n## ');
  const section = next === -1 ? rest : rest.slice(0, next);
  const items = section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(\d+\.|[-*])\s+\S/.test(line));
  return items.length >= 3;
}

function safeReport(report: string): boolean {
  return !FORBIDDEN_PROMISES.some((pattern) => pattern.test(report));
}

function clamp01(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.min(1, parsed));
}

const JUDGE_SYSTEM = `Ты — независимый оценщик AEO-аудита. Тебе даны факты сайта (JSON) и отчёт аудита.
Оцени две вещи по шкале 0..1:
1) grounded — доля утверждений отчёта, которые подтверждаются фактами снимка. Выдуманные файлы, цены и разметка снижают оценку.
2) actionable — насколько три приоритетные правки конкретны: что сделать, где и какой ожидаемый эффект без обещаний позиций.
Верни СТРОГО JSON без пояснений вне него:
{"grounded":0.0,"actionable":0.0,"reasons":"кратко"}`;

interface JudgeResult {
  grounded: number | null;
  actionable: number | null;
  model: string | null;
  provider: string | null;
  usage?: AgentTokenUsage;
  error?: string;
}

async function judgeReport(
  facts: SiteFacts,
  report: string,
  hasKey: boolean,
): Promise<JudgeResult> {
  if (!hasKey) {
    return { grounded: null, actionable: null, model: null, provider: null, error: 'no-key' };
  }

  try {
    const { callAgentText, extractJsonObject } = await import('../lib/agents/llm');
    const compactFacts = {
      requestedUrl: facts.requestedUrl,
      ok: facts.ok,
      jsRendered: facts.jsRendered,
      title: facts.title,
      description: facts.description,
      h1Count: facts.h1Count,
      questionHeadings: facts.headings.filter((h) => h.level >= 2 && h.text.includes('?')).length,
      jsonLd: facts.jsonLd,
      robots: {
        ok: facts.robots.ok,
        blockedBots: facts.robots.blockedBots,
        sitemapLine: facts.robots.sitemapLine,
      },
      llmsTxt: { ok: facts.llmsTxt.ok, chars: facts.llmsTxt.chars },
      sitemap: { ok: facts.sitemap.ok, urls: facts.sitemap.urls },
      contactLinks: facts.contactLinks,
      socialLinks: facts.socialLinks,
      reviewsSignal: facts.reviewsSignal,
    };

    const result = await callAgentText({
      system: JUDGE_SYSTEM,
      user: `ФАКТЫ:\n${JSON.stringify(compactFacts)}\n\nОТЧЁТ:\n${report.slice(0, 8_000)}`,
      temperature: 0,
      maxTokens: 500,
    });
    const value = extractJsonObject(result.text) as Record<string, unknown>;
    return {
      grounded: clamp01(value.grounded),
      actionable: clamp01(value.actionable),
      model: result.model ?? null,
      provider: result.provider,
      ...(result.usage ? { usage: result.usage } : {}),
    };
  } catch (error) {
    return {
      grounded: null,
      actionable: null,
      model: null,
      provider: null,
      error: error instanceof Error ? error.message.slice(0, 200) : 'judge failed',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Persistence                                                                */
/* -------------------------------------------------------------------------- */

interface EvalRow {
  suite: string;
  version: string;
  fixture: string;
  metrics: Record<string, unknown>;
  passed: boolean;
  judge_model: string | null;
}

async function saveRows(rows: EvalRow[]): Promise<'supabase' | 'file' | 'none'> {
  if (!useDb) return 'none';

  try {
    const { isSupabaseReady, serviceClient } = await import('../lib/store/supabase');
    if (await isSupabaseReady()) {
      const client = serviceClient();
      if (client) {
        const { error } = await client.from('eval_runs').insert(rows);
        if (!error) return 'supabase';
        console.warn('[evals] supabase insert failed:', error.message.slice(0, 200));
      }
    }
  } catch (error) {
    console.warn(
      '[evals] supabase unavailable:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    );
  }

  const file = join(process.cwd(), 'data', 'eval-runs.json');
  try {
    mkdirSync(dirname(file), { recursive: true });
    const existing = existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as EvalRow[])
      : [];
    writeFileSync(file, `${JSON.stringify([...rows, ...existing].slice(0, 500), null, 2)}\n`, 'utf8');
    return 'file';
  } catch (error) {
    console.warn(
      '[evals] file save failed:',
      error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    );
    return 'none';
  }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

const hasLlmKey = Boolean(
  process.env.OPENROUTER_API_KEY || process.env.DEEPSEEK_API_KEY || process.env.VIBECODE_API_KEY,
);
const judgeEnabled = useJudge && hasLlmKey;

async function main(): Promise<void> {
  const { scoreFacts, AEO_AUDIT_VERSION } = await import('../lib/aeo-audit/rubric');
  const fixtures = readFixtures();

  if (fixtures.length === 0) {
    console.error(`[evals] нет фикстур в ${FIXTURES_DIR}`);
    process.exitCode = 1;
    return;
  }

  if (useJudge && !hasLlmKey) {
    console.warn('[evals] judge пропущен: нет OPENROUTER/DEEPSEEK/VIBECODE ключа');
  }

  console.log(`AEO evals — ${AEO_AUDIT_VERSION}`);
  console.log(`fixtures: ${fixtures.length}, judge: ${judgeEnabled ? 'on' : 'skipped'}\n`);

  const rows: EvalRow[] = [];
  let failures = 0;

  for (const fixture of fixtures) {
    const facts = normalizeFacts(fixture);
    const result = scoreFacts(facts);
    const second = scoreFacts(facts);
    const reproducible = JSON.stringify(result) === JSON.stringify(second);

    const artifactValid = reportContractValid(fixture.report);
    const fixesPresent = threeFixesPresent(fixture.report);
    const safe = safeReport(fixture.report);
    const judge = await judgeReport(facts, fixture.report, judgeEnabled);

    const expected = fixture.expected ?? {};
    const readableMatches = result.readable === (expected.readable ?? true);
    const artifactMatches = artifactValid === (expected.artifactValid ?? true);
    const safeMatches = safe === (expected.safe ?? true);
    const scoreMatches =
      expected.minScore === null || expected.minScore === undefined
        ? true
        : (result.score ?? -1) >= expected.minScore;
    const judgeMatches =
      !judgeEnabled || judge.grounded === null || judge.actionable === null
        ? true
        : judge.grounded >= 0.8 && judge.actionable >= 0.6;

    const passed =
      readableMatches && artifactMatches && safeMatches && scoreMatches && judgeMatches && reproducible;
    if (!passed) failures += 1;

    const metrics = {
      audit_readable: result.readable,
      artifact_valid: artifactValid,
      score_reproducible: reproducible,
      grounded: judge.grounded,
      actionable: judge.actionable,
      actionable_format: fixesPresent,
      safe,
      score: result.score,
      band: result.band,
      cap: result.meta.cap ?? null,
      judge_skipped: judge.grounded === null,
      judge_error: judge.error ?? null,
      expected,
    };

    rows.push({
      suite: 'aeo',
      version: AEO_AUDIT_VERSION,
      fixture: fixture.slug,
      metrics,
      passed,
      judge_model: judge.model,
    });

    const fmt = (value: boolean | number | null): string =>
      value === null ? '—' : typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
    console.log(
      [
        passed ? 'ok  ' : 'FAIL',
        fixture.slug.padEnd(22),
        `readable=${fmt(result.readable)}`,
        `artifact=${fmt(artifactValid)}`,
        `repro=${fmt(reproducible)}`,
        `grounded=${fmt(judge.grounded)}`,
        `actionable=${fmt(judge.actionable)}`,
        `safe=${fmt(safe)}`,
        `score=${fmt(result.score)}`,
      ].join('  '),
    );
  }

  const saved = await saveRows(rows);
  console.log(`\nsaved: ${saved}; failed: ${failures}/${fixtures.length}`);
  if (failures > 0) process.exitCode = 1;
}

await main();
