#!/usr/bin/env node
/**
 * competitor-shots.mjs — конкурентный аудит UI/UX.
 *
 * Открывает сайты прямых конкурентов (Crisp, Tidio, Tawk.to, Chatbase) и снимает:
 *   - главную страницу (viewport + full page)
 *   - страницу тарифов (viewport + full page)
 *   - открытый виджет чата (если удаётся его найти/раскрыть)
 * Параллельно выгружает текст страницы, заголовки, метрики, CTA и геометрию виджета
 * в docs/competitors/data/<id>.json — чтобы анализ опирался на факты, а не на память.
 *
 * Запуск:
 *   node scripts/competitor-shots.mjs            # все конкуренты
 *   node scripts/competitor-shots.mjs crisp tidio  # только выбранные
 *
 * Скриншоты: docs/competitors/screenshots/
 * Данные:    docs/competitors/data/
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const SHOT_DIR = join(ROOT, 'docs', 'competitors', 'screenshots');
const DATA_DIR = join(ROOT, 'docs', 'competitors', 'data');
mkdirSync(SHOT_DIR, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });

const COMPETITORS = [
  {
    id: 'crisp',
    name: 'Crisp',
    home: 'https://crisp.chat/en/',
    pricing: 'https://crisp.chat/en/pricing/',
  },
  {
    id: 'tidio',
    name: 'Tidio',
    home: 'https://www.tidio.com/',
    pricing: 'https://www.tidio.com/pricing/',
  },
  {
    id: 'tawkto',
    name: 'Tawk.to',
    home: 'https://www.tawk.to/',
    pricing: 'https://www.tawk.to/pricing/',
  },
  {
    id: 'chatbase',
    name: 'Chatbase',
    home: 'https://www.chatbase.co/',
    pricing: 'https://www.chatbase.co/pricing',
  },
];

const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const targets = only.length ? COMPETITORS.filter((c) => only.includes(c.id)) : COMPETITORS;

const VIEWPORT = { width: 1440, height: 900 };
const NAV_TIMEOUT = 60_000;

// Кнопки закрытия cookie-баннеров / оверлеев, которые перекрывают скриншоты.
const CONSENT_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '#accept-cookie-notification',
  'button:has-text("Accept all")',
  'button:has-text("Accept All")',
  'button:has-text("Accept cookies")',
  'button:has-text("I accept")',
  'button:has-text("Allow all")',
  'button:has-text("Got it")',
  'button:has-text("Agree")',
  '[id*="cookie"] button[class*="accept"]',
  '[class*="cookie"] button[class*="accept"]',
];

// Известные контейнеры/кнопки виджетов + общий поиск iframe чата.
const WIDGET_SELECTORS = [
  // Crisp
  '#crisp-chatbox',
  '.crisp-client',
  '[data-crisp]',
  // Tidio
  '#tidio-chat',
  '#tidio-chat-button',
  '[id^="tidio"]',
  // Tawk.to
  '.tawk-min-container',
  '#tawkchat-container',
  '[id^="tawkchat"]',
  // Chatbase
  '#chatbase-bubble-button',
  '#chatbase-message-bubbles',
  '[id^="chatbase"]',
  // Intercom / Drift (на случай смены провайдера)
  '.intercom-lightweight-app-launcher',
  '#launcher',
  // общий случай
  'iframe[title*="chat" i]',
  'iframe[title*="messag" i]',
  'iframe[src*="crisp" i]',
  'iframe[src*="tidio" i]',
  'iframe[src*="tawk" i]',
  'iframe[src*="chatbase" i]',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.replace(/[^a-z0-9-]+/gi, '-').replace(/-+/g, '-').toLowerCase();

async function dismissConsent(page) {
  for (const sel of CONSENT_SELECTORS) {
    try {
      const el = page.locator(sel).first();
      if (await el.isVisible({ timeout: 700 })) {
        await el.click({ timeout: 2500 });
        await sleep(600);
        return sel;
      }
    } catch {
      /* баннера нет — идём дальше */
    }
  }
  return null;
}

async function scrollThrough(page, steps = 6) {
  // Ленивые картинки и секции подгружаются только при скролле.
  try {
    await page.evaluate(async (n) => {
      const h = document.documentElement.scrollHeight;
      for (let i = 1; i <= n; i++) {
        window.scrollTo(0, Math.round((h * i) / n));
        await new Promise((r) => setTimeout(r, 350));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 400));
    }, steps);
  } catch {}
}

