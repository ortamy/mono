import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { markdownToHtml } from './markdown';
import type { EducationDoc, EducationSection } from './education-types';

/**
 * Сборщик раздела «Обучение» (`/admin/education`).
 *
 * Читает markdown из `content/education/` **на этапе сборки**: страница —
 * Server Component, поэтому и Render, и статический экспорт получают готовый
 * HTML без запросов к API и без `fs` в браузерном бандле. Новый материал
 * добавляется здесь, в списке `DOCS`, — остальное подхватится само.
 *
 * Парсер тот же, что у блога и `/docs` (`lib/markdown.ts`): GFM-подмножество
 * без JSX, сырой HTML экранируется. Поэтому `.mdx` здесь — расширение ради
 * редакторов, а не MDX-рантайм.
 */

const EDUCATION_ROOT = join(process.cwd(), 'content', 'education');

/**
 * Порядок материалов и подписи меню. Порядок явный: от инцидентов к онбордингу
 * и продажам — так раздел читают в первый день.
 */
const DOCS: {
  slug: string;
  file: string;
  title: string;
  description: string;
}[] = [
  {
    slug: 'troubleshooting',
    file: 'troubleshooting.mdx',
    title: 'Критические ситуации',
    description:
      '502 и молчащий бот, заявки, не дошедшие до Telegram, возвраты: пошагово, с командами и местами, где смотреть логи.',
  },
  {
    slug: 'agent-setup',
    file: 'agent-setup.mdx',
    title: 'Онбординг клиента',
    description:
      'Завести клиента в базе, вставить сниппет виджета и проверить запись на приём до передачи клиенту.',
  },
  {
    slug: 'sales-scripts',
    file: 'sales-scripts.mdx',
    title: 'Скрипты продаж',
    description:
      'Письма и сообщения, follow-up, ответы на возражения и ссылки с метками — копировать и отправлять.',
  },
];

/** Заголовок `##` в тексте: с него начинается очередной аккордеон. */
const SECTION_HEADING = /^##\s+(.+)$/;

/**
 * Делит файл на вступление и пункты по `##`. Внутри fenced code-блоков
 * заголовки не ищем: в командах встречаются строки вида `## комментарий`.
 */
function splitDoc(source: string): {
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
function plainText(markdown: string): string {
  return markdown
    .replace(/```[^\n]*/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, ' ')
    .replace(/^\s*>\s?/gm, ' ')
    .replace(/^\s*[-*+]\s+/gm, ' ')
    .replace(/^\s*\d+\.\s+/gm, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/gm, ' ')
    .replace(/[|`*_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Все материалы раздела в порядке `DOCS`. Функция вызывается в Server
 * Component, поэтому чтение файлов остаётся на сервере и на этапе сборки.
 */
export function getEducationDocs(): EducationDoc[] {
  return DOCS.map(({ slug, file, title, description }) => {
    const source = readFileSync(join(EDUCATION_ROOT, file), 'utf8');
    const { intro, sections } = splitDoc(source);

    const rendered: EducationSection[] = sections.map((section, index) => ({
      id: `${slug}-${index + 1}`,
      title: plainTitle(section.title),
      html: markdownToHtml(section.body),
      text: plainText(`${section.title} ${section.body}`),
    }));

    return {
      slug,
      title,
      description,
      introHtml: markdownToHtml(intro),
      sections: rendered,
    };
  });
}
