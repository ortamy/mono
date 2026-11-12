/**
 * Разбор снимка сайта в факты для рубрики AEO.
 *
 * Чистая функция: получает четыре текста и возвращает типизированные факты.
 * Ни сети, ни `Date.now()` — благодаря этому скоринг воспроизводим, а парсер
 * проверяется фикстурой без моков fetch.
 */

import type {
  SiteFacts,
  SiteFaqPair,
  SiteHeading,
  SiteJsonLd,
  SiteOrganization,
  SiteRobots,
  SiteSnapshot,
} from './types';

/** Краулеры, по которым видно, пускают ли сайт в AI-поиск. */
const AI_BOTS = [
  'GPTBot',
  'OAI-SearchBot',
  'PerplexityBot',
  'ClaudeBot',
  'Google-Extended',
  'CCBot',
] as const;

const MAX_HEADINGS = 40;
/**
 * Сколько разных `@type` запоминаем. 24 покрывает реалистичный набор страницы
 * (Organization + ProfessionalService, Service + AggregateOffer, FAQPage с
 * Question/Answer, Review с Person/Rating, адрес, гео, хлебные крошки) и не
 * отсекает типы из-за порядка блоков в HTML. Прежний лимит 12 молча выбрасывал
 * `Service`, если на странице были ещё FAQ и отзывы, — проверка `jsonld_offer`
 * падала при живой разметке в документе. Лимит остаётся: он защищает парсер от
 * страницы с сотнями типов.
 */
const MAX_JSONLD_TYPES = 24;
const MAX_TITLE = 300;
const MAX_TEXT = 300;

/**
 * Служебные пиксели аналитики: Метрика, Google Analytics, пиксели рекламных
 * сетей. Контента они не показывают, поэтому требовать у них осмысленный alt
 * нельзя — правильная разметка счётчика это как раз `alt=""`.
 */
const ANALYTICS_IMAGE_SOURCES =
  /(?:mc\.yandex\.ru|yandex\.ru\/watch|google-analytics\.com|googletagmanager\.com|doubleclick\.net|facebook\.com\/tr|connect\.facebook\.net|vk\.com\/rtrg|top-fb\.ru|tiktok\.com\/i18n|hotjar\.com|bat\.bing\.com|matomo|piwik)/i;

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stripTags(value: string): string {
  return collapse(
    value
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;/g, "'"),
  );
}

function attr(tag: string, name: string): string {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(pattern);
  return match ? collapse(match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function firstMatch(html: string, pattern: RegExp, max = MAX_TEXT): string {
  const match = html.match(pattern);
  return match ? stripTags(match[1]).slice(0, max) : '';
}

/**
 * Контентное ли изображение. Пиксель счётчика, 1×1-пиксель, скрытый элемент и
 * декоративная картинка (`aria-hidden`) не претендуют на осмысленный alt:
 * у декоративного изображения `alt=""` — и есть правильная разметка (WCAG).
 * Считать их провалом значит заставлять дописывать alt туда, где его не должно
 * быть. Проверка alt_text при этом не смягчается: у настоящих картинок пустой
 * alt по-прежнему считается пропуском.
 */
function isContentImage(tag: string): boolean {
  const source = attr(tag, 'src') || attr(tag, 'data-src');
  if (source && ANALYTICS_IMAGE_SOURCES.test(source)) return false;
  if (attr(tag, 'aria-hidden').toLowerCase() === 'true') return false;
  // Значения атрибутов вырезаем перед поиском `hidden`: слово в alt не делает
  // картинку скрытой.
  const bare = tag.replace(/"[^"]*"|'[^']*'/g, '""');
  if (/(?:^|\s)hidden(?=[\s=/>])/i.test(bare)) return false;
  const style = attr(tag, 'style').replace(/\s+/g, '').toLowerCase();
  if (/display:none|visibility:hidden|left:-9{3,}|width:1px|height:1px/.test(style)) return false;
  if (attr(tag, 'width') === '1' && attr(tag, 'height') === '1') return false;
  return true;
}

function metaContent(html: string, key: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = (attr(tag, 'name') || attr(tag, 'property')).toLowerCase();
    if (name !== key) continue;
    const content = attr(tag, 'content');
    if (content.length >= 3) return content.slice(0, MAX_TITLE);
  }
  return '';
}

function parseHeadings(html: string): SiteHeading[] {
  const headings: SiteHeading[] = [];
  const pattern = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const text = stripTags(match[2]);
    if (text.length < 2) continue;
    const level = Number(match[1]);
    if (headings.some((row) => row.text === text && row.level === level)) continue;
    headings.push({ level, text: text.slice(0, 140) });
    if (headings.length >= MAX_HEADINGS) break;
  }
  return headings;
}

