import { lookup } from 'node:dns/promises';

import type { Browser, BrowserContext } from 'playwright';

import type { VisualSignals, VisualViewport } from '@/lib/agents/action-types';
import {
  isLocalhostName,
  isPrivateHostname,
  isPrivateIPv4,
} from '@/lib/integrations/url-policy';

import { mergeSignals, normalizeViewportSignals, type ViewportSignals } from './signals';

/**
 * Съёмка сайта проспекта: desktop + mobile одним браузером.
 *
 * Почему Playwright, а не Microlink. Microlink отдаёт только картинку: по ней
 * нельзя достоверно ответить «есть ли виджет чата», «видна ли кнопка записи»,
 * «есть ли кликабельный телефон». Браузер отвечает на это через DOM и возвращает
 * те же скриншоты — за один проход и без платного API.
 *
 * Безопасность (SSRF). Сайт проспекта приходит из CSV/OSM, то есть контролируется
 * извне. Поэтому:
 *   1. URL проверяется до запуска браузера (схема, порт, логин, приватные IP);
 *   2. имя резолвится через DNS, и все адреса обязаны быть публичными: проверка
 *      только строки обходится доменом, указывающим на 127.0.0.1;
 *   3. каждый подзапрос страницы проходит через `context.route` — браузер сам
 *      грузит скрипты, картинки и iframe, и без этого гарда страница могла бы
 *      достучаться до внутренней сети/metadata-эндпоинта.
 * Остаточный риск — DNS rebinding между проверкой и соединением (та же оговорка,
 * что в `lib/outreach/enrich.ts`): для публичных сайтов клиник он приемлем.
 *
 * Ограничения по времени и памяти: один браузер на запуск, контекст на вьюпорт,
 * закрытие в `finally`, только viewport-скриншоты (full-page даёт 300–500 КБ и
 * втрое больше токенов модели). Дедлайн проверяется перед каждым вьюпортом.
 */

/** Верхняя граница ожидания навигации: сайт клиники должен ответить быстро. */
const NAV_TIMEOUT_MS = 20_000;
/** Сколько ждём после навигации: шрифты, ленивые картинки, виджеты. */
const SETTLE_MS = 2_000;
/** Бюджет одного вьюпорта. Два вьюпорта — не больше минуты на проспект. */
const VIEWPORT_BUDGET_MS = 30_000;
/** JPEG вместо PNG: в 3–4 раза меньше байт при том же читаемом тексте. */
const SHOT_QUALITY = 72;
const SHOT_TYPE = 'jpeg' as const;

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

/**
 * Кнопки cookie-баннеров: они перекрывают первый экран и делают скриншот
 * бесполезным. Список — из `scripts/competitor-shots.mjs`, где он проверен на
 * живых сайтах; здесь только CSS-селекторы и текстовые шаблоны ролей.
 */
const CONSENT_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '#accept-cookie-notification',
  '[id*="cookie"] button[class*="accept"]',
  '[class*="cookie"] button[class*="accept"]',
];

const CONSENT_TEXT = /^(accept all|accept cookies|accept|i accept|allow all|got it|agree|принять|согласен)/i;

export interface CaptureShot {
  buffer: Buffer;
  width: number;
  height: number;
}

export interface CaptureResult {
  desktop: CaptureShot;
  /** `null` — мобильная версия не снялась; путать с «сломанный мобильный» нельзя. */
  mobile: CaptureShot | null;
  signals: VisualSignals;
}

export interface CaptureInput {
  website: string;
  deadlineAt?: number;
}

interface ViewportSpec {
  viewport: VisualViewport;
  width: number;
  height: number;
  deviceScaleFactor: number;
  isMobile: boolean;
}

/**
 * Desktop — 1440×900 при DPR 1. Mobile — 390×844 при DPR 2: на 1x текст в
 * скриншоте 390 px читается плохо, а зрение модели по такому снимку ошибается
 * чаще, чем по плотному.
 */
