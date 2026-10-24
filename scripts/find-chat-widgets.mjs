#!/usr/bin/env node
/**
 * Массовый поиск чат-виджетов на сайтах.
 *
 * Читает URL из data/urls-to-check.json, скачивает HTML каждой страницы
 * и ищет сигнатуры популярных чат-виджетов. Результаты сохраняются
 * в data/found-chats.json в виде [{ url, widget }].
 *
 * Запуск: node scripts/find-chat-widgets.mjs
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
const INPUT_PATH = path.join(PROJECT_ROOT, 'data', 'urls-to-check.json');
const OUTPUT_PATH = path.join(PROJECT_ROOT, 'data', 'found-chats.json');

const REQUEST_TIMEOUT_MS = 10_000;
const REQUEST_DELAY_MS = 1_000;

// Заголовки реального браузера, чтобы сайты не отдавали 403 антибот-заглушку.
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BROWSER_HEADERS = {
  'User-Agent': BROWSER_UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7,ka;q=0.6',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
};

/**
 * Сигнатуры виджетов. Порядок важен только для порядка записей в отчёте.
 * Для Bitrix24 `\bb24\b` отсекает случайные вхождения внутри base64/хешей,
 * при этом ловит b24.js, b24-widget, классы и домены вида b24.ru.
 */
const WIDGET_SIGNATURES = [
  { widget: 'jivosite', label: 'JivoSite', pattern: /jivosite|jivo_/i },
  { widget: 'intercom', label: 'Intercom', pattern: /intercom/i },
  { widget: 'crisp', label: 'Crisp', pattern: /crisp\.chat/i },
  { widget: 'chatra', label: 'Chatra', pattern: /chatra/i },
  { widget: 'bitrix24', label: 'Bitrix24', pattern: /bitrix24|\bb24\b/i },
  { widget: 'tawk.to', label: 'Tawk.to', pattern: /tawk\.to/i },
  { widget: 'livechat', label: 'LiveChat', pattern: /livechatinc/i },
  { widget: 'zendesk', label: 'Zendesk', pattern: /zendesk/i },
];

const DEFAULT_URLS = ['https://example.com', 'https://another-site.ge'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Создаёт data/urls-to-check.json с примером, если файла ещё нет. */
async function ensureInputFile() {
  await mkdir(path.dirname(INPUT_PATH), { recursive: true });

  try {
    await readFile(INPUT_PATH, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;

    await writeFile(INPUT_PATH, `${JSON.stringify(DEFAULT_URLS, null, 2)}\n`, 'utf8');
    console.log(`[init] Создан ${path.relative(PROJECT_ROOT, INPUT_PATH)} с примером URL.`);
  }
}

/** Читает и валидирует список URL, попутно нормализуя адреса. */
async function readUrls() {
  const raw = await readFile(INPUT_PATH, 'utf8');
  let parsed;

  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`Не удалось разобрать ${path.relative(PROJECT_ROOT, INPUT_PATH)}: ${error.message}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`${path.relative(PROJECT_ROOT, INPUT_PATH)} должен содержать JSON-массив строк.`);
  }

  const urls = [];
  for (const value of parsed) {
    const url = normalizeUrl(value);
    if (url) {
      if (!urls.includes(url)) urls.push(url);
    } else {
      console.warn(`[warn] Пропущен некорректный URL: ${JSON.stringify(value)}`);
    }
  }

  return urls;
}

function normalizeUrl(value) {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Скачивает страницу и возвращает HTML (или null, если это не HTML). */
async function fetchHtml(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: BROWSER_HEADERS,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isHtml =
    contentType === '' ||
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml+xml');

  if (!isHtml) {
    return { html: null, reason: `не HTML (${contentType.split(';')[0]})` };
  }

  return { html: await response.text(), reason: null };
}

function detectWidgets(html) {
  return WIDGET_SIGNATURES.filter((signature) => signature.pattern.test(html));
}

function errorMessage(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return `таймаут ${REQUEST_TIMEOUT_MS / 1000} c`;
  }

  const cause = error?.cause?.code || error?.cause?.message;
  return cause ? `${error.message} (${cause})` : error.message;
}

async function main() {
  await ensureInputFile();

  const urls = await readUrls();
  if (urls.length === 0) {
    console.warn('[warn] Список URL пуст — результатов не будет.');
  }

  const results = [];
  let foundSites = 0;
  let skipped = 0;

  console.log(`[start] Проверяю ${urls.length} URL из ${path.relative(PROJECT_ROOT, INPUT_PATH)}`);

  for (const [index, url] of urls.entries()) {
    console.log(`[${index + 1}/${urls.length}] ${url}`);

    try {
      const { html, reason } = await fetchHtml(url);

      if (html === null) {
        skipped += 1;
        console.log(`  [skip] ${reason}`);
      } else {
        const widgets = detectWidgets(html);

        if (widgets.length === 0) {
          skipped += 1;
          console.log('  [skip] чат-виджеты не найдены');
        } else {
          foundSites += 1;
          for (const { widget, label } of widgets) {
            results.push({ url, widget });
            console.log(`  [found] ${label} → ${widget}`);
          }
        }
      }
    } catch (error) {
      skipped += 1;
      console.log(`  [skip] сайт недоступен: ${errorMessage(error)}`);
    }

    if (index < urls.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  const output = `${JSON.stringify(results, null, 2)}\n`;
  await writeFile(OUTPUT_PATH, output, 'utf8');

  console.log(
    `[done] Сайтов с виджетами: ${foundSites}, пропущено: ${skipped}, записей: ${results.length}. ` +
      `Результат: ${path.relative(PROJECT_ROOT, OUTPUT_PATH)}`,
  );
}

main().catch((error) => {
  console.error(`[error] ${error.message}`);
  process.exitCode = 1;
});