async function extractPageData(page) {
  return page.evaluate(() => {
    const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();
    const uniq = (arr) => [...new Set(arr.filter(Boolean))];

    const headings = [...document.querySelectorAll('h1, h2, h3')]
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        text: txt(el),
      }))
      .filter((h) => h.text && h.text.length > 1);

    const buttons = [...document.querySelectorAll('a, button')]
      .map((el) => ({ text: txt(el), href: el.getAttribute('href') || '' }))
      .filter((b) => b.text && b.text.length < 60)
      .slice(0, 120);

    // Метрики: куски текста с цифрами и процентами/«k»/«M».
    const bodyText = document.body?.innerText || '';
    const metrics = uniq(
      bodyText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /\d/.test(l) && /(%|k\b|K\b|M\b|\+|x\b|X\b|€|\$)/.test(l) && l.length < 90),
    ).slice(0, 40);

    // Планы/тарифы: карточки с ценой.
    const moneyRe = /(€|\$|£)\s?\d+(\.\d+)?|\d+(\.\d+)?\s?(€|\$|£)/;
    const cards = [...document.querySelectorAll('section, div, li, article')]
      .filter((el) => el.children.length < 40)
      .map((el) => txt(el))
      .filter((t) => t && t.length < 400 && moneyRe.test(t))
      .slice(0, 60);

    const scripts = [...document.querySelectorAll('script[src], iframe[src]')]
      .map((el) => el.getAttribute('src') || '')
      .filter((s) => /crisp|tidio|tawk|chatbase|intercom|drift|livechat/i.test(s));

    return {
      url: location.href,
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.content || '',
      headings,
      metrics,
      priceCards: uniq(cards).slice(0, 30),
      cta: uniq(buttons.map((b) => b.text)).slice(0, 80),
      ctaLinks: buttons.filter((b) => b.href && b.href !== '#').slice(0, 60),
      widgetScripts: uniq(scripts),
      text: bodyText.replace(/\n{3,}/g, '\n\n').slice(0, 26000),
    };
  });
}

/** Находит самый вероятный виджет: возвращает селектор + геометрию + стили. */
async function inspectWidget(page) {
  return page.evaluate((selectors) => {
    const vt = { w: window.innerWidth, h: window.innerHeight };
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        s.visibility !== 'hidden' &&
        s.display !== 'none' &&
        Number(s.opacity) > 0.05
      );
    };
    const describe = (el, selector) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        selector,
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        src: el.getAttribute('src') || null,
        box: {
          x: Math.round(r.x),
          y: Math.round(r.y),
          w: Math.round(r.width),
          h: Math.round(r.height),
        },
        insetFromRight: Math.round(vt.w - r.right),
        insetFromBottom: Math.round(vt.h - r.bottom),
        position: s.position,
        zIndex: s.zIndex,
        background: s.backgroundColor,
        backgroundImage: s.backgroundImage !== 'none' ? s.backgroundImage.slice(0, 160) : null,
        color: s.color,
        border: s.border,
        borderRadius: s.borderRadius,
        boxShadow: s.boxShadow,
        ariaLabel: el.getAttribute('aria-label'),
        title: el.getAttribute('title'),
        text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
        html: el.outerHTML.slice(0, 900),
      };
    };

    const found = [];
    for (const sel of selectors) {
      let nodes = [];
      try {
        nodes = [...document.querySelectorAll(sel)];
      } catch {
        continue;
      }
      for (const el of nodes) {
        if (!isVisible(el)) continue;
        const r = el.getBoundingClientRect();
        // нас интересуют только «плавающие» угловые элементы
        if (r.width > vt.w * 0.9 && r.height > vt.h * 0.9) continue;
        found.push({ score: r.width * r.height, data: describe(el, sel) });
      }
    }

    // Эвристика: fixed-элементы в правом нижнем углу.
    const fixedCandidates = [...document.querySelectorAll('body *')]
      .filter((el) => {
        const s = getComputedStyle(el);
        if (s.position !== 'fixed' && s.position !== 'sticky') return false;
        if (!isVisible(el)) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 30 || r.width > 700 || r.height < 30 || r.height > 700) return false;
        return r.right > vt.w - 220 && r.bottom > vt.h - 220;
      })
      .slice(0, 8)
      .map((el) => ({
        score: el.getBoundingClientRect().width * el.getBoundingClientRect().height,
        data: describe(el, `heuristic:${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}`),
      }));

    // Берём самый маленький подходящий узел-«пузырь» (лаунчер), не всю панель.
    found.sort((a, b) => a.score - b.score);
    fixedCandidates.sort((a, b) => a.score - b.score);

    return {
      candidates: found.slice(0, 6).map((f) => f.data),
      fixed: fixedCandidates.slice(0, 5).map((f) => f.data),
      iframes: [...document.querySelectorAll('iframe')]
        .filter(isVisible)
        .map((f) => ({
          src: f.getAttribute('src'),
          title: f.getAttribute('title'),
          box: (({ x, y, width, height }) => ({
            x: Math.round(x),
            y: Math.round(y),
            w: Math.round(width),
            h: Math.round(height),
          }))(f.getBoundingClientRect()),
        }))
        .slice(0, 10),
    };
  }, WIDGET_SELECTORS);
}