const VIEWPORTS: Record<VisualViewport, ViewportSpec> = {
  desktop: { viewport: 'desktop', width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false },
  mobile: { viewport: 'mobile', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
};

function remainingMs(deadlineAt: number | undefined, budget: number): number {
  if (typeof deadlineAt !== 'number' || deadlineAt <= 0) return budget;
  return Math.min(budget, deadlineAt - Date.now());
}

/** Сообщение об ошибке без стека: оно уходит в payload и в лог. */
function failure(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(message.replace(/\s+/g, ' ').trim().slice(0, 200) || 'не удалось снять сайт');
}

/**
 * URL проспекта → нормализованный публичный адрес.
 *
 * Повторяет правила `enrich.ts`, но строже по портам: браузеру незачем ходить на
 * `:8080` чужого домена — это либо внутренний сервис, либо тестовая панель.
 */
export function assertPublicSiteUrl(raw: string): URL {
  const value = raw.trim();
  if (!value) throw new Error('у проспекта нет сайта');
  if (value.length > 500) throw new Error('слишком длинный URL сайта');

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('сайт проспекта — некорректный URL');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('разрешены только http/https');
  }
  if (url.username || url.password) throw new Error('URL с логином и паролем не поддерживается');
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new Error(`порт ${url.port} не разрешён`);
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) throw new Error('пустой хост');
  if (isLocalhostName(host)) throw new Error('локальный адрес запрещён');
  if (isPrivateHostname(host)) throw new Error('внутренний адрес запрещён');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateIPv4(host)) throw new Error('приватный IP запрещён');
    throw new Error('IP-адрес вместо домена не разрешён');
  }
  if (host.includes(':')) throw new Error('IPv6-литерал не разрешён');

  return url;
}

/** DNS-проверка: домен не должен резолвиться в приватный диапазон. */
async function assertPublicDns(hostname: string): Promise<void> {
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('домен сайта не резолвится');
  }

  if (addresses.length === 0) throw new Error('домен сайта не резолвится');

  for (const entry of addresses) {
    const address = entry.address;
    if (isPrivateHostname(address) || isPrivateIPv4(address)) {
      throw new Error('домен сайта указывает во внутреннюю сеть');
    }
    if (address.includes(':')) {
      // IPv6-литералы уже отсечены, но DNS может вернуть IPv6-адрес для домена.
      // Публичный IPv6 разрешён, приватный/loopback — нет.
      const lower = address.toLowerCase();
      if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe8')) {
        throw new Error('домен сайта указывает во внутреннюю сеть');
      }
    }
  }
}

/**
 * Скрипт, который выполняется в странице.
 *
 * Почему СТРОКА, а не функция, которую Playwright сериализует через `toString()`.
 * Сборка идёт через esbuild (`keepNames`), и он оборачивает вложенные функции в
 * хелпер `__name(isVisible, "isVisible")`. В браузер уезжает текст функции — уже
 * без модульного хелпера, и `page.evaluate` падает на `__name is not defined`.
 * Поймано живым прогоном на albius.ge. Строка не проходит через транспиляцию,
 * поэтому сериализуется ровно в том виде, в котором написана.
 *
 * `String.raw` нужен из-за регулярок и escape-последовательностей (`\s`, `\u0400`
 * превратились бы в `s` и `u0400`). Скрипт самодостаточен: внешние переменные и
 * импорты недоступны.
 */