const ORGANIZATION_TYPES = [
  'Organization',
  'LocalBusiness',
  'ProfessionalService',
  'Corporation',
  'Store',
] as const;

function shortString(value: unknown, max = 300): string | null {
  if (typeof value !== 'string') return null;
  const text = collapse(value).slice(0, max);
  return text || null;
}

/** PostalAddress → одна строка. Поля не выдумываем: только то, что пришло. */
function addressText(value: unknown): string | null {
  if (typeof value === 'string') return shortString(value);
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  const parts = [
    'streetAddress',
    'addressLocality',
    'addressRegion',
    'postalCode',
    'addressCountry',
  ]
    .map((key) => shortString(record[key], 120))
    .filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join(', ').slice(0, 300) : null;
}

function stringList(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  return values
    .map((item) => shortString(item, 300))
    .filter((item): item is string => item !== null && /^https?:\/\//i.test(item));
}

function faqPair(question: unknown, answer: unknown): SiteFaqPair | null {
  const q = shortString(question, 200);
  const a = shortString(answer, 600);
  if (!q || !a || !q.includes('?') || a.length < 20) return null;
  return { question: q, answer: a };
}

function dedupeFaq(pairs: readonly SiteFaqPair[]): SiteFaqPair[] {
  const seen = new Set<string>();
  const out: SiteFaqPair[] = [];
  for (const pair of pairs) {
    const key = pair.question.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pair);
    if (out.length >= 8) break;
  }
  return out;
}

function parseJsonLd(html: string): SiteJsonLd {
  const scripts =
    html.match(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  const types = new Set<string>();
  const sameAsUrls = new Set<string>();
  const faqPairs: SiteFaqPair[] = [];
  let hasFaqPage = false;
  let hasSameAs = false;
  let invalidBlocks = 0;
  let organization: SiteOrganization | null = null;

  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    const type = record['@type'];
    const recordTypes: string[] = [];
    for (const item of Array.isArray(type) ? type : [type]) {
      if (typeof item !== 'string' || !item.trim()) continue;
      const normalized = item.trim();
      recordTypes.push(normalized);
      if (types.size < MAX_JSONLD_TYPES) types.add(normalized);
      if (normalized === 'FAQPage') hasFaqPage = true;
    }

    if (record.sameAs !== undefined) {
      /*
       * Флаг честный: `sameAs: []` или строка без схемы не подтверждают
       * личность продавца. Раньше `hasSameAs` ставился на любой ключ, и
       * проверка `jsonld_sameas` проходила впустую.
       */
      for (const value of stringList(record.sameAs)) {
        const url = value.trim();
        if (!/^https?:\/\//i.test(url)) continue;
        sameAsUrls.add(url);
        hasSameAs = true;
      }
    }

    // FAQPage.mainEntity и отдельные Question приходят одним walker-ом.
    if (recordTypes.includes('Question')) {
      const accepted = record.acceptedAnswer;
      const answer =
        accepted && typeof accepted === 'object'
          ? (accepted as Record<string, unknown>).text
          : accepted;
      const pair = faqPair(record.name, answer);
      if (pair) faqPairs.push(pair);
    }

    if (
      !organization &&
      recordTypes.some((typeName) => (ORGANIZATION_TYPES as readonly string[]).includes(typeName))
    ) {
      const sameAs = stringList(record.sameAs);
      organization = {
        name: shortString(record.name, 200),
        url: shortString(record.url, 300),
        telephone: shortString(record.telephone, 80),
        email: shortString(record.email, 200),
        address: addressText(record.address),
        sameAs,
      };
    }

    for (const nested of Object.values(record)) {
      if (nested && typeof nested === 'object') walk(nested, depth + 1);
    }
  };

  for (const script of scripts) {
    const body = script.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      walk(JSON.parse(body), 0);
    } catch {
      invalidBlocks += 1;
    }
  }

  return {
    blocks: scripts.length,
    types: Array.from(types),
    hasFaqPage,
    hasSameAs,
    invalidBlocks,
    sameAsUrls: Array.from(sameAsUrls),
    organization,
    faqPairs: dedupeFaq(faqPairs),
  };
}

/**
 * Видимые пары «вопрос → ответ»: H2/H3 с `?` и следующий за ним текст до
 * следующего заголовка. Это честный источник для FAQPage, если разметки нет.
 * Ответ обрезаем: в JSON-LD не нужен весь блок навигации.
 */
