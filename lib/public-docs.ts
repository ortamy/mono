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
 * Категории задают и хаб `/docs`, и группы сайдбара: одна структура — четыре
 * раздела. Порядок категорий и документов внутри — смысловой, не алфавитный.
 *
 * Файлы читаются на этапе сборки: страницы помечены `force-static`, поэтому
 * статический экспорт получает готовый HTML без сервера и без `fs` в рантайме.
 */

const PUBLIC_DOCS_ROOT = join(process.cwd(), 'public-docs');

/** Идентификаторы четырёх разделов хаба. */
export type PublicDocCategoryId = 'start' | 'agents' | 'api' | 'billing';

/**
 * Иконки lucide-react. Строковый union, а не React-компонент: `lib/public-docs.ts`
 * читается на сервере и в тестах, а карта «имя → компонент» живёт в
 * `components/docs/DocIcon.tsx`.
 */
export type PublicDocIconName =
  | 'rocket'
  | 'book-open'
  | 'scan-search'
  | 'sparkles'
  | 'shield-check'
  | 'bot'
  | 'code-2'
  | 'wallet'
  | 'plug'
  | 'tag'
  | 'credit-card';

/** Раздел хаба: заголовок, описание и иконка. */
export interface PublicDocCategory {
  id: PublicDocCategoryId;
  title: string;
  description: string;
  icon: PublicDocIconName;
}

/** Описание одного публичного документа: всё, кроме собранного HTML. */
export interface PublicDocDefinition {
  /** Адрес страницы: `/docs/<slug>/`. Не совпадает с именем файла. */
  slug: string;
  /** Имя markdown-файла внутри `public-docs/`. Только basename. */
  file: string;
  title: string;
  description: string;
  category: PublicDocCategoryId;
  icon: PublicDocIconName;
}

/**
 * Четыре раздела в порядке показа. Это единственный источник правды для хаба и
 * сайдбара: забыть категорию нельзя — документ без неё не попадёт в оглавление.
 */
export const PUBLIC_DOC_CATEGORIES: readonly PublicDocCategory[] = [
  {
    id: 'start',
    title: 'Начало работы',
    description: 'Первый запуск: что такое mono., как работает сканер и что сделать за три шага.',
    icon: 'rocket',
  },
  {
    id: 'agents',
    title: 'Агенты и фичи',
    description: 'AEO, Web3 Trust и B2A: что проверяет каждый агент и как читать его отчёт.',
    icon: 'bot',
  },
  {
    id: 'api',
    title: 'API и интеграции',
    description: 'Публичный контракт, оплата по x402 и подключение агента к вашему сайту.',
    icon: 'code-2',
  },
  {
    id: 'billing',
    title: 'Биллинг и тарифы',
    description: 'Agent OS, разовая покупка агента и оплата в USDT или USDC.',
    icon: 'credit-card',
  },
];

/**
 * Публичное оглавление в порядке показа. Это единственный источник правды:
 * и хаб, и меню, и `generateStaticParams`, и sitemap строятся отсюда, поэтому
 * забыть зарегистрировать файл нельзя — он просто не выйдет.
 */
