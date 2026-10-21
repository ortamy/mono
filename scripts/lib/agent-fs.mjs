import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const ROOT = process.cwd();
const BLOG_DIR = path.join(ROOT, 'content', 'blog');

export function readAllPosts() {
  if (!fs.existsSync(BLOG_DIR)) return [];
  const files = fs.readdirSync(BLOG_DIR).filter((f) => /\.mdx$/.test(f));
  return files.map((f) => {
    const filePath = path.join(BLOG_DIR, f);
    const raw = fs.readFileSync(filePath, 'utf8');
    const { data, content } = matter(raw);
    const slug = f.replace(/\.mdx?$/, '');
    return { slug, frontmatter: data, body: content, filePath };
  });
}

export function writePost(filePath, frontmatter, body) {
  const tmp = filePath + '.tmp';
  // Определяем окончание строк оригинала (CRLF-safe)
  let lineEnding = '\n';
  if (fs.existsSync(filePath)) {
    const buf = fs.readFileSync(filePath);
    const head = buf.slice(0, 200).toString('utf8');
    if (head.includes('\r\n')) lineEnding = '\r\n';
  }
  const out = matter.stringify(body, frontmatter);
  const normalized = lineEnding === '\r\n' ? out.replace(/\n/g, '\r\n') : out.replace(/\r\n/g, '\n');
  fs.writeFileSync(tmp, normalized, 'utf8');
  fs.renameSync(tmp, filePath);
}

export function archivePost(slug) {
  const filePath = path.join(BLOG_DIR, `${slug}.mdx`);
  const alt = path.join(BLOG_DIR, `${slug}.md`);
  const target = fs.existsSync(filePath) ? filePath : alt;
  const raw = fs.readFileSync(target, 'utf8');
  const { data, content } = matter(raw);
  data.status = 'archived';
  data.archived_at = new Date().toISOString();
  writePost(target, data, content);
  return target;
}