function parseVisibleFaq(html: string): SiteFaqPair[] {
  const pattern = /<h([23])\b[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[1-3]\b|$)/gi;
  const pairs: SiteFaqPair[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    const question = stripTags(match[2] ?? '');
    if (!question.includes('?')) continue;

    const answer = stripTags(match[3] ?? '').slice(0, 600);
    const pair = faqPair(question, answer);
    if (pair) pairs.push(pair);
    if (pairs.length >= 8) break;
  }

  return dedupeFaq(pairs);
}

/* -------------------------------------------------------------------------- */
/* robots.txt                                                                 */
/* -------------------------------------------------------------------------- */

interface RobotsRule {
  allow: boolean;
  path: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

/**
 * Разбирает robots.txt в группы. `Sitemap:` — глобальная директива, её храним
 * отдельно; `User-agent` после правил начинает новую группу.
 */
function parseRobotsGroups(text: string): { groups: RobotsGroup[]; sitemapLine: boolean } {
  const groups: RobotsGroup[] = [];
  let agents: string[] = [];
  let rules: RobotsRule[] = [];
  let sitemapLine = false;

  const flush = () => {
    if (agents.length > 0) groups.push({ agents, rules });
    agents = [];
    rules = [];
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === 'user-agent') {
      if (rules.length > 0) flush();
      if (value) agents.push(value.toLowerCase());
      continue;
    }
    if (key === 'sitemap') {
      sitemapLine = true;
      continue;
    }
    if (key === 'allow' || key === 'disallow') {
      if (agents.length === 0) continue;
      rules.push({ allow: key === 'allow', path: value });
    }
  }
  flush();
  return { groups, sitemapLine };
}

/** Совпадает ли правило с корнем `/`. Нас интересует только главная. */
function ruleMatchesRoot(path: string): boolean {
  if (!path) return false;
  if (path === '/') return true;
  if (path === '*' || path === '/*') return true;
  if (path.endsWith('*')) {
    const prefix = path.slice(0, -1);
    return prefix === '' || prefix === '/';
  }
  return false;
}

/**
 * Закрыт ли корень для конкретного бота.
 *
 * Берём группы, где есть точное имя бота; если таких нет — группы `*`.
 * Длиннейшее совпавшее правило выигрывает, при равенстве приоритет у `Allow`.
 */
function isBotBlocked(groups: RobotsGroup[], bot: string): boolean {
  const name = bot.toLowerCase();
  const specific = groups.filter((group) => group.agents.includes(name));
  const effective = specific.length > 0 ? specific : groups.filter((group) => group.agents.includes('*'));
  if (effective.length === 0) return false;

  const matches = effective.flatMap((group) => group.rules).filter((rule) => ruleMatchesRoot(rule.path));
  if (matches.length === 0) return false;

  const best = matches.reduce((winner, rule) => {
    if (rule.path.length > winner.path.length) return rule;
    if (rule.path.length === winner.path.length && rule.allow) return rule;
    return winner;
  });
  return !best.allow;
}

function parseRobots(text: string, ok: boolean, status: number, error: string | null): SiteRobots {
  if (!ok) {
    return {
      ok: false,
      status,
      text: '',
      sitemapLine: false,
      blockedBots: [],
      allowedBots: [...AI_BOTS],
      error,
    };
  }

  const { groups, sitemapLine } = parseRobotsGroups(text);
  const blockedBots: string[] = [];
  const allowedBots: string[] = [];
  for (const bot of AI_BOTS) {
    if (isBotBlocked(groups, bot)) blockedBots.push(bot);
    else allowedBots.push(bot);
  }

  return {
    ok: true,
    status,
    text,
    sitemapLine,
    blockedBots,
    allowedBots,
    error,
  };
}

/* -------------------------------------------------------------------------- */
/* Основной разбор                                                            */
/* -------------------------------------------------------------------------- */

function looksJsRendered(html: string, visibleText: string): boolean {
  if (visibleText.length >= 500) return false;
  return /id\s*=\s*["'](root|app|__next)["']/i.test(html) || (html.match(/<script\b/gi) ?? []).length >= 3;
}

function textValue(html: string): string {
  return stripTags(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' '),
  );
}

/**
 * Собирает факты из снимка. Если главная не прочитана — факты пустые, но
 * `ok: false`: скоринг не должен превратить это в честный ноль.
 */
