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
  /**
   * Выбранные заголовки ответа (content-type, link, x402/платёжные). Нужны
   * только B2A-слою; старые фикстуры и сохранённые факты живут без поля.
   */
  headers?: Record<string, string>;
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

/** Поля Organization/LocalBusiness, которые реально были в JSON-LD. */
export interface SiteOrganization {
  name: string | null;
  url: string | null;
  telephone: string | null;
  email: string | null;
  address: string | null;
  sameAs: string[];
}

/** Пара «вопрос → ответ» из JSON-LD FAQPage или видимых H2/H3. */
export interface SiteFaqPair {
  question: string;
  answer: string;
}

export interface SiteJsonLd {
  blocks: number;
  types: string[];
  hasFaqPage: boolean;
  hasSameAs: boolean;
  invalidBlocks: number;
  /**
   * Опциональные поля для генерации артефактов. Старые фикстуры/сохранённые
   * факты могут их не иметь; парсер заполняет, `build` проверяет наличие.
   */
  sameAsUrls?: string[];
  organization?: SiteOrganization | null;
  faqPairs?: SiteFaqPair[];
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
  /** `og:site_name` — самый надёжный брендовый сигнал после JSON-LD. */
  siteName?: string;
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
  /**
   * Ссылки целиком, а не только счётчики: из `tel:`/`mailto:` собирается
   * `contactPoint` JSON-LD, из соцссылок — `sameAs`. Опциональны для старых
   * фикстур и сохранённых фактов.
   */
  contactHrefs?: string[];
  socialUrls?: string[];
  /** Видимые пары «вопрос → ответ»; JSON-LD-пары лежат в `jsonLd.faqPairs`. */
  faqPairs?: SiteFaqPair[];
  contactPageLink: boolean;
  reviewsSignal: boolean;

  jsRendered: boolean;
  truncated: boolean;
}
