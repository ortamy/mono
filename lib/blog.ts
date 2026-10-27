import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { BlogLang, BlogPost, BlogFrontmatter } from '@/lib/blog-types';
import { serviceClient } from '@/lib/store/supabase';

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

/** Строка таблицы `blog_posts` в Supabase. */
interface BlogPostRow {
  slug: string;
  title: string;
  seo_title: string | null;
  seo_description: string | null;
  content: string;
  cover: string | null;
  status: string;
  /** Появился в миграции 011. У старых записей может отсутствовать. */
  lang?: string | null;
  keywords: string[] | null;
  created_at: string;
  updated_at: string;
  /** Появился в миграции 013. Статус автоматической проверки. */
  review_status?: 'pass' | 'fail' | null;
  /** Появился в миграции 013. Список проблем критика. */
  review_issues?: string[] | null;
}

export function parseReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

function str(value: string | null | undefined): string {
  return typeof value === 'string' ? value : '';
}

/** Язык строки: всё, что не 'en', считаем русским (так жил блог до миграции 011). */
function rowLang(row: { lang?: string | null }): BlogLang {
  return row.lang === 'en' ? 'en' : 'ru';
}

/** Получение статуса проверки. */
function getReviewStatus(reviewStatus: string | null | undefined): 'pass' | 'fail' | null {
  if (!reviewStatus || reviewStatus === 'null') return null;
  return reviewStatus === 'pass' || reviewStatus === 'fail' ? reviewStatus : null;
}

/** Supabase-строка → BlogPost. */
function mapRowToPost(row: BlogPostRow): BlogPost {
  const content = str(row.content);
  return {
    slug: row.slug,
    title: row.title,
    description: str(row.seo_description),
    date: row.created_at,
    updated: row.updated_at,
    keywords: Array.isArray(row.keywords) ? row.keywords : [],
    status:
      row.status === 'draft' || row.status === 'needs_revision'
        ? 'draft'
        : row.status === 'archived'
          ? 'archived'
          : 'active',
    author: 'mono',
    cover: row.cover ?? undefined,
    content,
    readingTime: parseReadingTime(content),
    lang: rowLang(row),
    seo_title: row.seo_title,
    seo_description: row.seo_description,
    review_status: getReviewStatus(row.review_status),
    review_issues: Array.isArray(row.review_issues) ? row.review_issues : null,
  };
}

/** Чтение поста из файла — локальная разработка и build-time fallback. */
function readPostFile(filePath: string, includeAll = false): BlogPost | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data, content } = matter(raw);
  const frontmatter = data as BlogFrontmatter & { lang?: string };
  if (!frontmatter || !frontmatter.title) return null;
  if (!includeAll && (frontmatter.status === 'archived' || frontmatter.status === 'draft')) return null;
  const slug = path.basename(filePath).replace(/\.mdx?$/, '');
  return {
    ...frontmatter,
    slug,
    content,
    readingTime: parseReadingTime(content),
    // Файлы в content/blog — только русские: английский блог живёт в базе.
    lang: frontmatter.lang === 'en' ? 'en' : 'ru',
  };
}

function filePosts(includeAll: boolean): BlogPost[] {
  if (!fs.existsSync(BLOG_DIR)) return [];
  const posts: BlogPost[] = [];
  for (const f of fs.readdirSync(BLOG_DIR).filter((name) => /\.mdx?$/.test(name))) {
    const post = readPostFile(path.join(BLOG_DIR, f), includeAll);
    if (post) posts.push(post);
  }
  posts.sort(
    (a, b) => new Date(b.updated ?? b.date).getTime() - new Date(a.updated ?? a.date).getTime(),
  );
  return posts;
}

/**
 * Синхронный список постов из файлов (только русские).
 * Нужен там, где нельзя ждать промис: app/sitemap.ts при force-static.
 */
export function getAllPostsSync(lang: BlogLang = 'ru'): BlogPost[] {
  return filePosts(true).filter(
    (post) => post.lang === lang && post.status !== 'draft' && post.status !== 'archived',
  );
}

/**
 * Опубликованные посты одного языка.
 *
 * Фильтр по языку делается в JS, а не в SQL (`.eq('lang', …)`) намеренно:
 * код должен работать и до применения миграции 011, когда колонки ещё нет.
 * Постов десятки, лишний проход по массиву дешевле падающего запроса.
 */
export async function getAllPosts(lang: BlogLang = 'ru'): Promise<BlogPost[]> {
  const supabase = serviceClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('status', 'active')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('[blog] getAllPosts failed:', error.message);
    } else if (data) {
      return (data as BlogPostRow[]).map(mapRowToPost).filter((post) => post.lang === lang);
    }
  }
  return filePosts(false).filter((post) => post.lang === lang);
}

/**
 * Один опубликованный пост по slug.
 *
 * Язык проверяется после выборки: одинаковый slug в двух языках — это две
 * разные статьи, и /blog/<en-slug> должен отдавать 404, а не англоязычный текст.
 */
export async function getPostBySlug(slug: string, lang: BlogLang = 'ru'): Promise<BlogPost | null> {
  const supabase = serviceClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle();

    if (error) {
      console.error('[blog] getPostBySlug failed:', error.message);
    } else if (data) {
      const post = mapRowToPost(data as BlogPostRow);
      return post.lang === lang ? post : null;
    }
  }

  const filePost =
    readPostFile(path.join(BLOG_DIR, `${slug}.mdx`), false) ??
    readPostFile(path.join(BLOG_DIR, `${slug}.md`), false);
  return filePost && filePost.lang === lang ? filePost : null;
}

/** Все посты для админки, включая черновики и оба языка. */
export async function getAllPostsAdmin(): Promise<BlogPost[]> {
  const supabase = serviceClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('[blog] getAllPostsAdmin failed:', error.message);
    } else if (data) {
      return (data as BlogPostRow[]).map(mapRowToPost);
    }
  }
  return filePosts(true);
}

/** Похожие посты того же языка по пересечению keywords. */
export async function getRelatedPosts(
  slug: string,
  limit = 3,
  lang: BlogLang = 'ru',
): Promise<BlogPost[]> {
  const current = await getPostBySlug(slug, lang);
  if (!current) return [];

  const keywords = current.keywords ?? [];
  const others = (await getAllPosts(lang)).filter((post) => post.slug !== slug);

  return others
    .map((post) => ({
      post,
      score: (post.keywords ?? []).filter((keyword) => keywords.includes(keyword)).length,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.post.updated ?? b.post.date).getTime() -
          new Date(a.post.updated ?? a.post.date).getTime(),
    )
    .slice(0, limit)
    .map((entry) => entry.post);
}
