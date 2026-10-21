import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { BlogPost, BlogFrontmatter } from '@/lib/blog-types';

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

export function parseReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

function readPostFile(filePath: string, includeAll = false): BlogPost | null {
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

export function getAllPosts(includeAllOrOpts?: boolean | { includeAll?: boolean }): BlogPost[] {
  const includeAll = typeof includeAllOrOpts === 'boolean' ? includeAllOrOpts : !!includeAllOrOpts?.includeAll;
  if (!fs.existsSync(BLOG_DIR)) return [];
  const files = fs
    .readdirSync(BLOG_DIR)
    .filter((f) => /\.mdx?$/.test(f));
  const posts: BlogPost[] = [];
  for (const f of files) {
    const post = readPostFile(path.join(BLOG_DIR, f), includeAll);
    if (post) posts.push(post);
  }
  posts.sort((a, b) => {
    const da = new Date(a.updated ?? a.date).getTime();
    const db = new Date(b.updated ?? b.date).getTime();
    return db - da;
  });
  return posts;
}

export function getPostBySlug(slug: string, includeAllOrOpts?: boolean | { includeAll?: boolean }): BlogPost | null {
  const includeAll = typeof includeAllOrOpts === 'boolean' ? includeAllOrOpts : !!includeAllOrOpts?.includeAll;
  const filePath = path.join(BLOG_DIR, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) {
    const md = path.join(BLOG_DIR, `${slug}.md`);
    if (!fs.existsSync(md)) return null;
    return readPostFile(md, includeAll);
  }
  return readPostFile(filePath, includeAll);
}

export function getRelatedPosts(slug: string, limit = 3): BlogPost[] {
  const current = getPostBySlug(slug);
  if (!current) return [];
  const others = getAllPosts().filter((p) => p.slug !== slug);
  const scored = others.map((p) => {
    const intersection = p.keywords.filter((k) => current.keywords.includes(k)).length;
    return { post: p, score: intersection };
  });
  scored.sort((a, b) => b.score - a.score || new Date(b.post.updated ?? b.post.date).getTime() - new Date(a.post.updated ?? a.post.date).getTime());
  return scored.slice(0, limit).map((s) => s.post);
}
