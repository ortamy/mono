/**
 * Проверка уже сохранённых черновиков по контент-плану.
 *
 * Запуск: npx tsx scripts/verify-blog-drafts.mts
 * Читает blog_posts, прогоняет те же quality gate, что и генератор, и печатает
 * таблицу. Не меняет данные. Полезно после генерации и перед публикацией.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

import { BLOG_PLAN_NEW } from '../lib/blog-plan';
import { checkDraftAgainstPlan, planLinkUrl } from '../lib/blog-quality';

function loadEnvFile(path: string): void {
  let raw = '';
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match) continue;
    if (process.env[match[1]] === undefined) process.env[match[1]] = match[2].trim();
  }
}

loadEnvFile('.env.local');

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('Нет SUPABASE_URL / SUPABASE_SERVICE_KEY');
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

const slugs = BLOG_PLAN_NEW.map((entry) => entry.slug);
const { data, error } = await supabase.from('blog_posts').select('*').in('slug', slugs);
if (error) throw new Error(error.message);

const rows = new Map((data ?? []).map((row) => [row.slug as string, row]));
let failures = 0;

console.log('slug | lang | status | words | H2 | src | int | demo | keyword(T/1/H2)');
for (const entry of BLOG_PLAN_NEW) {
  const row = rows.get(entry.slug);
  if (!row) {
    failures += 1;
    console.log(`${entry.slug} | — | ОТСУТСТВУЕТ`);
    continue;
  }

  const internalUrls = entry.internalLinks.map((link) => planLinkUrl(link.slug, entry.lang));
  const report = checkDraftAgainstPlan(
    {
      title: row.title,
      content: row.content,
      seo_title: row.seo_title ?? '',
      seo_description: row.seo_description ?? '',
    },
    entry,
    internalUrls,
  );

  const keywords = `${report.metrics.keywordInTitle ? 'y' : 'n'}/${report.metrics.keywordInFirstParagraph ? 'y' : 'n'}/${
    report.metrics.keywordInH2 ? 'y' : 'n'
  }`;

  console.log(
    [
      entry.slug,
      entry.lang,
      row.status,
      report.metrics.words,
      report.metrics.h2,
      report.metrics.sourceLinks,
      report.metrics.internalLinks,
      report.metrics.demoLink ? 'y' : 'n',
      keywords,
    ].join(' | '),
  );

  if (process.env.EXPECTED_STATUS && row.status !== process.env.EXPECTED_STATUS) {
    failures += 1;
    console.log(`  FAIL: статус ${row.status}, ожидался ${process.env.EXPECTED_STATUS}`);
  }
  if (!report.ok) {
    failures += 1;
    console.log(`  FAIL: ${report.errors.join('; ')}`);
  }
  for (const warning of report.warnings) console.log(`  WARN: ${warning}`);
}

const { count: activeCount } = await supabase
  .from('blog_posts')
  .select('*', { count: 'exact', head: true })
  .eq('status', 'active');
const { count: draftCount } = await supabase
  .from('blog_posts')
  .select('*', { count: 'exact', head: true })
  .eq('status', 'draft');

console.log(`\nВсего: active ${activeCount ?? '?'}, draft ${draftCount ?? '?'}`);
console.log(failures === 0 ? 'Все статьи плана прошли проверку.' : `Провалов: ${failures}`);
if (failures > 0) process.exitCode = 1;
