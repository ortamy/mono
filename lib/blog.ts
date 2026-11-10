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
  /** Появился в миграции 116. Публичная дата; у старых строк = created_at. */
  published_at?: string | null;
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

/**
 * Статья запланирована на будущее: дата публикации ещё не наступила.
 *
 * Отложенная публикация живёт в git — дата в frontmatter MDX (или `created_at`
 * в Supabase). Пока она в будущем, поста не должно быть ни в списке /blog, ни
 * в sitemap.xml, ни на отдельной странице: иначе краулер найдёт «пустую»
 * статью, а читатель — анонс, которого ещё нет. Поэтому фильтр стоит на всех
 * публичных выборках (`getAllPosts`, `getAllPostsSync`, `getPostBySlug`).
 *
 * Админка (`getAllPostsAdmin`) фильтр не применяет: иначе запланированные
 * статьи нельзя было бы увидеть и отредактировать до публикации.
 *
 * Некорректная дата (опечатка в frontmatter) не считается «будущим»: молча
 * спрятать статью из-за битой даты хуже, чем показать её и заметить ошибку.
 */
export function isScheduledPost(post: { date: string }, now: Date = new Date()): boolean {
  const publishedAt = new Date(post.date).getTime();
  if (!Number.isFinite(publishedAt)) return false;
  return publishedAt > now.getTime();
}

/** Supabase-строка → BlogPost. */
function mapRowToPost(row: BlogPostRow): BlogPost {
  const content = str(row.content);
  return {
    slug: row.slug,
    title: row.title,
    description: str(row.seo_description),
    // Публичная дата, а не дата создания строки: планировщик ставит будущий
    // published_at, и именно по нему блог скрывает статью до слота.
    date: row.published_at || row.created_at,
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
  // seo_title/seo_description в файле необязательны: без них страница берёт
  // title/description. Раньше поля жили только в Supabase, и MDX-статья
  // не могла задать <title> короче 60 символов.
  const frontmatter = data as BlogFrontmatter & {
    lang?: string;
    seo_title?: string;
    seo_description?: string;
  };
  if (!frontmatter || !frontmatter.title) return null;
  if (!includeAll && (frontmatter.status === 'archived' || frontmatter.status === 'draft')) return null;
  const slug = path.basename(filePath).replace(/\.mdx?$/, '');
  return {
    ...frontmatter,
    slug,
    seo_title: frontmatter.seo_title ?? null,
    seo_description: frontmatter.seo_description ?? null,
    content,
    readingTime: parseReadingTime(content),
    // Язык берём из frontmatter: `lang: "en"` публикует файл в /en/blog,
    // без поля статья считается русской (так жил блог до появления EN-файлов).
    lang: frontmatter.lang === 'en' ? 'en' : 'ru',
  };
}

function filePosts(
  includeAll: boolean,
  now: Date = new Date(),
  includeScheduled = false,
): BlogPost[] {
  if (!fs.existsSync(BLOG_DIR)) return [];
  const posts: BlogPost[] = [];
  for (const f of fs.readdirSync(BLOG_DIR).filter((name) => /\.mdx?$/.test(name))) {
    const post = readPostFile(path.join(BLOG_DIR, f), includeAll);
    if (post) posts.push(post);
  }
  const visible = includeScheduled ? posts : posts.filter((post) => !isScheduledPost(post, now));
  visible.sort(byPostDateDesc);
  return visible;
}

/** Порядок в списках: новые сверху, по `updated`, иначе по дате публикации. */
function byPostDateDesc(a: BlogPost, b: BlogPost): number {
  return new Date(b.updated ?? b.date).getTime() - new Date(a.updated ?? a.date).getTime();
}

/**
 * Дополняет выборку из базы статьями из `content/blog`.
 *
 * Источник правды — Supabase `blog_posts`: при совпадении slug побеждает строка
 * из базы, поэтому статью можно править в админке, и файл её не перебьёт.
 * Файл нужен как способ добавить статью из git: раньше список из базы
 * (`[]` или непустой) полностью отменял файловый fallback, и MDX-пост не
 * попадал ни в /blog, ни в sitemap.xml. Теперь файлы добавляются, только если
 * такого slug в базе нет, — дублей не возникает.
 */
function withFilePosts(
  dbPosts: BlogPost[],
  lang: BlogLang,
  now: Date,
  allDbSlugs: Set<string> = new Set(dbPosts.map((post) => post.slug)),
): BlogPost[] {
  const onlyFiles = filePosts(false, now).filter(
    (post) => post.lang === lang && !allDbSlugs.has(post.slug),
  );
  if (onlyFiles.length === 0) return dbPosts;
  return [...dbPosts, ...onlyFiles].sort(byPostDateDesc);
}

/**
 * Синхронный список постов из файлов.
 * Нужен в generateStaticParams, где нельзя ждать промис; в sitemap.ts
 * используется асинхронный getAllPosts().
 *
 * `now` — только для тестов отложенной публикации; в рантайме не передаётся.
 * Запланированные посты (дата в будущем) сюда не попадают, поэтому страницы
 * будущих статей не пререндерятся на билде.
 */
export function getAllPostsSync(lang: BlogLang = 'ru', now: Date = new Date()): BlogPost[] {
  return filePosts(true, now).filter(
    (post) => post.lang === lang && post.status !== 'draft' && post.status !== 'archived',
  );
}

/**
 * Опубликованные посты одного языка.
 *
 * Запланированные посты (дата публикации в будущем) скрыты и для Supabase, и
 * для файлов — см. `isScheduledPost`. С пульта публикации страница обновляется
 * через ISR (`revalidate = 60` в app/blog/*), поэтому в день публикации статья
 * появляется без пересборки.
 *
 * Фильтр по языку делается в JS, а не в SQL (`.eq('lang', …)`) намеренно:
 * код должен работать и до применения миграции 011, когда колонки ещё нет.
 * Постов десятки, лишний проход по массиву дешевле падающего запроса.
 */
export async function getAllPosts(lang: BlogLang = 'ru', now: Date = new Date()): Promise<BlogPost[]> {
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
      const dbPosts = (data as BlogPostRow[])
        .map(mapRowToPost)
        .filter((post) => post.lang === lang && !isScheduledPost(post, now));

      /**
       * Файлы не должны «всплывать» после снятия статьи в БД. Активных строк
       * для этого мало: архивная/черновая строка тоже делает slug своим.
       * Отдельный лёгкий запрос за всеми slug'ами стоит одного round-trip и
       * закрывает сценарий «сняли в админке — вернулось из MDX».
       */
      const { data: slugRows } = await supabase.from('blog_posts').select('slug');
      const allDbSlugs = new Set(
        slugRows
          ? slugRows.map((row) => String((row as { slug?: unknown }).slug ?? ''))
          : dbPosts.map((post) => post.slug),
      );
      return withFilePosts(dbPosts, lang, now, allDbSlugs);
    }
  }
  return filePosts(false, now).filter((post) => post.lang === lang);
}