export const PUBLIC_DOCS: readonly PublicDocDefinition[] = [
  /* ------------------------------- Начало работы ------------------------------ */
  {
    slug: 'quickstart',
    file: 'QUICKSTART.md',
    title: 'Быстрый старт',
    description: 'Три шага: выбрать аудит, оплатить и получить отчёт. Плюс покупка агента и первый API-вызов.',
    category: 'start',
    icon: 'rocket',
  },
  {
    slug: 'overview',
    file: 'OVERVIEW.md',
    title: 'Что такое mono.',
    description: 'Платформа AI-агентов: Agent OS, готовые роли, разовые аудиты и карта документации.',
    category: 'start',
    icon: 'book-open',
  },
  {
    slug: 'scanner',
    file: 'SCANNER.md',
    title: 'Как работает сканер',
    description: '24 детерминированные проверки, профили AEO/Web3/B2A, балл и чтение top-3.',
    category: 'start',
    icon: 'scan-search',
  },

  /* ------------------------------- Агенты и фичи ------------------------------ */
  {
    slug: 'aeo-guide',
    file: 'AEO_GUIDE.md',
    title: 'AEO: как вас находят AI-ответы',
    description:
      'Как бизнес становится видимым в AI-поиске: ChatGPT, Perplexity, Claude и Google AI ищут ответы по вашему сайту.',
    category: 'agents',
    icon: 'sparkles',
  },
  {
    slug: 'web3-trust-guide',
    file: 'WEB3_TRUST_GUIDE.md',
    title: 'Web3 Trust Audit',
    description: 'Доверие крипто-проекта в AI-поиске: Organization, sameAs, FAQ, llms.txt и контакты.',
    category: 'agents',
    icon: 'shield-check',
  },
  {
    slug: 'b2a-guide',
    file: 'B2A_GUIDE.md',
    title: 'B2A и x402: продажи AI-агентам',
    description:
      'Автономные AI-покупатели, оплата по x402 и витрина, готовая принимать машинные заказы без человека.',
    category: 'agents',
    icon: 'bot',
  },

  /* ------------------------------ API и интеграции ----------------------------- */
  {
    slug: 'api-reference',
    file: 'API_REFERENCE.md',
    title: 'API reference',
    description: 'Публичные роуты mono.: AEO-аудит, чат-виджет, health и машиночитаемые входы.',
    category: 'api',
    icon: 'code-2',
  },
  {
    slug: 'x402-guide',
    file: 'X402_GUIDE.md',
    title: 'x402: оплата по HTTP',
    description: 'USDC на Base, заголовки 402 и вызов платного аудита без аккаунта.',
    category: 'api',
    icon: 'wallet',
  },
  {
    slug: 'connect-agents',
    file: 'CONNECT_AGENTS.md',
    title: 'Как подключить агента',
    description: 'Каталог и Agent OS, встраиваемый виджет, API-ключ и проверка установки.',
    category: 'api',
    icon: 'plug',
  },

  /* ------------------------------ Биллинг и тарифы ----------------------------- */
  {
    slug: 'pricing',
    file: 'PRICING.md',
    title: 'Тарифы и покупка',
    description: 'Agent OS $29/мес, агенты от $49/мес и разовые аудиты AEO, Web3 и B2A.',
    category: 'billing',
    icon: 'tag',
  },
  {
    slug: 'payments',
    file: 'PAYMENTS.md',
    title: 'Оплата и USDC',
    description: 'USDT TRC20, банковский счёт и USDC на Base через x402: что выбрать и как не ошибиться.',
    category: 'billing',
    icon: 'credit-card',
  },
];

export const PUBLIC_DOC_SLUGS = PUBLIC_DOCS.map((d) => d.slug);

/** Категория по id — для группировки и подписей. */
export function publicDocCategory(id: PublicDocCategoryId): PublicDocCategory {
  return PUBLIC_DOC_CATEGORIES.find((category) => category.id === id) ?? PUBLIC_DOC_CATEGORIES[0];
}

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
  const category = publicDocCategory(definition.category);

  return {
    slug: definition.slug,
    title: definition.title,
    groupTitle: category.title,
    groupId: category.id,
    html: markdownToHtml(readSource(definition)),
  };
}

/** Документ по slug или `null`, если slug не входит в белый список. */
export function getPublicDoc(slug: string): DocEntry | null {
  const definition = PUBLIC_DOCS.find((doc) => doc.slug === slug);
  if (!definition) return null;

  return toEntry(definition);
}

/** Описание документа (без чтения файла) — для метаданных и блока «Читать также». */
export function getPublicDocDefinition(slug: string): PublicDocDefinition | null {
  return PUBLIC_DOCS.find((doc) => doc.slug === slug) ?? null;
}

/**
 * Оглавление для сайдбара и хаба: без чтения markdown и без HTML в payload.
 *
 * `DocGroup` требует `html`, но клиентскому `Sidebar` он не нужен. Полные
 * `getPublicDocs()` читают все файлы и сериализуют их HTML в RSC-payload — для
 * навигации это лишние сотни килобайт. Здесь достаточно метаданных whitelist.
 */
export function getPublicDocsNav(): DocGroup[] {
  return PUBLIC_DOC_CATEGORIES.map((category) => ({
    id: category.id,
    title: category.title,
    docs: PUBLIC_DOCS.filter((definition) => definition.category === category.id).map(
      (definition) => ({
        slug: definition.slug,
        title: definition.title,
        groupTitle: category.title,
        groupId: category.id,
        html: '',
      }),
    ),
  })).filter((group) => group.docs.length > 0);
}

/**
 * Оглавление публичной документации: четыре категории в порядке
 * `PUBLIC_DOC_CATEGORIES`, документы — в порядке записей `PUBLIC_DOCS`.
 * Именно поэтому оба массива нельзя сортировать по алфавиту.
 */
export function getPublicDocs(): DocGroup[] {
  return PUBLIC_DOC_CATEGORIES.map((category) => ({
    id: category.id,
    title: category.title,
    docs: PUBLIC_DOCS.filter((definition) => definition.category === category.id).map(toEntry),
  })).filter((group) => group.docs.length > 0);
}
