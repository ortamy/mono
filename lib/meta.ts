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

/**
 * Версия OG-карточки — часть URL картинки (`?v=2`).
 *
 * Telegram, WhatsApp и Slack кэшируют превью по точному URL и после редизайна
 * карточки продолжали показывать старую белую картинку с ценами: тот же адрес
 * `/api/og/` отдавал уже новый PNG, но мессенджер в сеть за ним не ходил.
 * Меняйте это число при каждом изменении карточки в app/api/og/route.tsx —
 * `?v=N` делает URL новым, и превью перезапрашивается само, без ручных
 * `?v=` в отправляемых ссылках.
 */
export const OG_IMAGE_VERSION = '2';

/** Абсолютный URL OG-картинки со сбросом кэша соцсетей: /api/og/?v=2. */
export function ogImageUrl(): string {
  const base = assetUrl(OG_IMAGE);
  return `${base}${base.includes('?') ? '&' : '?'}v=${OG_IMAGE_VERSION}`;
}

/** Подпись OG-картинки: одна на весь сайт, для соцсетей и скринридеров. */
export const OG_ALT =
  'mono. — маркетплейс AI-агентов: наймите специалиста или проверьте видимость сайта в ChatGPT';

export interface PageMeta {
  title: string;
  description: string;
  /**
   * og:title и twitter:title, если для превью нужна другая формулировка, чем
   * в <title>. Так на главной: в тайтле живёт SEO-фраза «наймите команду», а в
   * карточке мессенджера — короткий брендовый заголовок с «| mono.».
   * Не задано — берётся title.
   */
  ogTitle?: string;
  /** og:description и twitter:description. Не задано — берётся description. */
  ogDescription?: string;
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
export function buildMetadata({
  title,
  description,
  path = '/',
  languages,
  robots,
  ogTitle,
  ogDescription,
}: PageMeta): Metadata {
  const url = canonicalPageUrl(path);
  const image = ogImageUrl();
  const socialTitle = ogTitle ?? title;
  const socialDescription = ogDescription ?? description;
  const languageMap = languages
    ? Object.fromEntries(Object.entries(languages).map(([lang, langPath]) => [lang, canonicalPageUrl(langPath)]))
    : undefined;
  return {
    title,
    description,
    ...(robots ? { robots } : {}),
    alternates: { canonical: url, ...(languageMap ? { languages: languageMap } : {}) },
    openGraph: {
      title: socialTitle,
      description: socialDescription,
      type: 'website',
      url,
      siteName: 'mono.',
      locale: ogLocaleFor(path),
      images: [{ url: image, width: 1200, height: 630, alt: OG_ALT }],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description: socialDescription,
      images: [image],
    },
  };
}

/**
 * Значения по умолчанию для страниц, которые не задают свои (app/about и т.д.).
 *
 * Позиционирование — маркетплейс AI-агентов, а не веб-студия. Заголовок уже
 * содержит «| mono.», потому что это финальная строка (шаблон `%s | mono.` в
 * корневом layout применяется только к title дочерних страниц, og:title — нет).
 * Этот же заголовок уходит в og:title корневого layout, поэтому он же и есть
 * подпись превью сайта в Telegram и WhatsApp.
 */
export const SITE_TITLE_DEFAULT = 'Маркетплейс AI-агентов | mono.';
export const SITE_DESCRIPTION_DEFAULT =
  'Наймите команду AI-агентов для бизнеса. Или проверьте бесплатно, рекомендует ли ChatGPT ваш сайт или конкурентов.';