const SIGNALS_SCRIPT = String.raw`(() => {
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 2 || rect.height <= 2) return false;
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return Number(style.opacity) > 0.05;
  };

  const textOf = (element) =>
    ((element.innerText || element.getAttribute('aria-label') || '')
      .replace(/\s+/g, ' ')
      .trim());

  const widgetSelector = [
    '#crisp-chatbox',
    '.crisp-client',
    '#tidio-chat',
    '#tidio-chat-button',
    '[id^="tidio"]',
    '.tawk-min-container',
    '#tawkchat-container',
    '[id^="tawkchat"]',
    '#chatbase-bubble-button',
    '.intercom-lightweight-app-launcher',
    '#launcher',
    '[id*="chatwoot"]',
    '[id*="jivo"]',
    '[class*="jivo"]',
    '[id*="livechat"]',
    '[class*="livechat"]',
    '[id*="zendesk"]',
  ].join(',');

  const widgetElements = Array.from(document.querySelectorAll(widgetSelector));
  const widgetFrame = Array.from(document.querySelectorAll('iframe')).find((frame) => {
    const src = (frame.getAttribute('src') || '').toLowerCase();
    const known = /crisp|tidio|tawk|intercom|drift|chatbase|chatwoot|livechat|jivo|zendesk|whatsapp/.test(src);
    return known && isVisible(frame);
  });

  const hasChatWidget = widgetElements.some(isVisible) || Boolean(widgetFrame);

  const clickable = Array.from(document.querySelectorAll('a, button, [role="button"]')).filter(isVisible);
  const bookingPattern = /(book|booking|appointment|schedule|reserv|запис|консультац|позвон|დაჯავშნ|დაჯავშ|ჩაწერ|დაკავშირ|კონსულტაც)/i;
  const bookingByHref = /(book|appoint|reserv|schedule|zapis)/i;

  const isActionElement = (element) => {
    if (element.tagName === 'BUTTON') return true;
    if (element.getAttribute('role') === 'button') return true;
    const className = String(element.className || '');
    if (/(btn|button|cta)/i.test(className)) return true;
    const href = element.getAttribute('href') || '';
    return bookingByHref.test(href);
  };

  const bookingByText = clickable.find((element) => bookingPattern.test(textOf(element)));
  const bookingByLink = clickable.find((element) => bookingByHref.test(element.getAttribute('href') || ''));
  const bookingElement = bookingByText || bookingByLink;

  // Сначала «действия» (кнопки, CTA, ссылки на запись), потом обычные ссылки:
  // иначе список из восьми позиций целиком занимает навигация, и оператор не
  // видит ни одной кнопки. Это же список уходит в промпт как единственная
  // легальная латиница для цитат.
  const ordered = clickable.slice().sort((left, right) => {
    const leftAction = isActionElement(left) ? 0 : 1;
    const rightAction = isActionElement(right) ? 0 : 1;
    return leftAction - rightAction;
  });

  const labels = [];
  for (const element of ordered) {
    const text = textOf(element);
    if (text.length < 2 || text.length > 40) continue;
    if (!/[0-9A-Za-z\u0400-\u04FF\u10A0-\u10FF]/.test(text)) continue;
    // Служебные кнопки слайдеров и аккордеонов: «Go to slide 3», «Next», «Close».
    // Они первые в DOM-порядке и вытесняли из списка реальные действия.
    if (/^(go to|slide|next|previous|prev|close|open)\b/i.test(text)) continue;
    if (labels.indexOf(text) === -1) labels.push(text);
    if (labels.length >= 8) break;
  }

  const phoneLink = Array.from(document.querySelectorAll('a[href^="tel:"]')).find(isVisible);

  return {
    hasChatWidget,
    bookingCtaPresent: Boolean(bookingElement),
    bookingCtaAboveFold: bookingElement
      ? bookingElement.getBoundingClientRect().top < window.innerHeight
      : null,
    phoneLinkVisible: Boolean(phoneLink),
    ctaLabels: labels,
    scrollHeight: document.documentElement.scrollHeight,
  };
})()`;

/**
 * Блокировка запросов во внутреннюю сеть.
 *
 * `data:`/`blob:`/`about:` пропускаем: это ресурсы самой страницы (инлайн-картинки,
 * объекты), а не сетевые адреса. Всё остальное вне http(s) — блок.
 */
async function guardRequests(context: BrowserContext): Promise<void> {
  await context.route('**/*', async (route) => {
    const url = route.request().url();

    if (/^(data|blob|about):/i.test(url)) {
      await route.continue();
      return;
    }
    if (!/^https?:/i.test(url)) {
      await route.abort();
      return;
    }

    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '');
      if (isPrivateHostname(host)) {
        await route.abort();
        return;
      }
    } catch {
      await route.abort();
      return;
    }

    await route.continue();
  });
}

