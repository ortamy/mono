import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { BlogPost, BlogFrontmatter } from '@/lib/blog-types';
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
  keywords: string[] | null;
  created_at: string;
  updated_at: string;
}

export function parseReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

function str(value: string | null | undefined): string {
  return typeof value === 'string' ? value : '';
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
    status: row.status === 'draft' ? 'draft' : row.status === 'archived' ? 'archived' : 'active',
    author: 'mono',
    cover: row.cover ?? undefined,
    content,
    readingTime: parseReadingTime(content),
    seo_title: row.seo_title,
    seo_description: row.seo_description,
  };
}

/** Чтение поста из файла — локальная разработка и build-time fallback. */
function readPostFile(filePath: string, includeAll = false): BlogPost | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  const { data, content } = matter(raw);
  const frontmatter = data as BlogFrontmatter;
  if (!frontmatter || !frontmatter.title) return null;
  if (!includeAll && (frontmatter.status === 'archived' || frontmatter.status === 'draft')) return null;
  const slug = path.basename(filePath).replace(/\.mdx?$/, '');
  return {
    ...frontmatter,
    slug,
    content,
    readingTime: parseReadingTime(content),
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
 * Синхронный список постов из файлов.
 * Нужен там, где нельзя ждать промис: app/sitemap.ts при force-static.
 */
export function getAllPostsSync(): BlogPost[] {
  return filePosts(true).filter((post) => post.status !== 'draft' && post.status !== 'archived');
}

/** Все посты для публичной части: Supabase, при недоступности — файлы. */
export async function getAllPosts(): Promise<BlogPost[]> {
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
      // Пустая таблица — не ошибка: значит постов ещё нет.
      return (data as BlogPostRow[]).map(mapRowToPost);
    }
  }
  return filePosts(false);
}

/** Один опубликованный пост по slug. */
export async function getPostBySlug(slug: string): Promise<BlogPost | null> {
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
      return mapRowToPost(data as BlogPostRow);
    }
  }

  return (
    readPostFile(path.join(BLOG_DIR, `${slug}.mdx`), false) ??
    readPostFile(path.join(BLOG_DIR, `${slug}.md`), false)
  );
}

/** Все посты для админки, включая черновики. */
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

/** Похожие посты по пересечению keywords. */
export async function getRelatedPosts(slug: string, limit = 3): Promise<BlogPost[]> {
  const current = await getPostBySlug(slug);
  if (!current) return [];

  const keywords = current.keywords ?? [];
  const others = (await getAllPosts()).filter((post) => post.slug !== slug);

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