import type { Metadata } from 'next';
import { canonicalPageUrl, assetUrl } from '@/lib/site';

// Картинка генерируется роутом /api/og (satori), а не лежит файлом: одна
// картинка на все страницы, всегда в актуальном стиле лендинга.
//
// В статическом экспорте для GitHub Pages роута по этому адресу нет: Next
// выкладывает обработчик файлом без расширения (out/api/og), а краулеры читают
// Content-Type из расширения. Поэтому scripts/build-static.mjs кладёт ту же
// картинку в /og.png и подставляет сюда NEXT_PUBLIC_OG_IMAGE.
export const OG_IMAGE = process.env.NEXT_PUBLIC_OG_IMAGE || '/api/og/';

/** Подпись OG-картинки: одна на весь сайт, для соцсетей и скринридеров. */
export const OG_ALT = 'mono. — AI-агенты для e-commerce и SaaS: RAG, поддержка, продажи, контент';

export interface PageMeta {
  title: string;
  description: string;
  /** Путь страницы с ведущим слэшем, например '/web'. Используется для canonical и og:url. */
  path?: string;
  /** hreflang: ключ языка → путь (например { ru: '/ai-agents', en: '/en/ai-agents' }). */
  languages?: Record<string, string>;
  /**
   * robots-директива для страниц, которые нельзя индексировать: несуществующий
   * продукт, waitlist, внутренняя витрина. Не задана — обычная индексация.
   */
  robots?: Metadata['robots'];
}

/**
 * og:locale выводится из пути, а не задаётся каждой страницей руками: иначе при
 * добавлении перевода легко забыть поле, и англоязычная страница уезжала бы в
 * соцсети с русской локалью. Канонический язык сайта — русский, поэтому
 * умолчание ru_RU.
 */
function ogLocaleFor(path: string): string {
  if (/^\/en(\/|$)/.test(path)) return 'en_US';
  if (/^\/ka(\/|$)/.test(path)) return 'ka_GE';
  return 'ru_RU';
}

/**
 * Единый builder метаданных страницы: canonical, openGraph и twitter-карточка
 * с абсолютными URL. metadataBase задаётся в корневом layout.
 * Canonical всегда указывает на CANONICAL_HOST (Render или свой домен), даже
 * если сборка идёт на другом хосте: зеркало не должно конкурировать в индексе.
 */
export function buildMetadata({ title, description, path = '/', languages, robots }: PageMeta): Metadata {
  const url = canonicalPageUrl(path);
  const image = assetUrl(OG_IMAGE);
  const languageMap = languages
    ? Object.fromEntries(Object.entries(languages).map(([lang, langPath]) => [lang, canonicalPageUrl(langPath)]))
    : undefined;
  return {
    title,
    description,
    ...(robots ? { robots } : {}),
    alternates: { canonical: url, ...(languageMap ? { languages: languageMap } : {}) },
    openGraph: {
      title,
      description,
      type: 'website',
      url,
      siteName: 'mono.',
      locale: ogLocaleFor(path),
      images: [{ url: image, width: 1200, height: 630, alt: OG_ALT }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

/**
 * Значения по умолчанию для страниц, которые не задают свои (app/about и т.д.).
 * Описание отражает текущее позиционирование — продуктовый дизайн и
 * ИИ-автоматизация для e-commerce и SaaS, а не только магазины «под ключ».
 */
export const SITE_TITLE_DEFAULT = 'mono. — продуктовый дизайн и ИИ-автоматизация';
export const SITE_DESCRIPTION_DEFAULT =
  'Проектирую интерфейсы, которые приносят прибыль, и автоматизирую рутину с помощью ИИ. E-commerce, SaaS, маркетплейсы.';