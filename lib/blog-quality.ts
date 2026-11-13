import type { BlogDraft, BlogLang } from './blog-types';
import type { BlogPlanEntry } from './blog-plan';

/**
 * Quality gate для сгенерированной статьи.
 *
 * Модуль намеренно не делает запросов и не знает про Next: его вызывает
 * скрипт генерации до записи в Supabase. Если статья не проходит — она не
 * попадает даже в черновики, а в отчёте видно, какой именно пункт провален.
 */

export interface QualityMetrics {
  words: number;
  h2: number;
  keywordInTitle: boolean;
  keywordInFirstParagraph: boolean;
  keywordInH2: boolean;
  sourceLinks: number;
  internalLinks: number;
  demoLink: boolean;
  unknownExternal: string[];
}

export interface QualityReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  metrics: QualityMetrics;
}

/** Путь статьи по языку: /blog/slug/ или /en/blog/slug/. */
export function planLinkUrl(slug: string, lang: BlogLang): string {
  return lang === 'en' ? `/en/blog/${slug}/` : `/blog/${slug}/`;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    // Латиница, цифры, кириллица и грузинский. Без \p{…}: tsconfig целится в es5.
    .replace(/[^a-z0-9\u0400-\u04ff\u10a0-\u10ff]+/g, ' ')
    .trim();
}

function tokens(value: string): string[] {
  const normalized = normalize(value);
  return normalized ? normalized.split(' ') : [];
}

/**
 * Грубый стеммер для сравнения словоформ: «отель»/«отеля», «бронь»/«брони»,
 * «клиника»/«клиники». Английские формы покрываются проверкой префикса.
 * Слова короче 4 символов сравниваем только точно — иначе «ai» совпадёт с «aim».
 */
function stem(token: string): string {
  if (token.length <= 4) return token;
  return token.slice(0, Math.min(5, token.length - 1));
}

function tokenMatches(keywordToken: string, textToken: string): boolean {
  if (keywordToken === textToken) return true;
  if (Math.min(keywordToken.length, textToken.length) < 4) return false;
  return (
    stem(keywordToken) === stem(textToken) ||
    keywordToken.startsWith(textToken) ||
    textToken.startsWith(keywordToken)
  );
}

/** Все значимые слова запроса присутствуют в тексте. */
export function containsKeyword(text: string, keyword: string): boolean {
  const textTokens = tokens(text);
  const keywordTokens = tokens(keyword);
  if (keywordTokens.length === 0) return false;
  return keywordTokens.every((keywordToken) => textTokens.some((textToken) => tokenMatches(keywordToken, textToken)));
}

