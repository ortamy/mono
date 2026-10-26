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
  /** SEO-заголовок для generateMetadata; если пуст — используем title */
  seo_title?: string | null;
  /** SEO-описание для generateMetadata; если пуст — используем description */
  seo_description?: string | null;
};

/** Статусы, которые разрешает CHECK-констрейнт таблицы blog_posts. */
export type BlogStatus = 'draft' | 'active';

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
  keywords: string[];
  created_at: string;
  updated_at: string;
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
}
