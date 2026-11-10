/**
 * Импорт существующих статей из content/blog/*.mdx в Контент-центр.
 *
 * Запуск:
 *   npx tsx scripts/import-content-center.mts                 # dry-run
 *   npx tsx scripts/import-content-center.mts --apply         # записать
 *   npx tsx scripts/import-content-center.mts --apply --force # перезаписать статьи
 *
 * Зачем отдельный скрипт, а не миграция: MDX-файлы лежат в git, их разбор
 * (frontmatter, дата, язык) должен быть проверяемым до записи в прод. Скрипт
 * сначала строит план, печатает его, и только с `--apply` идёт в Supabase.
 *
 * Импорт идемпотентен: upsert по slug, повторный запуск не создаёт дублей.
 * `--force` нужен только если статью правили в БД, а файл считают главнее.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { loadEnvFile, hasFlag, argValue } from './lib/cli.mts';
import { buildContentImportPlan, type ContentImportRow } from '../lib/content/import.ts';
import { normalizeContentRule } from '../lib/content/schedule.ts';

loadEnvFile();

const argv = process.argv.slice(2);
const apply = hasFlag(argv, 'apply');
const force = hasFlag(argv, 'force');
const dirArg = argValue(argv, 'dir') ?? 'content/blog';
const dir = join(process.cwd(), dirArg);

const rule = normalizeContentRule();
const files = readdirSync(dir)
  .filter((file) => /\.mdx?$/i.test(file))
  .sort()
  .map((file) => ({ file, raw: readFileSync(join(dir, file), 'utf8') }));

if (files.length === 0) {
  console.error(`В ${dirArg} нет MDX-файлов`);
  process.exitCode = 1;
  process.exit();
}

const plan = buildContentImportPlan(files, { rule });

console.log(`Файлов: ${files.length}`);
console.log(`К импорту: ${plan.rows.length}`);
console.log(`Пропущено: ${plan.skipped.length}`);
for (const skipped of plan.skipped) {
  console.log(`  skip ${skipped.file}: ${skipped.reason}`);
}
if (plan.duplicates.length > 0) {
  console.log(`Дубли slug (оставлен первый): ${plan.duplicates.join(', ')}`);
}

for (const row of plan.rows) {
  console.log(
    `  ${row.publishedAt.slice(0, 10)}  ${row.state.padEnd(9)}  ` +
      `${row.lang.toUpperCase()}  ${row.offSchedule ? 'off-schedule  ' : ''}${row.slug}`,
  );
}

if (!apply) {
  console.log('\nDry-run. Для записи в Supabase добавьте --apply.');
  process.exit();
}

const { createServiceClient } = await import('../utils/supabase/client.ts');

const supabase = createServiceClient();

/** Проверка, что миграция 116 применена: иначе ошибка будет непонятной. */
async function assertSchema(): Promise<void> {
  const { error } = await supabase.from('content_items').select('id').limit(1);
  if (error) {
    console.error(
      'Таблица content_items недоступна. Примените supabase/migrations/116_content_center.sql.',
    );
    console.error(error.message);
    process.exitCode = 1;
    process.exit();
  }
}

async function existingPosts(): Promise<
  Map<string, { status: string; published_at: string | null }>
> {
  const slugs = plan.rows.map((row) => row.slug);
  const { data, error } = await supabase
    .from('blog_posts')
    .select('slug,status,published_at')
    .in('slug', slugs);

  if (error) {
    console.error('Не удалось прочитать blog_posts:', error.message);
    process.exitCode = 1;
    process.exit();
  }

  return new Map(
    (data ?? []).map((row) => [
      String(row.slug),
      {
        status: String(row.status ?? ''),
        published_at: typeof row.published_at === 'string' ? row.published_at : null,
      },
    ]),
  );
}

async function writeArticle(row: ContentImportRow): Promise<void> {
  const { error } = await supabase.from('blog_posts').upsert(
    {
      slug: row.slug,
      title: row.title,
      seo_title: row.seoTitle || null,
      seo_description: row.seoDescription || null,
      content: row.content,
      cover: row.cover || null,
      status: 'active',
      lang: row.lang,
      keywords: row.keywords,
      published_at: row.publishedAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'slug' },
  );

  if (error) throw new Error(`blog_posts/${row.slug}: ${error.message}`);
}

async function writeItem(row: ContentImportRow, publishedAt: string): Promise<void> {
  const state = Date.parse(publishedAt) <= Date.now() ? 'published' : 'scheduled';
  const payload = {
    state,
    title: row.title,
    slug: row.slug,
    lang: row.lang,
    keywords: row.keywords,
    mode: 'review',
    scheduled_for: publishedAt,
    content_state: 'ready',
    review_state: 'passed',
    article_slug: row.slug,
    meta: {
      source: 'legacy-file',
      file: row.file,
      offSchedule: row.offSchedule,
    },
    created_by: 'import-content-center',
    created_at: publishedAt,
    updated_at: new Date().toISOString(),
  };

  /**
   * `upsert({ onConflict: 'slug' })` здесь не работает: уникальность slug —
   * частичный индекс (`where slug is not null`), а PostgREST не умеет
   * указывать predicate в ON CONFLICT. Поэтому select → update/insert:
   * идемпотентно и не требует менять схему.
   */
  const { data: existing, error: findError } = await supabase
    .from('content_items')
    .select('id')
    .eq('slug', row.slug)
    .maybeSingle();

  if (findError) throw new Error(`content_items/${row.slug}: ${findError.message}`);

  const { error } = existing
    ? await supabase.from('content_items').update(payload).eq('id', String(existing.id))
    : await supabase.from('content_items').insert(payload);

  if (error) throw new Error(`content_items/${row.slug}: ${error.message}`);
}

async function main(): Promise<void> {
  await assertSchema();
  const existing = await existingPosts();

  let articles = 0;
  let items = 0;

  for (const row of plan.rows) {
    const current = existing.get(row.slug);
    const publishedAt = current?.published_at || row.publishedAt;

    if (force || !current) {
      await writeArticle(row);
      articles += 1;
    } else if (current.status !== 'active') {
      console.log(`  keep ${row.slug}: в БД статус ${current.status}, --force не задан`);
    }

    await writeItem(row, publishedAt);
    items += 1;
  }

  console.log(`\nГотово: статей записано ${articles}, элементов очереди ${items}.`);
}

await main();
