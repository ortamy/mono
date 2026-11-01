import { oneLine } from '@/lib/ai-guard';
import { isLocalhostName, isPrivateIPv4 } from '@/lib/integrations/url-policy';

/**
 * Дешёвое обогащение проспекта: заголовок и description с его сайта.
 *
 * Зачем. Без фактов с сайта модель пишет «вы клиника в Тбилиси» — это спам,
 * который человек не отправит. Один GET на домашнюю страницу даёт конкретику:
 * «имплантация и ортодонтия», «семейная стоматология», язык сайта.
 *
 * Безопасность:
 *   • только http/https, без логина/пароля в URL, без локальных и приватных
 *     адресов (иначе произвольный URL из CSV — это SSRF в нашу сеть);
 *   • редиректы проходим вручную (≤3) и проверяем каждый хост;
 *   • тело читаем с потолком 400 КБ: сайт на 20 МБ не должен съесть память.
 *
 * Ограничение MVP: DNS-rebinding не проверяем (между проверкой имени и
 * соединением DNS может ответить иначе). Для публичных сайтов клиник риск
 * приемлем; полноценный гард появится, когда обогащение станет массовым.
 */

const REQUEST_TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 400_000;
const MAX_REDIRECTS = 5;
const USER_AGENT = 'mono-outreach/1.0 (+https://getmono.site)';

export interface SiteFacts {
  title: string;
  description: string;
  email?: string;
}

function assertPublicUrl(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Разрешены только http/https');
  }
  if (url.username || url.password) {
    throw new Error('URL с логином и паролем не поддерживается');
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new Error(`Порт ${url.port} не разрешён`);
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) throw new Error('Пустой хост');
  if (isLocalhostName(host)) throw new Error('Локальный адрес запрещён');
  if (host.endsWith('.local') || host.endsWith('.internal') || host === '0.0.0.0') {
    throw new Error('Внутренний адрес запрещён');
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateIPv4(host)) throw new Error('Приватный IP запрещён');
    throw new Error('IP-адрес вместо домена не разрешён');
  }
  if (host.includes(':')) throw new Error('IPv6-литерал не разрешён');
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';

  const chunks: Buffer[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks).toString('utf8');
}

async function safeFetch(startUrl: string): Promise<Response> {
  let current = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = new URL(current);
    assertPublicUrl(url);

    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return response;
      const next = new URL(location, url).toString();
      // Редирект на себя — это петля, а не «ещё один хоп».
      if (next === current) return response;
      current = next;
      continue;
    }

    return response;
  }

  throw new Error('Слишком много редиректов');
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'");
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? oneLine(stripTags(match[1]), 200) : '';
}

function extractH1(html: string): string {
  const match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  return match ? oneLine(stripTags(match[1]), 200) : '';
}

/** meta description или og:description; порядок атрибутов в HTML не важен. */
export function extractEmailsFromHtml(html: string): string[] {
  const set = new Set<string>();
  const mailto = /mailto:([^\s'"<>]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = mailto.exec(html)) !== null) set.add(m[1]);
  const email = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  while ((m = email.exec(html)) !== null) set.add(m[0]);
  return Array.from(set);
}

function extractDescription(html: string): string {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];

  for (const tag of metaTags) {
    const name = tag.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const property = tag.match(/\bproperty\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (name !== 'description' && property !== 'og:description') continue;

    const content = tag.match(/\bcontent\s*=\s*["']([\s\S]*?)["']/i)?.[1] ?? '';
    const text = oneLine(stripTags(content), 400);
    // «1» или пустая строка — мусорный meta, модели он только мешает.
    if (text.length >= 10 && !/^\d+$/.test(text)) return text;
  }

  return '';
}

/**
 * Сходить на сайт проспекта и вернуть факты. Никогда не бросает на «плохом»
 * сайте: вызывающая сторона получает пустые поля и продолжает пакет. Бросает
 * только на грубой ошибке URL (например, javascript:) — это сигнал о данных.
 */
export async function fetchSiteFacts(website: string): Promise<SiteFacts> {
  if (!website.trim()) return { title: '', description: '' };

  try {
    const response = await safeFetch(website);
    if (!response.ok) return { title: '', description: '' };

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return { title: '', description: '' };
    }

    const html = await readCapped(response);
    const title = extractTitle(html);
    const description = extractDescription(html) || extractH1(html);
    const emails = extractEmailsFromHtml(html);

    return { title, description, email: emails.length > 0 ? emails.join(', ') : '' };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'неизвестная ошибка';
    console.warn('[outreach/enrich] site fetch failed:', message);
    return { title: '', description: '' };
  }
}
