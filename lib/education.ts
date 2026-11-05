import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import matter from 'gray-matter';

import groupsConfig from './education-groups.json';
import { markdownToHtml } from './markdown';
import type { EducationDoc, EducationGroup, EducationSection } from './education-types';

/**
 * Сборщик раздела «Обучение» (`/admin/education`).
 *
 * Читает markdown из `content/education` **на этапе сборки**: страница — Server
 * Component, поэтому и Render, и статический экспорт получают готовый HTML без
 * запросов к API и без `fs` в браузерном бандле.
 *
 * Новый материал — это новый файл с frontmatter: он появляется в меню сам.
 * Обязательные поля проверяет `scripts/check-education.mts`; если поля нет,
 * сборка не падает, а материал получает безопасные значения по умолчанию.
 *
 * Парсер тот же, что у блога и `/docs` (`lib/markdown.ts`): GFM-подмножество
 * без JSX, сырой HTML экранируется. Поэтому `.mdx` здесь — расширение ради
 * редакторов, а не MDX-рантайм.
 */

const EDUCATION_ROOT = join(process.cwd(), 'content', 'education');

/** Через сколько дней после `reviewed` материал считается устаревшим. */
export const REVIEW_DUE_DAYS = 90;

/** Репозиторий для ссылки «Править на GitHub». */
export const GITHUB_REPO = process.env.NEXT_PUBLIC_GITHUB_REPO || 'ortamy/mono';

const GITHUB_BRANCH = 'main';

interface GroupMeta {
  id: string;
  title: string;
  order: number;
}

const GROUP_META = groupsConfig as GroupMeta[];
const OTHER_GROUP: GroupMeta = { id: 'other', title: 'Прочее', order: 999 };
const GROUP_INDEX = new Map([...GROUP_META, OTHER_GROUP].map((group) => [group.id, group]));

/** Заголовок `##` в тексте: с него начинается очередной аккордеон. */
const SECTION_HEADING = /^##\s+(.+)$/;

function walk(dir: string): string[] {
  const found: string[] = [];

  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;

    const full = join(dir, item.name);
    if (item.isDirectory()) {
      found.push(...walk(full));
      continue;
    }

    if (item.isFile() && /\.mdx?$/i.test(item.name)) {
      found.push(full);
    }
  }

  return found;
}

/**
 * Делит файл на вступление и пункты по `##`. Внутри fenced code-блоков
 * заголовки не ищем: в командах встречаются строки вида `## комментарий`.
 */
export function splitEducationDoc(source: string): {
  intro: string;
  sections: { title: string; body: string }[];
} {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const intro: string[] = [];
  const sections: { title: string; body: string[] }[] = [];
  let current: { title: string; body: string[] } | null = null;
  let inCode = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      if (current) current.body.push(line);
      else intro.push(line);
      continue;
    }

    const heading = inCode ? null : SECTION_HEADING.exec(line.trim());
    if (heading) {
      if (current) sections.push(current);
      current = { title: heading[1].trim(), body: [] };
      continue;
    }

    if (current) current.body.push(line);
    else intro.push(line);
  }

  if (current) sections.push(current);

  return {
    intro: intro.join('\n').trim(),
    sections: sections
      .map((section) => ({ title: section.title, body: section.body.join('\n').trim() }))
      .filter((section) => section.title.length > 0),
  };
}

