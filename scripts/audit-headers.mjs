/**
 * Аудит шапки: снимает полосу шапки на desktop/mobile, открывает меню и
 * собирает метрики из DOM — высоту, контейнер, координаты элементов, размеры
 * кнопок, контраст каждого текста, горизонтальный скролл.
 *
 * Зачем: шапка — единственный общий элемент всех страниц, и её расхождения
 * (65/66/57px, логотип на 122/132/154, контраст 2.52:1, мёртвые якоря) глазами
 * находятся плохо. Скрипт отвечает на них числами и складывает контакт-лист
 * для ревью.
 *
 * Запуск:
 *   npm run build:static
 *   node scripts/tmp-serve-out.mjs          # http://localhost:4321
 *   node scripts/audit-headers.mjs          # → tmp-shots/headers-audit/
 *
 * Переменные окружения: CHROME_PATH, BASE_URL, SHOT_DIR, CDP_PORT.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9224);
const BASE = process.env.BASE_URL || 'http://localhost:4321';
const outDir = join(process.cwd(), 'tmp-shots', process.env.SHOT_DIR || 'headers-audit');
const profileDir = join(process.cwd(), 'tmp-chrome-headers-' + Date.now().toString(36));

const ROUTES = [
  ['home', '/'],
  ['agents', '/agents/'],
  ['agents-work', '/agents/work/support-furniture/'],
  ['agents-pipeline', '/agents/pipeline/'],
  ['design', '/design/'],
  ['design-work', '/design/work/nordbank-business/'],
  ['stack', '/stack/'],
  ['en-agents', '/en/agents/'],
  ['ka', '/ka/'],
  ['ka-agents', '/ka/agents/'],
  ['web', '/web/'],
  ['about', '/about/'],
  ['contact', '/contact/'],
  ['pricing', '/pricing/'],
  ['audit', '/audit/'],
  ['brand', '/brand/'],
  ['mono', '/mono/'],
  ['privacy', '/privacy/'],
  ['blog', '/blog/'],
  ['blog-post', '/blog/how-much-does-website-cost-tbilisi/'],
  ['docs', '/docs/'],
  ['developer', '/developer/'],
  ['robots', '/robots/'],
  ['demo', '/demo/'],
  ['demo-dental', '/demo/dental-house/'],
  ['product', '/product/'],
  ['dashboard', '/dashboard/'],
  ['login', '/login/'],
  ['register', '/register/'],
  ['admin', '/admin/'],
  ['wbdesign', '/wbdesign/'],
];

mkdirSync(outDir, { recursive: true });
rmSync(profileDir, { recursive: true, force: true });

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + profileDir,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const json = await res.json();
      if (json.webSocketDebuggerUrl) return json.webSocketDebuggerUrl;
    } catch {
      /* стартует */
    }
    await sleep(300);
  }
  throw new Error('CDP not available');
}

const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));

let id = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
});

function send(method, params = {}, sessionId) {
  const msgId = ++id;
  return new Promise((resolve, reject) => {
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
  });
}

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (method, params) => send(method, params, sessionId);
await S('Page.enable');
await S('Runtime.enable');

async function evaluate(expression) {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
  return r.result?.value;
}

async function goto(url, width, height, mobile) {
  await S('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile,
    screenWidth: width,
    screenHeight: height,
  });
  await S('Page.navigate', { url });
  for (let i = 0; i < 120; i++) {
    const ready = await evaluate('document.readyState');
    if (ready === 'complete') break;
    await sleep(150);
  }
  await sleep(900);
  // шрифты: дожидаемся загрузки, чтобы ширина текста в замерах была честной
  await evaluate('document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true');
  await sleep(250);
}

