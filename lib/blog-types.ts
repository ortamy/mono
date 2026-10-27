/** Язык статьи: ru — /blog, en — /en/blog. Совпадает с CHECK в blog_posts.lang. */
export type BlogLang = 'ru' | 'en';

/** Языки, которые блог реально отдаёт. Используется в sitemap и hreflang. */
export const BLOG_LANGS: BlogLang[] = ['ru', 'en'];

export type BlogFrontmatter = {
  title: string;
  description: string;
  date: string; // ISO
  updated?: string; // ISO
  keywords: string[];
  status: 'active' | 'archived' | 'draft';
  author: string;
  cover?: string; // опционально
};

export type BlogPost = BlogFrontmatter & {
  slug: string;
  content: string;
  readingTime: number; // мин
  /** Язык статьи. У статей из content/blog его нет — считаем русским. */
  lang: BlogLang;
  /** SEO-заголовок для generateMetadata; если пуст — используем title */
  seo_title?: string | null;
  /** SEO-описание для generateMetadata; если пуст — используем description */
  seo_description?: string | null;
  /** Статус автоматической проверки: pass | fail | null */
  review_status?: string | null;
  /** Список проблем, найденных критиком */
  review_issues?: string[] | null;
};

/** Статусы, которые разрешает CHECK-констрейнт таблицы blog_posts. */
export type BlogStatus = 'draft' | 'active' | 'needs_revision';

/**
 * Запись блога в том виде, в каком её видит админка.
 *
 * Отличается от BlogPost: здесь поля ровно такие, как в таблице (`created_at`,
 * `updated_at`, nullable SEO-поля приведены к пустым строкам), чтобы форма
 * редактирования не смешивала дату публикации с датой изменения.
 */
export interface AdminBlogPost {
  slug: string;
  title: string;
  seo_title: string;
  seo_description: string;
  content: string;
  cover: string;
  status: BlogStatus;
  lang: BlogLang;
  keywords: string[];
  created_at: string;
  updated_at: string;
  /** Статус автоматической проверки: pass | fail | null (ещё не проверялась) */
  review_status?: 'pass' | 'fail' | null;
  /** Список проблем, найденных критиком */
  review_issues?: string[] | null;
}

/** Ниши, под которые SEO-стратег предлагает темы. */
export type BlogNiche = 'dental' | 'hotel' | 'saas';

/** Ниши для селектора в админке: значение формы и подпись. */
export const BLOG_NICHES: { value: BlogNiche; label: string }[] = [
  { value: 'dental', label: 'Клиника' },
  { value: 'hotel', label: 'Отель' },
  { value: 'saas', label: 'SaaS' },
];

/**
 * Идея темы от SEO-стратега. `keyword` — поисковый запрос, под который пишется
 * статья; `angle` — угол подачи и B2B-боль, которую тема закрывает.
 */
export interface BlogTopicIdea {
  title: string;
  keyword: string;
  angle: string;
}

/** Тело запроса к POST /api/admin/blog/suggest-topics. */
export interface BlogTopicsInput {
  niche: BlogNiche;
  lang: BlogLang;
}

/** Тело запроса к POST /api/admin/blog. */
export interface AdminBlogSaveInput {
  slug: string;
  title: string;
  seo_title?: string;
  seo_description?: string;
  content: string;
  cover?: string;
  status: BlogStatus;
  lang: BlogLang;
  keywords?: string[];
}

/** Черновик, который возвращает AI-генератор (ещё не сохранён в базу). */
export interface BlogDraft {
  slug: string;
  title: string;
  seo_title: string;
  seo_description: string;
  content: string;
  keywords: string[];
  lang: BlogLang;
}

/** Публичный путь статьи: RU — /blog/…, EN — /en/blog/… */
export function blogPostPath(slug: string, lang: BlogLang): string {
  return lang === 'en' ? `/en/blog/${slug}/` : `/blog/${slug}/`;
}

/** Публичный путь списка статей. */
export function blogIndexPath(lang: BlogLang): string {
  return lang === 'en' ? '/en/blog/' : '/blog/';
}
