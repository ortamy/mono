/**
 * Разбор входного файла со списком URL.
 *
 * Формат намеренно прощающий: BOM (Windows), CRLF, пустые строки, `#`-комментарии
 * и повторы. Всё, что можно понять без сети, понимается здесь; всё, что требует
 * DNS/HTTPS, остаётся сканеру — строка с битым URL станет строкой `Error`, а не
 * уронит прогон.
 *
 * Два предупреждения важны для продукта:
 *   • `http://` — библиотека аудита ходит только по https (кроме localhost),
 *     поэтому строка гарантированно получит статус `error`;
 *   • путь/query/hash — `fetchSiteSnapshot` всегда читает корень сайта, поэтому
 *     `site.com/pricing` и `site.com/blog` — один и тот же скан. Дедуп ниже
 *     считает их одним сайтом и говорит об этом, а не молча выкидывает.
 */

import type {
  DatasetInputEntry,
  DatasetInputSkip,
  DatasetInputWarning,
  ParsedUrlFile,
} from './types';

function isLocalhost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function parseUrl(raw: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}

/**
 * Ключ дедупликации: схема + хост. Путь не входит, потому что аудит его
 * игнорирует; `www` намеренно остаётся частью хоста — это другой origin.
 */
function dedupeKey(raw: string): string {
  const url = parseUrl(raw);
  if (!url) return raw.toLowerCase();
  return `${url.protocol}//${url.host.toLowerCase()}`;
}

function warningFor(url: URL | null, raw: string): string | null {
  if (!url) return 'Не похоже на URL: аудит вернёт статус error.';
  if (url.protocol === 'http:' && !isLocalhost(url.hostname)) {
    return 'Аудит ходит только по https://: строка получит статус error.';
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    return 'Аудит всегда читает корень сайта: путь, query и hash игнорируются.';
  }
  return null;
}

export function parseUrlFile(content: string): ParsedUrlFile {
  const entries: DatasetInputEntry[] = [];
  const skipped: DatasetInputSkip[] = [];
  const warnings: DatasetInputWarning[] = [];
  const seen = new Set<string>();

  // BOM снимаем до split, иначе первая строка не распознается как URL.
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const line = index + 1;
    const raw = (lines[index] ?? '').trim();

    if (!raw) continue;
    if (raw.startsWith('#')) {
      skipped.push({ line, raw, reason: 'comment' });
      continue;
    }

    const key = dedupeKey(raw);
    if (seen.has(key)) {
      skipped.push({ line, raw, reason: 'duplicate' });
      continue;
    }
    seen.add(key);

    entries.push({ line, raw });

    const warning = warningFor(parseUrl(raw), raw);
    if (warning) warnings.push({ line, raw, message: warning });
  }

  return { entries, skipped, warnings };
}