export function parseSiteFacts(snapshot: SiteSnapshot): SiteFacts {
  const html = snapshot.home.ok ? snapshot.home.text : '';
  const visible = html ? textValue(html) : '';
  const headings = html ? parseHeadings(html) : [];
  const h1s = headings.filter((heading) => heading.level === 1);
  const h1Count = h1s.length;

  const jsonLd = html ? parseJsonLd(html) : { blocks: 0, types: [], hasFaqPage: false, hasSameAs: false, invalidBlocks: 0 };

  const imgTags = (html.match(/<img\b[^>]*>/gi) ?? []).filter(isContentImage);
  const imagesWithAlt = imgTags.filter((tag) => attr(tag, 'alt').length > 0).length;

  const paragraphs = (html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/gi) ?? [])
    .map((paragraph) => stripTags(paragraph.replace(/^<p\b[^>]*>/i, '').replace(/<\/p>$/i, '')))
    .filter(Boolean);
  // Первый `<p>` на странице часто оказывается служебным («Перейти к
  // содержанию», cookie-плашка). Для «ответа в первых 60 словах» берём первый
  // содержательный абзац: 15+ слов, иначе — первый непустой.
  const contentParagraph =
    paragraphs.find((paragraph) => (paragraph.match(/\S+/g) ?? []).length >= 15) ??
    paragraphs[0] ??
    '';
  const firstParagraph = contentParagraph || visible.slice(0, 600);
  const wordCount = visible ? (visible.match(/\S+/g) ?? []).length : 0;

  const links = html.match(/<a\b[^>]*>/gi) ?? [];
  const hrefs = links.map((tag) => attr(tag, 'href')).filter(Boolean);
  const contactHrefs = hrefs.filter((href) => /^(tel|mailto):/i.test(href));
  const socialUrls = hrefs.filter((href) =>
    /instagram\.com|facebook\.com|linkedin\.com|t\.me|tiktok\.com|youtube\.com|twitter\.com|x\.com/i.test(href),
  );
  const contactLinks = contactHrefs.length;
  const socialLinks = socialUrls.length;
  const faqPairs = dedupeFaq([
    ...(jsonLd.faqPairs ?? []),
    ...parseVisibleFaq(html),
  ]);
  const contactPageLink = hrefs.some((href) => /contact|kontakt|contacto|связаться/i.test(href));
  const reviewsSignal =
    jsonLd.types.some((type) => type === 'Review' || type === 'AggregateRating') ||
    /(?:\b(?:review|reviews|rating|testimonial)\b|отзыв|рейтинг)/i.test(visible);

  const noindex =
    /<meta\b[^>]*name\s*=\s*["'](?:robots|googlebot)["'][^>]*content\s*=\s*["'][^"']*noindex/i.test(html) ||
    /<meta\b[^>]*content\s*=\s*["'][^"']*noindex[^"']*["'][^>]*name\s*=\s*["'](?:robots|googlebot)["']/i.test(html);

  const hreflangCount = (html.match(/<link\b[^>]*\bhreflang\s*=/gi) ?? []).length;

  const canonicalTag =
    html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i)?.[0] ??
    html.match(/<link\b[^>]*href\s*=\s*["'][^"']+["'][^>]*rel\s*=\s*["']canonical["'][^>]*>/i)?.[0] ??
    '';
  const canonical = canonicalTag ? attr(canonicalTag, 'href').slice(0, 300) : '';

  const origin = snapshot.origin || snapshot.home.finalUrl || '';
  const sitemapUrls = snapshot.sitemap.ok ? (snapshot.sitemap.text.match(/<loc>/gi) ?? []).length : 0;

  return {
    requestedUrl: snapshot.requestedUrl,
    origin,
    fetchedAt: snapshot.fetchedAt,
    status: snapshot.home.status,
    ok: snapshot.home.ok,
    error: snapshot.home.ok ? null : (snapshot.home.error ?? 'главная не прочитана'),

    title: html ? firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i) : '',
    description: html ? metaContent(html, 'description') || metaContent(html, 'og:description') : '',
    siteName: html ? metaContent(html, 'og:site_name').slice(0, 200) : '',
    h1: h1s[0]?.text ?? '',
    h1Count,
    headings,
    lang: html ? attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang').slice(0, 20) : '',
    canonical,
    ogImage: html ? metaContent(html, 'og:image') : '',
    noindex,

    firstParagraph: firstParagraph.slice(0, 600),
    wordCount,
    imagesTotal: imgTags.length,
    imagesWithAlt,
    hreflangCount,
    textLength: visible.length,

    jsonLd,
    robots: parseRobots(
      snapshot.robots.ok ? snapshot.robots.text : '',
      snapshot.robots.ok,
      snapshot.robots.status,
      snapshot.robots.error,
    ),
    llmsTxt: snapshot.llms,
    sitemap: { ...snapshot.sitemap, urls: sitemapUrls },

    contactLinks,
    socialLinks,
    contactHrefs,
    socialUrls,
    faqPairs,
    contactPageLink,
    reviewsSignal,

    jsRendered: html ? looksJsRendered(html, visible) : false,
    truncated: snapshot.home.truncated || snapshot.robots.truncated || snapshot.llms.truncated || snapshot.sitemap.truncated,
  };
}