/**
 * Запасной путь: клик мышью по точке в правом нижнем углу.
 * Нужен, когда лаунчер живёт внутри iframe (Crisp) или у него нет внятных селекторов:
 * locator.click() до него не достаёт, а настоящий клик по координатам — достаёт.
 */
async function clickCornerLauncher(page) {
  const points = [
    [40, 40],
    [32, 32],
    [56, 56],
    [24, 24],
    [48, 48],
    [70, 70],
    [96, 96],
    [130, 60],
  ];
  const isOpen = async () =>
    page.evaluate(() => {
      const vt = { w: innerWidth, h: innerHeight };
      return [...document.querySelectorAll('body *')].some((el) => {
        const s = getComputedStyle(el);
        if (s.position !== 'fixed') return false;
        const r = el.getBoundingClientRect();
        return r.width >= 280 && r.height >= 320 && r.width < vt.w * 0.95 && r.height <= vt.h;
      });
    });

  if (await isOpen()) return { selector: 'already-open', clicked: true, opened: true };

  for (const [dx, dy] of points) {
    const probe = await page.evaluate(
      ([dx, dy]) => {
        const el = document.elementFromPoint(innerWidth - dx, innerHeight - dy);
        if (!el) return null;
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id || null,
          cls: (el.className || '').toString().slice(0, 80),
          label: el.getAttribute('aria-label'),
        };
      },
      [dx, dy],
    );
    if (!probe) continue;
    await page.mouse.click(VIEWPORT.width - dx, VIEWPORT.height - dy);
    await sleep(2500);
    if (await isOpen()) return { selector: `corner:${dx},${dy}`, probe, clicked: true, opened: true };
    // клик мог раскрыть только iframe-контейнер — ждём ещё и повторяем проверку
    await sleep(1200);
    if (await isOpen()) return { selector: `corner:${dx},${dy}`, probe, clicked: true, opened: true };
  }
  return { selector: 'corner-fallback', clicked: false, opened: false };
}

async function tryOpenWidget(page) {
  const attempts = [];
  const knownLaunchers = [
    '#crisp-chatbox > div > a',
    '.crisp-client .cc-1x8x7n',
    '#tidio-chat button',
    '#tidio-chat-button',
    '.tawk-min-container .tawk-button',
    '#chatbase-bubble-button',
    'button[aria-label*="chat" i]',
    'button[title*="chat" i]',
    'iframe[title*="chat" i]',
  ];

  for (const sel of [...knownLaunchers, ...WIDGET_SELECTORS]) {
    const loc = page.locator(sel).first();
    try {
      if (!(await loc.isVisible({ timeout: 500 }))) continue;
      const box = await loc.boundingBox();
      if (!box || box.width > 700) continue;
      await loc.click({ timeout: 2500, force: true });
      attempts.push({ selector: sel, clicked: true });
      await sleep(2200);
      // Проверяем, появилось ли открытое окно чата.
      const opened = await page.evaluate(() => {
        const vt = { w: innerWidth, h: innerHeight };
        const big = [...document.querySelectorAll('body *')].filter((el) => {
          const s = getComputedStyle(el);
          if (s.position !== 'fixed') return false;
          const r = el.getBoundingClientRect();
          return r.width >= 280 && r.height >= 320 && r.width < vt.w && r.height <= vt.h;
        });
        return {
          panels: big.length,
          iframes: [...document.querySelectorAll('iframe')]
            .filter((f) => getComputedStyle(f).visibility !== 'hidden')
            .map((f) => {
              const r = f.getBoundingClientRect();
              return {
                src: f.getAttribute('src'),
                w: Math.round(r.width),
                h: Math.round(r.height),
              };
            }),
        };
      });
      attempts.push({ selector: sel, opened: opened.panels > 0 || opened.iframes.length > 0, ...opened });
      if (opened.panels > 0 || opened.iframes.length > 0) return attempts;
    } catch {
      /* селектор не сработал — пробуем следующий */
    }
  }
  const corner = await clickCornerLauncher(page);
  attempts.push(corner);
  return attempts;
}

async function shoot(page, file, opts = {}) {
  const path = join(SHOT_DIR, file);
  await page.screenshot({ path, ...opts });
  return path;
}

const results = [];

