/**
 * Типы снимка сайта для публичного AEO-аудита.
 *
 * Отличие от `AxSiteFacts` (AX-дизайнер): здесь нужны не формы и ARIA, а
 * сигналы цитируемости — robots-правила, llms.txt, JSON-LD, структура ответа,
 * мета и доверие. Сырые ответы хранятся отдельно (`SiteSnapshot`), чтобы
 * парсер можно было проверить фикстурой без сети, а скоринг не зависел от
 * HTML-строки.
 *
 * Модуль изоморфный: его импортирует и серверный API, и тесты. `node:`-импортов
 * здесь нет.
 */

/** Наличие и статус вспомогательного файла. */
export interface SiteResource {
  ok: boolean;
  status: number;
  text: string;
  chars: number;
  finalUrl: string;
  error: string | null;
  truncated: boolean;
}

/** Сырой снимок четырёх публичных GET-ответов. */
export interface SiteSnapshot {
  requestedUrl: string;
  origin: string;
  fetchedAt: string;
  home: SiteResource;
  robots: SiteResource;
  llms: SiteResource;
  sitemap: SiteResource;
  /** Ни один источник не ответил — сайт не прочитан. */
  ok: boolean;
  error: string | null;
}

export interface SiteHeading {
  level: number;
  text: string;
}

export interface SiteJsonLd {
  blocks: number;
  types: string[];
  hasFaqPage: boolean;
  hasSameAs: boolean;
  invalidBlocks: number;
}

export interface SiteRobots {
  ok: boolean;
  status: number;
  text: string;
  sitemapLine: boolean;
  /** AI-краулеры, которым `Disallow` закрывает `/`. */
  blockedBots: string[];
  /** AI-краулеры, которым корень открыт (по умолчанию — все). */
  allowedBots: string[];
  error: string | null;
}

export interface SiteFacts {
  requestedUrl: string;
  origin: string;
  fetchedAt: string;
  status: number;
  ok: boolean;
  error: string | null;

  title: string;
  description: string;
  h1: string;
  h1Count: number;
  headings: SiteHeading[];
  lang: string;
  canonical: string;
  ogImage: string;
  noindex: boolean;

  /** Первый абзац: по нему проверяем ответ в первых 60 словах. */
  firstParagraph: string;
  wordCount: number;
  imagesTotal: number;
  imagesWithAlt: number;
  hreflangCount: number;
  textLength: number;

  jsonLd: SiteJsonLd;
  robots: SiteRobots;
  llmsTxt: SiteResource;
  sitemap: SiteResource & { urls: number };

  contactLinks: number;
  socialLinks: number;
  contactPageLink: boolean;
  reviewsSignal: boolean;

  jsRendered: boolean;
  truncated: boolean;
}
