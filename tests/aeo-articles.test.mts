// Кластер AEO: пять статей, которые продают бесплатный скан и AEO-агента.
//
// Проверяется контент, а не вёрстка: объём, H2 из плана (ровно и по порядку),
// главный запрос в H1 / первом H2 / первом абзаце, внутренние ссылки, CTA,
// таблица, списки и отсутствие запрещённых клише. Тест ловит расхождение плана
// и текста до публикации, а не после.
import { readFileSync } from 'node:fs';
import matter from 'gray-matter';

import { BLOG_AEO_SLUGS, BLOG_PLAN } from '../lib/blog-plan';
import { containsKeyword } from '../lib/blog-quality';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Клише и вода, которые запрещены редполитикой (см. lib/blog-ai.ts). */
const BANNED = [
  'в современном мире',
  'не секрет, что',
  'давайте разберёмся',
  'давайте разберемся',
  'в эпоху',
  'играет ключевую роль',
  'не является секретом',
  'стоит отметить',
  'итак,',
];

/** Первый содержательный абзац: не заголовок, не список, не таблица. */
function firstParagraph(body: string): string {
  const blocks = body.split(/\n{2,}/);
  return (
    blocks.find((block) => {
      const line = block.trim();
      if (!line) return false;
      if (line.startsWith('#')) return false;
      if (line.startsWith('|')) return false;
      if (line.startsWith('>')) return false;
      if (line.startsWith('```')) return false;
      if (/^([-*]|\d+\.)\s/.test(line)) return false;
      return true;
    }) ?? ''
  );
}

check('кластер AEO объявлен в плане', BLOG_AEO_SLUGS.length === 5, String(BLOG_AEO_SLUGS.length));

for (const slug of BLOG_AEO_SLUGS) {
  const entry = BLOG_PLAN.find((item) => item.slug === slug);
  check(`${slug}: есть в BLOG_PLAN`, Boolean(entry));
  if (!entry) continue;

  const raw = read(`../content/blog/${slug}.mdx`);
  const { data, content } = matter(raw);
  const body = content.trim();
  // Код-примеры не считаем ни словами статьи, ни H1, ни ссылками: внутри
  // llms.txt-шаблона первая строка честно начинается с «# », но это не
  // заголовок страницы, а содержимое файла.
  const prose = body.replace(/```[\s\S]*?```/g, '').trim();
  const h2 = [...prose.matchAll(/^## (.+)$/gm)].map((match) => match[1].trim());
  const words = prose.split(/\s+/).filter(Boolean).length;
  const [minWords, maxWords] = entry.wordTarget;

  check(`${slug}: title совпадает с планом`, data.title === entry.title, String(data.title));
  check(`${slug}: H1 без двоеточия`, !String(data.title).includes(':'));
  check(
    `${slug}: seo_title не длиннее 60`,
    typeof data.seo_title === 'string' && data.seo_title.length <= 60,
    `${String(data.seo_title).length} символов`,
  );
  check(
    `${slug}: description 120-160 символов`,
    typeof data.description === 'string' &&
      data.description.length >= 120 &&
      data.description.length <= 160,
    `${String(data.description).length}`,
  );
  check(`${slug}: status active`, data.status === 'active', String(data.status));
  check(
    `${slug}: дата ISO, updated = date`,
    /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) && data.updated === data.date,
    `${String(data.date)} / ${String(data.updated)}`,
  );
  check(
    `${slug}: ключевые слова из 4+ фраз`,
    Array.isArray(data.keywords) && data.keywords.length >= 4,
    String(Array.isArray(data.keywords) ? data.keywords.length : data.keywords),
  );
  check(`${slug}: объём ${minWords}-${maxWords} слов`, words >= minWords && words <= maxWords, String(words));
  check(`${slug}: тело не начинается с H1`, !/^#\s/m.test(prose));
  check(
    `${slug}: H2 совпадают с планом по порядку`,
    JSON.stringify(h2) === JSON.stringify(entry.outline),
    `${h2.length} H2`,
  );
  check(
    `${slug}: главный запрос в H1`,
    containsKeyword(String(data.title), entry.keyword),
    entry.keyword,
  );
  check(
    `${slug}: главный запрос в первом H2`,
    Boolean(h2[0]) && containsKeyword(h2[0], entry.keyword),
    h2[0] ?? '—',
  );
  check(
    `${slug}: главный запрос в первом абзаце`,
    containsKeyword(firstParagraph(prose), entry.keyword),
  );

  const linked = entry.internalLinks.filter((link) => prose.includes(`/blog/${link.slug}/`));
  check(
    `${slug}: минимум две внутренние ссылки из плана`,
    linked.length >= 2,
    `${linked.length}: ${linked.map((link) => link.slug).join(', ')}`,
  );
  check(
    `${slug}: CTA ведёт на ${entry.cta.href}`,
    prose.includes(`](${entry.cta.href})`),
  );
  check(`${slug}: есть таблица`, /^\|.+\|\s*$/m.test(prose));
  check(
    `${slug}: есть маркированные списки`,
    (prose.match(/^[-*]\s/gm) ?? []).length >= 6,
    String((prose.match(/^[-*]\s/gm) ?? []).length),
  );
  check(`${slug}: есть выделение жирным`, /\*\*[^*]+\*\*/.test(prose));
  check(
    `${slug}: нет запрещённых клише`,
    !BANNED.some((phrase) => prose.toLowerCase().includes(phrase)),
    BANNED.filter((phrase) => prose.toLowerCase().includes(phrase)).join(' | ') || 'none',
  );
  check(`${slug}: нет внешних ссылок`, !/(?:https?:\/\/)/.test(prose));
  check(`${slug}: нет восклицательных знаков`, !prose.includes('!'));

  console.log(`     ${slug}: ${words} слов, ${h2.length} H2, ${linked.length} внутренних ссылок`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