for (const comp of targets) {
  const started = Date.now();
  console.log(`\n=== ${comp.name} (${comp.id}) ===`);
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || 'chrome',
    headless: true,
    args: ['--hide-scrollbars', '--disable-blink-features=AutomationControlled'],
  });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  const record = { id: comp.id, name: comp.name, urls: {}, shots: [], errors: [] };

  try {
    // ---------- Главная ----------
    console.log(`→ ${comp.home}`);
    await page.goto(comp.home, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    await sleep(3500);
    const consentHome = await dismissConsent(page);
    await sleep(1200);
    // Ждём шрифты и первый заголовок: без этого viewport-скриншот ловит
    // ещё не отрисованный герой (Tawk.to и Chatbase отдают пустой кадр).
    await page
      .waitForSelector('h1', { state: 'visible', timeout: 12_000 })
      .catch(() => {});
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await sleep(1200);
    await scrollThrough(page, 5);
    record.consentHome = consentHome;

    record.widgetHome = await inspectWidget(page);
    await shoot(page, `${comp.id}-home.png`);
    record.shots.push(`${comp.id}-home.png`);

    // Скриншот верхнего экрана без скролла баров — отдельный файл «hero».
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(800);
    await shoot(page, `${comp.id}-home-hero.png`);
    record.shots.push(`${comp.id}-home-hero.png`);

    // ---------- Виджет ----------
    console.log('→ open widget');
    record.widgetOpenAttempts = await tryOpenWidget(page);
    const openedOk = record.widgetOpenAttempts.some((a) => a.opened);
    record.widgetOpened = !!openedOk;
    if (openedOk) {
      // Даём iframe чата догрузиться: у Chatbase и Tawk.to панель — это iframe,
      // и без паузы на скриншоте получается пустой белый прямоугольник.
      await sleep(4000);
      record.widgetState = await inspectWidget(page);
      await shoot(page, `${comp.id}-widget-open.png`);
      record.shots.push(`${comp.id}-widget-open.png`);
      // Крупный план открытого окна: обрезаем правый нижний угол.
      try {
        const panel = await page.evaluate(() => {
          const vt = { w: innerWidth, h: innerHeight };
          const cands = [...document.querySelectorAll('body *')].filter((el) => {
            const s = getComputedStyle(el);
            if (s.position !== 'fixed') return false;
            const r = el.getBoundingClientRect();
            return r.width >= 280 && r.height >= 320 && r.width < vt.w;
          });
          if (!cands.length) return null;
          const r = cands.sort(
            (a, b) => b.getBoundingClientRect().height * b.getBoundingClientRect().width -
              a.getBoundingClientRect().height * a.getBoundingClientRect().width,
          )[0].getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        });
        if (panel) {
          await shoot(page, `${comp.id}-widget-open-crop.png`, { clip: panel });
          record.shots.push(`${comp.id}-widget-open-crop.png`);
          record.widgetPanelBox = panel;
        }
      } catch {}
      // Закрываем чат, чтобы он не мешал на full-page.
      try {
        await page.keyboard.press('Escape');
        await sleep(500);
      } catch {}
    }

    // ---------- Full page главной ----------
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(500);
    await shoot(page, `${comp.id}-home-full.png`, { fullPage: true });
    record.shots.push(`${comp.id}-home-full.png`);

    record.home = await extractPageData(page);

    // ---------- Тарифы ----------
    console.log(`→ ${comp.pricing}`);
    await page.goto(comp.pricing, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    await sleep(3500);
    record.consentPricing = await dismissConsent(page);
    await scrollThrough(page, 4);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(700);
    await shoot(page, `${comp.id}-pricing.png`);
    record.shots.push(`${comp.id}-pricing.png`);
    await shoot(page, `${comp.id}-pricing-full.png`, { fullPage: true });
    record.shots.push(`${comp.id}-pricing-full.png`);
    record.pricing = await extractPageData(page);
    record.urls.pricing = page.url();
  } catch (err) {
    record.errors.push(String(err?.message || err));
    console.error('  ! error:', err?.message || err);
    try {
      await shoot(page, `${comp.id}-error.png`);
    } catch {}
  } finally {
    record.ms = Date.now() - started;
    results.push(record);
    writeFileSync(join(DATA_DIR, `${comp.id}.json`), JSON.stringify(record, null, 2), 'utf8');
    await browser.close();
    console.log(`  done in ${(record.ms / 1000).toFixed(1)}s, shots: ${record.shots.length}`);
  }
}

writeFileSync(join(DATA_DIR, 'summary.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('\n=== SUMMARY ===');
for (const r of results) {
  console.log(
    `${r.name.padEnd(10)} shots=${r.shots.length} widgetOpened=${r.widgetOpened} errors=${r.errors.length}`,
  );
}
console.log(`\nScreenshots: ${SHOT_DIR}`);
console.log(`Data:        ${DATA_DIR}`);