/** Убрать cookie-баннер, если он перекрывает первый экран. */
async function dismissConsent(page: import('playwright').Page): Promise<void> {
  for (const selector of CONSENT_SELECTORS) {
    const element = page.locator(selector).first();
    try {
      if (await element.isVisible({ timeout: 400 })) {
        await element.click({ timeout: 1_500 });
        return;
      }
    } catch {
      // Кнопки нет — это норма: большинство сайтов её не показывает.
    }
  }

  try {
    const byRole = page.getByRole('button', { name: CONSENT_TEXT }).first();
    if (await byRole.isVisible({ timeout: 400 })) {
      await byRole.click({ timeout: 1_500 });
    }
  } catch {
    // Текстовой кнопки тоже нет.
  }
}

interface ViewportCapture {
  shot: CaptureShot;
  signals: ViewportSignals;
}

async function captureViewport(
  browser: Browser,
  target: URL,
  spec: ViewportSpec,
  deadlineAt: number | undefined,
): Promise<ViewportCapture> {
  const budget = remainingMs(deadlineAt, VIEWPORT_BUDGET_MS);
  if (budget < 6_000) {
    throw new Error('дедлайн запуска: не осталось времени на скриншоты');
  }

  const context = await browser.newContext({
    viewport: { width: spec.width, height: spec.height },
    deviceScaleFactor: spec.deviceScaleFactor,
    isMobile: spec.isMobile,
    hasTouch: spec.isMobile,
    locale: 'ru-RU',
    userAgent: DEFAULT_USER_AGENT,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    ignoreHTTPSErrors: false,
  });

  try {
    await guardRequests(context);

    const page = await context.newPage();
    page.setDefaultTimeout(Math.min(8_000, budget));
    page.on('dialog', (dialog) => {
      void dialog.dismiss().catch(() => undefined);
    });
    context.on('page', (popup) => {
      if (popup !== page) void popup.close().catch(() => undefined);
    });

    const response = await page.goto(target.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: Math.min(NAV_TIMEOUT_MS, budget),
    });

    if (response && response.status() >= 400) {
      throw new Error(`сайт ответил HTTP ${response.status()}`);
    }

    await page.waitForTimeout(SETTLE_MS);
    await dismissConsent(page);
    await page.evaluate(() => document.fonts?.ready).catch(() => undefined);

    const rawSignals: unknown = await page.evaluate(SIGNALS_SCRIPT);
    const buffer = await page.screenshot({
      type: SHOT_TYPE,
      quality: SHOT_QUALITY,
      fullPage: false,
      animations: 'disabled',
      caret: 'hide',
    });

    return {
      shot: {
        buffer,
        width: Math.round(spec.width * spec.deviceScaleFactor),
        height: Math.round(spec.height * spec.deviceScaleFactor),
      },
      signals: normalizeViewportSignals(rawSignals),
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/**
 * Снять сайт проспекта.
 *
 * Бросает Error, если не открылся desktop: без основного скриншота аудит
 * бессмысленен. Мобильная версия необязательна — её падение не должно отменять
 * desktop, поэтому ошибка только пишется в лог, а сигналы мобильной остаются
 * `null` («не проверяли»).
 */
export async function captureProspectSite(input: CaptureInput): Promise<CaptureResult> {
  const target = assertPublicSiteUrl(input.website);
  await assertPublicDns(target.hostname);

  let browser: Browser | null = null;
  try {
    const { chromium } = await import('playwright');
    browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--hide-scrollbars',
        '--mute-audio',
      ],
    });

    const desktop = await captureViewport(browser, target, VIEWPORTS.desktop, input.deadlineAt);

    let mobile: ViewportCapture | null = null;
    try {
      mobile = await captureViewport(browser, target, VIEWPORTS.mobile, input.deadlineAt);
    } catch (error) {
      console.warn(
        '[outreach/visual] mobile capture failed:',
        failure(error).message,
      );
    }

    return {
      desktop: desktop.shot,
      mobile: mobile?.shot ?? null,
      signals: mergeSignals(desktop.signals, mobile?.signals ?? null),
    };
  } catch (error) {
    throw failure(error);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
  }
}