/** Подпись аккордеона без markdown-разметки: `**502**` → `502`. */
function plainTitle(title: string): string {
  return title
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Текст для поиска: разметка вырезается, содержимое code-блоков остаётся.
 * Иначе поиск по `TELEGRAM_CHAT_ID` или `502` не находил бы команды, ради
 * которых инструкцию и открывают.
 */
export function educationPlainText(markdown: string): string {
  return markdown
    .replace(/```[^\n]*/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, ' ')
    .replace(/^\s*>\s?/gm, ' ')
    .replace(/^\s*[-*+]\s+/gm, ' ')
    .replace(/^\s*\d+\.\s+/gm, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/gm, ' ')
    // Подчёркивания не вырезаем: `TELEGRAM_CHAT_ID` — это имя переменной,
    // ради которого поиск и открывают.
    .replace(/[|`*~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headingOf(source: string): string {
  const line = source.split('\n').find((item) => /^#\s+\S/.test(item.trim()));
  if (!line) return '';
  return line
    .trim()
    .replace(/^#\s+/, '')
    .replace(/[`*]/g, '')
    .trim();
}

/** Не указанная дата считается «требует проверки»: материал без владельца не должен выглядеть свежим. */
export function isReviewDue(
  reviewed: string | null,
  now: Date = new Date(),
  days: number = REVIEW_DUE_DAYS,
): boolean {
  if (!reviewed) return true;

  const time = Date.parse(`${reviewed}T00:00:00Z`);
  if (Number.isNaN(time)) return true;

  return now.getTime() - time > days * 24 * 60 * 60 * 1000;
}

/** `2026-10-28` → `28.10.2026`; форматируем на сервере, чтобы не ловить hydration mismatch. */
function formatReviewDate(reviewed: string): string {
  const [year, month, day] = reviewed.split('-');
  return `${day}.${month}.${year}`;
}

/** YAML-дата может прийти и строкой, и `Date` — приводим к `YYYY-MM-DD`. */
function reviewedOf(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

/**
 * Короткая подпись для меню: `nav` из frontmatter. Пустое или отсутствующее
 * поле — берём полное название, чтобы материал не пропал из списка из-за
 * забытого frontmatter. Максимум два слова проверяет `scripts/check-education.mts`.
 */
function navTitleOf(value: unknown, fallback: string): string {
  const nav = typeof value === 'string' ? plainTitle(value) : '';
  return nav || fallback;
}

function readTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').map((item) => item.trim());
}

function readSources(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildDoc(fullPath: string, now: Date): EducationDoc {
  const slug = relative(EDUCATION_ROOT, fullPath).split(sep).join('/').replace(/\.mdx?$/i, '');
  const sourcePath = `content/education/${slug}.mdx`;

  let raw: string;
  try {
    raw = readFileSync(fullPath, 'utf8');
  } catch (error) {
    throw new Error(
      `[education] Не удалось прочитать ${sourcePath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const { data, content } = matter(raw);
  const title =
    typeof data.title === 'string' && data.title.trim() ? data.title.trim() : headingOf(content) || slug;
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const groupId = typeof data.group === 'string' && GROUP_INDEX.has(data.group) ? data.group : OTHER_GROUP.id;
  const group = GROUP_INDEX.get(groupId) ?? OTHER_GROUP;
  const order = Number.isFinite(Number(data.order)) ? Number(data.order) : 500;
  const owner =
    typeof data.owner === 'string' && data.owner.trim() ? data.owner.trim() : 'Не назначен';
  const reviewed = reviewedOf(data.reviewed);
  const tags = readTags(data.tags);
  const sources = readSources(data.sources);
  const reviewDue = isReviewDue(reviewed, now);

  const { intro, sections } = splitEducationDoc(content);
  const rendered: EducationSection[] = sections.map((section, index) => ({
    id: `${slug}-${index + 1}`,
    title: plainTitle(section.title),
    html: markdownToHtml(section.body),
    // Теги в текст не подмешиваем: по ним ищет панель, а сниппет должен
    // показывать тело инструкции, а не список тегов.
    text: educationPlainText(`${section.title} ${section.body}`),
  }));

  return {
    slug,
    title,
    navTitle: navTitleOf(data.nav, title),
    description,
    groupId: group.id,
    groupTitle: group.title,
    order,
    owner,
    reviewed,
    reviewedLabel: reviewed ? formatReviewDate(reviewed) : null,
    reviewDue,
    sourcePath,
    githubUrl: `https://github.com/${GITHUB_REPO}/blob/${GITHUB_BRANCH}/${sourcePath}`,
    tags,
    sources,
    introHtml: markdownToHtml(intro),
    sections: rendered,
  };
}

/** Все материалы раздела, отсортированные по `order` и названию. */
export function getEducationDocs(now: Date = new Date()): EducationDoc[] {
  return walk(EDUCATION_ROOT)
    .map((fullPath) => buildDoc(fullPath, now))
    .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'ru'));
}

/**
 * Материалы, сгруппированные для меню. Пустые группы не попадают в дерево.
 * Функция вызывается в Server Component, поэтому чтение файлов остаётся на
 * сервере и на этапе сборки.
 */
export function getEducationGroups(now: Date = new Date()): EducationGroup[] {
  const docs = getEducationDocs(now);

  return [...GROUP_META, OTHER_GROUP]
    .sort((a, b) => a.order - b.order)
    .map((group) => ({
      id: group.id,
      title: group.title,
      docs: docs.filter((doc) => doc.groupId === group.id),
    }))
    .filter((group) => group.docs.length > 0);
}