/**
 * Один опубликованный пост по slug.
 *
 * Язык проверяется после выборки: одинаковый slug в двух языках — это две
 * разные статьи, и /blog/<en-slug> должен отдавать 404, а не англоязычный текст.
 * Запланированный пост тоже 404: страница не должна открываться раньше даты.
 */
export async function getPostBySlug(
  slug: string,
  lang: BlogLang = 'ru',
  now: Date = new Date(),
): Promise<BlogPost | null> {
  const supabase = serviceClient();
  if (supabase) {
    // Без `.eq('status','active')`: если строка есть, но снята/черновик, файл
    // с тем же slug не должен вернуть статью на сайт. Статус проверяем ниже.
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (error) {
      console.error('[blog] getPostBySlug failed:', error.message);
    } else if (data) {
      const row = data as BlogPostRow;
      if (row.status !== 'active') return null;
      const post = mapRowToPost(row);
      return post.lang === lang && !isScheduledPost(post, now) ? post : null;
    }
  }

  const filePost =
    readPostFile(path.join(BLOG_DIR, `${slug}.mdx`), false) ??
    readPostFile(path.join(BLOG_DIR, `${slug}.md`), false);
  return filePost && filePost.lang === lang && !isScheduledPost(filePost, now) ? filePost : null;
}

/** Все посты для админки, включая черновики, оба языка и отложенные статьи. */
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
  // includeScheduled: редактор должен видеть и править будущие публикации.
  return filePosts(true, new Date(), true);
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
