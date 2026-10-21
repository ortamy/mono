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
};
