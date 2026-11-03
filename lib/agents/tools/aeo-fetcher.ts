/**
 * «Зрение» AEO-аудитора: что сайт клиента реально отдаёт answer engine.
 *
 * Роль не вызывает ChatGPT/Perplexity/Gemini — у неё нет их API, и обещать
 * цитирование было бы ложью. Проверяется машиночитаемый слой, который можно
 * увидеть обычным GET:
 *   • JSON-LD (Organization/LocalBusiness/FAQPage, `sameAs`);
 *   • `llms.txt` — карта сайта для языковых моделей;
 *   • `robots.txt` — пускает ли он AI-краулеров и где sitemap;
 *   • `sitemap.xml` — есть ли он и сколько URL;
 *   • FAQ-вопросы в заголовках и контакты/соцссылки.
 *
 * Сеть изолирована здесь: executive получает готовый текстовый блок и не знает
 * про fetch. Каждый запрос — отдельный таймаут и проверка URL, потому что
 * `websiteUrl` приходит из домена клиента.
 */

import { isPrivateHostname } from '@/lib/integrations/url-policy';

const FETCH_TIMEOUT_MS = 8_000;
const MAX_BODY_CHARS = 400_000;
const MAX_REDIRECTS = 4;
const MAX_JSONLD_TYPES = 12;
const MAX_FAQ_QUESTIONS = 8;

interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

function safeUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('разрешены только http/https');
  }
  if (url.username || url.password) throw new Error('URL с логином и паролем запрещён');
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error(`порт ${url.port} запрещён`);
  if (isPrivateHostname(url.hostname)) throw new Error('приватный или локальный хост запрещён');
  return url;
}

async function fetchText(startUrl: string): Promise<FetchResult> {
  let current = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    try {
      const url = safeUrl(current);
      const response = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: {
          'user-agent': 'mono-aeo-auditor/1.0 (+https://getmono.site)',
          accept: 'text/html,application/xhtml+xml,text/plain,application/xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, status: response.status, text: '', error: 'редирект без Location' };
        }
        const next = new URL(location, url).toString();
        if (next === current) return { ok: false, status: response.status, text: '', error: 'редирект на себя' };
        current = next;
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: response.status, text: '', error: `HTTP ${response.status}` };
      }

      const body = await response.text();
      return { ok: true, status: response.status, text: body.slice(0, MAX_BODY_CHARS) };
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 160) : 'неизвестная ошибка';
      return { ok: false, status: 0, text: '', error: message };
    }
  }

  return { ok: false, status: 0, text: '', error: 'слишком много редиректов' };
}

function stripTags(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(html: string, pattern: RegExp, max: number): string {
  const match = html.match(pattern);
  return match ? stripTags(match[1]).slice(0, max) : '';
}

function metaContent(html: string, name: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const key =
      tag.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ??
      tag.match(/\bproperty\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (key !== name) continue;
    const content = tag.match(/\bcontent\s*=\s*["']([\s\S]*?)["']/i)?.[1] ?? '';
    const text = stripTags(content);
    if (text.length >= 3) return text.slice(0, 300);
  }
  return '';
}

interface JsonLdInfo {
  types: string[];
  hasFaqPage: boolean;
  hasSameAs: boolean;
}

function extractJsonLd(html: string): JsonLdInfo {
  const scripts = html.match(
    /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  ) ?? [];
  const types = new Set<string>();
  let hasFaqPage = false;
  let hasSameAs = false;

  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    const type = record['@type'];
    for (const item of Array.isArray(type) ? type : [type]) {
      if (typeof item === 'string' && item.trim()) {
        types.add(item.trim());
        if (item.trim() === 'FAQPage') hasFaqPage = true;
      }
    }
    if (record.sameAs !== undefined) hasSameAs = true;
    for (const nested of Object.values(record)) {
      if (nested && typeof nested === 'object') walk(nested, depth + 1);
    }
  };

  for (const script of scripts) {
    const body = script.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      walk(JSON.parse(body), 0);
    } catch {
      // Битый JSON-LD — сама по себе находка, но строку «битый» вернёт только
      // общий счётчик типов: модель увидит, что разметки нет.
    }
  }

  return { types: Array.from(types).slice(0, MAX_JSONLD_TYPES), hasFaqPage, hasSameAs };
}

function faqQuestions(html: string): string[] {
  const questions: string[] = [];
  const pattern = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const text = stripTags(match[1]);
    if (!text.includes('?') || text.length < 8) continue;
    if (!questions.includes(text)) questions.push(text.slice(0, 140));
    if (questions.length >= MAX_FAQ_QUESTIONS) break;
  }
  return questions;
}

