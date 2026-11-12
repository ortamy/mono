import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { markdownToHtml } from './markdown';
import type { DocEntry, DocGroup } from './docs-types';

/**
 * Сборщик публичной документации `/docs`.
 *
 * Почему whitelist, а не обход папки: `public-docs/` — публичный контур, и
 * случайно положенный туда черновик, внутренний отчёт или файл с секретом не
 * должен сам стать страницей. Новый файл появляется в оглавлении только после
 * явной строки в `PUBLIC_DOCS` ниже. Рекурсивного `walkMarkdown`, как в
 * внутреннем сборщике, здесь нет намеренно: незалистанные файлы невидимы
 * by design.
 *
 * Внутренняя документация `docs/` сюда не попадает вообще: это другой корень и
 * другая аудитория. Публичный раздел читает только `public-docs/`.
 *
 * Файлы читаются на этапе сборки: страницы помечены `force-static`, поэтому
 * статический экспорт получает готовый HTML без сервера и без `fs` в рантайме.
 */

const PUBLIC_DOCS_ROOT = join(process.cwd(), 'public-docs');

/** Описание одного публичного документа: всё, кроме собранного HTML. */
export interface PublicDocDefinition {
  /** Адрес страницы: `/docs/<slug>/`. Не совпадает с именем файла. */
  slug: string;
  /** Имя markdown-файла внутри `public-docs/`. Только basename. */
  file: string;
  title: string;
  description: string;
  groupId: string;
  groupTitle: string;
}

/**
 * Публичное оглавление в порядке показа. Это единственный источник правды:
 * и меню, и карточки индекса, и `generateStaticParams`, и sitemap строятся
 * отсюда, поэтому забыть зарегистрировать файл нельзя — он просто не выйдет.
 */
export const PUBLIC_DOCS: readonly PublicDocDefinition[] = [
  {
    slug: 'api-reference',
    file: 'API_REFERENCE.md',
    title: 'API reference',
    description:
      'Публичные роуты mono. и интеграция: AEO-аудит, виджет и служебные входы без админской сессии.',
    groupId: 'api',
    groupTitle: 'API',
  },
  {
    slug: 'aeo-guide',
    file: 'AEO_GUIDE.md',
    title: 'AEO: как вас находят AI-ответы',
    description:
      'Как бизнес становится видимым в AI-поиске: ChatGPT, Perplexity, Claude и Google AI ищут ответы по вашему сайту.',
    groupId: 'guides',
    groupTitle: 'Руководства',
  },
  {
    slug: 'b2a-guide',
    file: 'B2A_GUIDE.md',
    title: 'B2A и x402: продажи AI-агентам',
    description:
      'Автономные AI-покупатели, оплата по x402 и витрина, готовая принимать машинные заказы без человека.',
    groupId: 'guides',
    groupTitle: 'Руководства',
  },
];

export const PUBLIC_DOC_SLUGS = PUBLIC_DOCS.map((d) => d.slug);

/**
 * Точное совпадение со slug из whitelist. Никаких нормализаций путей и
 * `decodeURIComponent`: аргумент приходит из URL, и `../` или `%2e%2e/` не
 * должны превратиться в валидный slug.
 */
export function isPublicDocSlug(value: string): boolean {
  return PUBLIC_DOCS.some((doc) => doc.slug === value);
}

/** Канонический адрес документа. Хвостовой слэш обязателен: trailingSlash: true. */
export function publicDocHref(slug: string): string {
  return `/docs/${slug}/`;
}

/**
 * Читает ровно тот файл, который прописан в whitelist. Путь к файлу берётся
 * ТОЛЬКО из `PUBLIC_DOCS`, никогда из аргумента — поэтому `slug` не может
 * вывести за пределы `public-docs/`.
 *
 * Отсутствие залистанного файла — ошибка сборки, а не пустая страница: «тихо
 * пропустить» значит выложить битую документацию и не заметить этого.
 */
function readSource(definition: PublicDocDefinition): string {
  try {
    return readFileSync(join(PUBLIC_DOCS_ROOT, definition.file), 'utf8');
  } catch {
    throw new Error(
      `[public-docs] не найден файл public-docs/${definition.file} (slug «${definition.slug}»). ` +
        'Публичное оглавление читается на этапе сборки: добавьте файл в репозиторий или уберите запись из PUBLIC_DOCS.',
    );
  }
}

function toEntry(definition: PublicDocDefinition): DocEntry {
  return {
    slug: definition.slug,
    title: definition.title,
    groupTitle: definition.groupTitle,
    groupId: definition.groupId,
    html: markdownToHtml(readSource(definition)),
  };
}

/** Документ по slug или `null`, если slug не входит в белый список. */
export function getPublicDoc(slug: string): DocEntry | null {
  const definition = PUBLIC_DOCS.find((doc) => doc.slug === slug);
  if (!definition) return null;

  return toEntry(definition);
}

/**
 * Оглавление публичной документации: группы в порядке первого появления в
 * whitelist (сейчас `api`, затем `guides`), документы — в порядке записей.
 * Именно поэтому `PUBLIC_DOCS` нельзя сортировать по алфавиту.
 */
export function getPublicDocs(): DocGroup[] {
  const groups: DocGroup[] = [];

  for (const definition of PUBLIC_DOCS) {
    let group = groups.find((item) => item.id === definition.groupId);
    if (!group) {
      group = { id: definition.groupId, title: definition.groupTitle, docs: [] };
      groups.push(group);
    }
    group.docs.push(toEntry(definition));
  }

  return groups;
}