const COLLECT = `(() => {
  const px = (v) => Math.round(v * 100) / 100;
  const rgb = (c) => {
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const contrast = (fg, bg) => {
    const a = lum(fg), b = lum(bg);
    const hi = Math.max(a, b), lo = Math.min(a, b);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  };
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = rgb(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return c;
      n = n.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const header = document.querySelector('header');
  if (!header) return { missing: true, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
  const hs = getComputedStyle(header);
  const hr = header.getBoundingClientRect();
  // внутренний контейнер: самый глубокий div с mx-auto
  let container = null;
  for (const d of header.querySelectorAll('div')) {
    const cs = getComputedStyle(d);
    if (cs.maxWidth !== 'none' && cs.marginLeft === cs.marginRight) { container = d; break; }
  }
  const items = [];
  for (const el of header.querySelectorAll('a,button,span,div')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.bottom > hr.bottom + 2) continue;
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    if (!own && el.tagName !== 'A' && el.tagName !== 'BUTTON') continue;
    const txt = own || (el.tagName === 'BUTTON' ? '[icon ' + (el.getAttribute('aria-label') || '') + ']' : (el.closest('a') ? '' : ''));
    if (!txt) continue;
    const bg = bgOf(el);
    const color = rgb(cs.color);
    items.push({
      tag: el.tagName.toLowerCase(),
      text: txt.slice(0, 42),
      x: px(r.left), w: px(r.width), h: px(r.height),
      font: cs.fontSize + '/' + cs.fontWeight,
      radius: cs.borderRadius,
      color: cs.color,
      bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')',
      contrast: color ? contrast(color, bg) : null,
      aria: el.getAttribute('aria-label') || null,
    });
  }
  const logo = header.querySelector('a');
  return {
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    header: {
      h: px(hr.height),
      position: hs.position,
      bg: hs.backgroundColor,
      borderBottom: hs.borderBottomWidth + ' ' + hs.borderBottomColor,
      paddingX: hs.paddingLeft + '/' + hs.paddingRight,
      shadow: hs.boxShadow,
      maxW: container ? getComputedStyle(container).maxWidth : null,
      zIndex: hs.zIndex,
    },
    logoText: logo ? logo.innerText.replace(/\\s+/g, ' ').trim() : null,
    items,
  };
})()`;

async function shot(name) {
  const box = await evaluate(`(() => {
    const h = document.querySelector('header');
    if (!h) return null;
    const r = h.getBoundingClientRect();
    return { x: 0, y: 0, width: Math.round(window.innerWidth), height: Math.ceil(Math.min(r.height, 400)) };
  })()`);
  const params = { format: 'png', captureBeyondViewport: false };
  if (box && box.height > 0) params.clip = { ...box, scale: 1 };
  const res = await S('Page.captureScreenshot', params);
  writeFileSync(join(outDir, name + '.png'), Buffer.from(res.data, 'base64'));
}

const report = [];
for (const [name, path] of ROUTES) {
  for (const [vp, w, h, mobile] of [['desktop', 1280, 900, false], ['mobile', 390, 844, true]]) {
    try {
      await goto(BASE + path, w, h, mobile);
      const data = await evaluate(COLLECT);
      await shot(`${name}--${vp}`);
      report.push({ name, path, vp, ...data });
      console.log(`${name} [${vp}] h=${data.header ? data.header.h : 'NO HEADER'} items=${data.items ? data.items.length : 0} scroll=${data.scrollW}/${data.innerW}`);
    } catch (e) {
      report.push({ name, path, vp, error: String(e).slice(0, 200) });
      console.log(`${name} [${vp}] ERROR ${String(e).slice(0, 120)}`);
    }
  }
}

// Открытое меню: мобильное (390) и десктопное (1280)
for (const [name, path, w, h, mobile] of [
  ['home', '/', 390, 844, true],
  ['agents', '/agents/', 390, 844, true],
  ['design', '/design/', 390, 844, true],
  ['audit', '/audit/', 390, 844, true],
  ['ka', '/ka/', 390, 844, true],
  ['web-dark', '/web/', 390, 844, true],
  ['home-desktop', '/', 1280, 900, false],
  ['agents-desktop', '/en/agents/', 1280, 900, false],
]) {
  try {
    await goto(BASE + path, w, h, mobile);
    const clicked = await evaluate(`(() => {
      const bs = Array.from(document.querySelectorAll('header button'));
      const b = bs.find((x) => /меню|menu/i.test(x.getAttribute('aria-label') || '')) || bs[bs.length - 1];
      if (!b) return 'NO BUTTON';
      b.click();
      return b.getAttribute('aria-label');
    })()`);
    await sleep(700);
    const res = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(outDir, `menu--${name}.png`), Buffer.from(res.data, 'base64'));
    console.log(`menu ${name}: clicked ${clicked}`);
  } catch (e) {
    console.log(`menu ${name} ERROR ${String(e).slice(0, 120)}`);
  }
}

writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log('\nDONE ->', outDir);

ws.close();
chrome.kill();
// Профиль может быть ещё занят Chrome (Windows) — это не ошибка аудита:
// метрики и скриншоты уже записаны, а каталог попадёт под gitignore.
try {
  rmSync(profileDir, { recursive: true, force: true });
} catch {
  /* оставляем как есть */
}
process.exit(0);