function socialLinks(html: string): string[] {
  const found = new Set<string>();
  const pattern = /href\s*=\s*["'](https?:\/\/[^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const href = match[1];
    if (/instagram\.com|facebook\.com|linkedin\.com|t\.me|youtube\.com|tiktok\.com/i.test(href)) {
      try {
        found.add(new URL(href).hostname.replace(/^www\./, ''));
      } catch {
        // битая ссылка — не повод падать
      }
    }
    if (found.size >= 8) break;
  }
  return Array.from(found);
}

function formatLine(label: string, value: string): string {
  return `${label}: ${value || '—'}`;
}

/**
 * Снимок сайта. Никогда не бросает: если главная не открылась, остальные файлы
 * всё равно проверяются, а роль получает честное «главная недоступна».
 */
export async function fetchAeoAudit(websiteUrl: string): Promise<string> {
  let origin = '';
  try {
    origin = new URL(websiteUrl).origin;
  } catch {
    return `Сайт не прочитан: адрес «${websiteUrl}» не похож на URL.`;
  }

  const homepage = await fetchText(`${origin}/`);
  const robots = await fetchText(`${origin}/robots.txt`);
  const llms = await fetchText(`${origin}/llms.txt`);
  const sitemap = await fetchText(`${origin}/sitemap.xml`);

  if (!homepage.ok && !robots.ok && !llms.ok && !sitemap.ok) {
    return [
      `Сайт ${origin} не прочитан: ${homepage.error ?? 'нет ответа'}.`,
      'Ни главная, ни robots.txt, ни llms.txt, ни sitemap.xml не ответили.',
      'Не выдумывай разметку: аудит нужно повторить, когда сайт откроется.',
    ].join('\n');
  }

  const html = homepage.text;
  const jsonLd = homepage.ok ? extractJsonLd(html) : { types: [], hasFaqPage: false, hasSameAs: false };
  const questions = homepage.ok ? faqQuestions(html) : [];
  const socials = homepage.ok ? socialLinks(html) : [];

  const robotsBotHits = ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'Google-Extended', 'ClaudeBot'].filter(
    (bot) => robots.ok && new RegExp(bot, 'i').test(robots.text),
  );
  const robotsSitemap = robots.ok && /^\s*sitemap\s*:/im.test(robots.text);
  const sitemapUrls = sitemap.ok ? (sitemap.text.match(/<loc>/gi) ?? []).length : 0;

  return [
    `Сайт: ${origin}`,
    `Дата снимка: ${new Date().toISOString().slice(0, 10)}.`,
    '',
    '## Главная страница',
    formatLine('Статус', homepage.ok ? `HTTP ${homepage.status}` : `ошибка: ${homepage.error ?? 'нет ответа'}`),
    formatLine('Title', homepage.ok ? firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i, 200) : ''),
    formatLine('Description', homepage.ok ? metaContent(html, 'description') || metaContent(html, 'og:description') : ''),
    formatLine('H1', homepage.ok ? firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i, 200) : ''),
    formatLine(
      'Canonical',
      homepage.ok ? html.match(/<link[^>]+rel\s*=\s*["']canonical["'][^>]*>/i)?.[0]?.slice(0, 300) ?? '' : '',
    ),
    formatLine('JSON-LD типы', jsonLd.types.length > 0 ? jsonLd.types.join(', ') : 'не найдены'),
    formatLine('FAQPage schema', jsonLd.hasFaqPage ? 'есть' : 'нет'),
    formatLine('sameAs', jsonLd.hasSameAs ? 'есть' : 'нет'),
    formatLine('FAQ-вопросы в H2/H3', questions.length > 0 ? `${questions.length}: ${questions.join(' / ')}` : 'не найдены'),
    formatLine('Соцссылки', socials.length > 0 ? socials.join(', ') : 'не найдены'),
    '',
    '## llms.txt',
    formatLine('Статус', llms.ok ? `HTTP ${llms.status}, ${llms.text.length} символов` : llms.error ?? 'нет ответа'),
    '',
    '## robots.txt',
    formatLine('Статус', robots.ok ? `HTTP ${robots.status}` : robots.error ?? 'нет ответа'),
    formatLine('Sitemap-строка', robotsSitemap ? 'есть' : 'нет'),
    formatLine('AI-краулеры упомянуты', robotsBotHits.length > 0 ? robotsBotHits.join(', ') : 'нет'),
    '',
    '## sitemap.xml',
    formatLine('Статус', sitemap.ok ? `HTTP ${sitemap.status}, URL: ${sitemapUrls}` : sitemap.error ?? 'нет ответа'),
    '',
    'Ограничение: проверен только ответ сайта на GET. Реальные ответы ChatGPT/Perplexity/Gemini и цитируемость не проверялись.',
  ].join('\n');
}