function extractUrls(content: string): string[] {
  const matches = content.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [];
  return matches.map((url) => url.replace(/[.,;:!?]+$/, ''));
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function firstParagraph(content: string): string {
  const blocks = content.split(/\n{2,}/);
  return blocks.find((block) => block.trim() && !block.trim().startsWith('#')) ?? '';
}

/** Заголовки H2 в тексте. */
export function h2Headings(content: string): string[] {
  const result: string[] = [];
  const pattern = /^##\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) result.push(match[1].trim());
  return result;
}

export function countWords(content: string): number {
  return content.trim() ? content.trim().split(/\s+/).length : 0;
}

export interface DraftLike {
  title: string;
  content: string;
  seo_title: string;
  seo_description: string;
}

export function checkDraftAgainstPlan(
  draft: DraftLike,
  entry: BlogPlanEntry,
  internalLinkUrls: string[],
): QualityReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const words = countWords(draft.content);
  const h2 = h2Headings(draft.content);
  const urls = extractUrls(draft.content);

  const sourceUrls = entry.facts
    .map((fact) => fact.url)
    .filter((url) => url.startsWith('https://'));
  const sourceLinks = sourceUrls.filter((url) =>
    urls.some((found) => stripTrailingSlash(found) === stripTrailingSlash(url)),
  ).length;

  const internalLinks = internalLinkUrls.filter((url) => {
    const bare = stripTrailingSlash(url);
    return draft.content.includes(url) || draft.content.includes(bare);
  }).length;

  const demoUrl = entry.demoUrl;
  const demoLink = Boolean(
    demoUrl &&
      (draft.content.includes(demoUrl) ||
        urls.some((url) => stripTrailingSlash(url).endsWith(stripTrailingSlash(demoUrl)))),
  );

  const allowedHosts = ['getmono.site', 'www.getmono.site'];
  const knownSourceUrls = new Set(sourceUrls.map(stripTrailingSlash));
  const unknownExternal = urls.filter((url) => {
    const bare = stripTrailingSlash(url);
    if (knownSourceUrls.has(bare)) return false;
    if (demoUrl && bare.endsWith(stripTrailingSlash(demoUrl))) return false;
    try {
      const host = new URL(url).hostname;
      return !allowedHosts.includes(host);
    } catch {
      return true;
    }
  });

  const keywordInTitle = containsKeyword(draft.title, entry.keyword);
  const keywordInFirstParagraph = containsKeyword(firstParagraph(draft.content), entry.keyword);
  const keywordInH2 = h2.some((heading) => containsKeyword(heading, entry.keyword));

  const firstLine = draft.content.trimStart().split('\n')[0]?.trim() ?? '';
  if (firstLine.startsWith('# ')) errors.push('текст начинается с H1 — страница выводит заголовок сама');

  if (!keywordInTitle) errors.push(`главный запрос «${entry.keyword}» не вошёл в заголовок`);
  if (!keywordInFirstParagraph) errors.push(`главный запрос не вошёл в первый абзац`);
  if (!keywordInH2) errors.push(`главный запрос не вошёл ни в один H2`);

  const minWords = Math.round(entry.wordTarget[0] * 0.85);
  const maxWords = Math.round(entry.wordTarget[1] * 1.15);
  if (words < minWords) errors.push(`слишком коротко: ${words} слов (минимум ${minWords})`);
  if (words > maxWords) warnings.push(`длинновато: ${words} слов (цель до ${maxWords})`);

  if (h2.length < 4) errors.push(`мало H2: ${h2.length} (нужно 4–8)`);
  if (h2.length > 9) warnings.push(`много H2: ${h2.length}`);

  if (sourceLinks < 2) errors.push(`источников со ссылками: ${sourceLinks} (нужно минимум 2)`);
  if (internalLinks < 2) errors.push(`внутренних ссылок: ${internalLinks} (нужно минимум 2)`);
  if (entry.demoUrl && !demoLink) errors.push('нет ссылки на демо/кейс');
  if (unknownExternal.length > 0) {
    errors.push(`посторонние внешние ссылки: ${unknownExternal.slice(0, 3).join(', ')}`);
  }

  if (draft.seo_title.length > 60) warnings.push(`seo_title ${draft.seo_title.length} > 60`);
  if (draft.seo_description.length < 140 || draft.seo_description.length > 160) {
    warnings.push(`seo_description ${draft.seo_description.length} символов (цель 140–160)`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    metrics: {
      words,
      h2: h2.length,
      keywordInTitle,
      keywordInFirstParagraph,
      keywordInH2,
      sourceLinks,
      internalLinks,
      demoLink,
      unknownExternal,
    },
  };
}

/**
 * Гарантирует минимум две внутренние ссылки: если модель их не вставила,
 * добавляет короткий раздел «Что почитать дальше». Это не заменяет контекстные
 * ссылки, но не даёт статье остаться сиротой в перелинковке.
 */
export function ensureInternalLinks(
  content: string,
  links: { anchor: string; url: string }[],
  lang: BlogLang,
): string {
  const present = links.filter(
    (link) => content.includes(link.url) || content.includes(stripTrailingSlash(link.url)),
  );
  if (present.length >= 2) return content;

  const missing = links.filter(
    (link) => !present.some((item) => item.url === link.url),
  );
  const needed = missing.slice(0, Math.max(0, 2 - present.length));
  if (needed.length === 0) return content;

  const title = lang === 'en' ? '## Further reading' : '## Что почитать дальше';
  const items = needed.map((link) => `- [${link.anchor}](${link.url})`).join('\n');
  return `${content.trimEnd()}\n\n${title}\n\n${items}\n`;
}

/** Гарантирует ссылку на демо в русской статье (в английской это делает blog-ai). */
export function ensureDemoLink(content: string, demoUrl: string | undefined, lang: BlogLang): string {
  if (!demoUrl) return content;
  if (content.includes(demoUrl) || content.includes(stripTrailingSlash(demoUrl))) return content;

  const title = lang === 'en' ? '## See it in action' : '## Смотреть в деле';
  const label = lang === 'en' ? 'Try the live demo' : 'Открыть демо';
  return `${content.trimEnd()}\n\n${title}\n\n[${label}](${demoUrl})\n`;
}
