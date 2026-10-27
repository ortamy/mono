/**
 * Публикация статей из контент-плана: draft → active.
 *
 * Публикуем партиями по языку: сначала все RU, затем все EN. Внутри партии
 * статьи ссылаются друг на друга, поэтому частичная публикация дала бы 404.
 *
 * Запуск: npx tsx scripts/publish-blog-plan.mts
 * Идемпотентно: повторный запуск ничего не меняет, уже active не трогаем.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

import { BLOG_PLAN_NEW } from '../lib/blog-plan';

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

let failures = 0;

for (const lang of ['ru', 'en'] as const) {
  const entries = BLOG_PLAN_NEW.filter((entry) => entry.lang === lang);
  const slugs = entries.map((entry) => entry.slug);
  if (slugs.length === 0) continue;

  console.log(`\nПартия ${lang.toUpperCase()}: ${slugs.length} статей`);

  const { data, error } = await supabase
    .from('blog_posts')
    .update({ status: 'active', updated_at: new Date().toISOString() })
    .in('slug', slugs)
    .eq('status', 'draft')
    .select('slug,title,status');

  if (error) {
    failures += 1;
    console.error(`  ошибка: ${error.message}`);
    continue;
  }

  const published = new Set((data ?? []).map((row) => row.slug as string));
  for (const entry of entries) {
    console.log(`  ${published.has(entry.slug) ? '✓' : '·'} ${entry.slug}`);
  }

  const { data: check, error: checkError } = await supabase
    .from('blog_posts')
    .select('slug,status')
    .in('slug', slugs);

  if (checkError) {
    failures += 1;
    console.error(`  проверка не удалась: ${checkError.message}`);
    continue;
  }

  const notActive = (check ?? []).filter((row) => row.status !== 'active');
  if (notActive.length > 0) {
    failures += 1;
    console.error(`  не active: ${notActive.map((row) => row.slug).join(', ')}`);
  } else {
    console.log(`  все ${slugs.length} статей active`);
  }
}

const { data: posts } = await supabase.from('blog_posts').select('lang,status');
const active = (posts ?? []).filter((row) => row.status === 'active').length;
const drafts = (posts ?? []).filter((row) => row.status === 'draft').length;
console.log(`\nИтого в блоге: active ${active}, draft ${drafts}`);

if (failures > 0) process.exitCode = 1;
