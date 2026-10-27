import { NextResponse, type NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { adminRequestLogin } from '@/lib/admin/auth';
import { createServiceClient } from '@/utils/supabase/client';
import type { AdminBlogPost, BlogLang, BlogStatus } from '@/lib/blog-types';

const BlogPostSchema = z.object({
  // Slug попадает в URL: кириллица и пробелы дали бы нечитаемые адреса.
  slug: z
    .string()
    .min(1, 'Slug обязателен')
    .max(200)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug: латиница, цифры и дефисы'),
  title: z.string().min(1, 'Заголовок обязателен').max(200),
  seo_title: z.string().max(200).optional(),
  seo_description: z.string().max(300).optional(),
  content: z.string().min(1, 'Контент обязателен'),
  cover: z.string().url().optional().or(z.literal('')),
  status: z.enum(['draft', 'active', 'needs_revision']),
  lang: z.enum(['ru', 'en']).default('ru'),
  keywords: z.array(z.string()).optional(),
});

/** Строка таблицы blog_posts → форма админки. NULL приводим к пустым строкам. */
function toAdminPost(row: Record<string, unknown>): AdminBlogPost {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const status: BlogStatus =
    row.status === 'draft' ? 'draft' : row.status === 'needs_revision' ? 'needs_revision' : 'active';
  const reviewStatus =
    row.review_status === 'pass' || row.review_status === 'fail' ? row.review_status : null;
  return {
    slug: text(row.slug),
    title: text(row.title),
    seo_title: text(row.seo_title),
    seo_description: text(row.seo_description),
    content: text(row.content),
    cover: text(row.cover),
    status,
    lang: row.lang === 'en' ? 'en' : ('ru' as BlogLang),
    keywords: Array.isArray(row.keywords) ? row.keywords.map(String) : [],
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
    review_status: reviewStatus,
    review_issues: Array.isArray(row.review_issues) ? row.review_issues.map(String) : null,
  };
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getSupabase() {
  try {
    return createServiceClient();
  } catch (error) {
    console.error('[api/admin/blog] Supabase client creation failed:', error);
    return null;
  }
}

export async function POST(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Ожидается JSON' }, { status: 400 });
  }

  const parsed = BlogPostSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Проверьте данные поста' },
      { status: 400 },
    );
  }

  const { slug, title, seo_title, seo_description, content, cover, status, lang, keywords } = parsed.data;

  const supabase = await getSupabase();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase недоступен' }, { status: 503 });
  }

  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('blog_posts')
    .upsert({
      slug,
      title,
      seo_title: seo_title || null,
      seo_description: seo_description || null,
      content,
      cover: cover || null,
      status,
      lang,
      keywords: keywords || [],
      updated_at: now,
    }, { onConflict: 'slug' })
    .select('*')
    .single();

  if (error) {
    console.error('[api/admin/blog] upsert failed:', error.message);
    /**
     * Колонка `lang` появляется миграцией 011. Без неё PostgREST отвечает
     * ошибкой схемы, и вместо загадочного 500 админ должен увидеть, что именно
     * нужно выполнить.
     */
    if (/lang/i.test(error.message) && /column|schema|does not exist/i.test(error.message)) {
      return NextResponse.json(
        {
          ok: false,
          error: 'В таблице blog_posts нет колонки lang. Выполните supabase/migrations/011_blog_lang.sql.',
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: false, error: 'Не удалось сохранить пост' }, { status: 500 });
  }

  /**
   * Пост сохранился в Supabase — значит страницы уже устарели. revalidatePath
   * сбрасывает кэш немедленно, не дожидаясь окна ISR (60 с): админ нажал
   * «Сохранить» и должен сразу увидеть результат на сайте.
   * В статическом экспорте (GitHub Pages) этот роут не публикуется, поэтому
   * вызов безопасен — он просто не выполняется.
   */
  const indexPath = lang === 'en' ? '/en/blog' : '/blog';
  revalidatePath(indexPath);
  revalidatePath(`${indexPath}/${slug}`);

  return NextResponse.json({ ok: true, post: toAdminPost(data as Record<string, unknown>) });
}

export async function GET(request: NextRequest) {
  const actor = adminRequestLogin(request);
  if (!actor) {
    return NextResponse.json({ ok: false, error: 'Требуется вход в админку' }, { status: 401 });
  }

  const supabase = await getSupabase();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase недоступен' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get('includeAll') === 'true';

  let query = supabase
    .from('blog_posts')
    .select('*')
    .order('updated_at', { ascending: false });

  if (!includeAll) {
    query = query.eq('status', 'active');
  }

  const { data, error } = await query;

  if (error) {
    console.error('[api/admin/blog] fetch failed:', error.message);
    return NextResponse.json({ ok: false, error: 'Не удалось получить посты' }, { status: 500 });
  }

  const posts = ((data ?? []) as Array<Record<string, unknown>>).map(toAdminPost);
  return NextResponse.json({ ok: true, posts });
}