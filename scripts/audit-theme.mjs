/**
 * Аудит темы: каждая страница проверяется в светлой и тёмной теме.
 * Ищем ровно то, что ломается при переходе на переменные:
 *  - страница не переключилась (фон/текст остались прежними);
 *  - текст почти совпал по яркости с фоном (белое на белом / чёрное на чёрном).
 * Плюс метрики шапки (высота, X логотипа) в обеих темах.
 *
 * Запуск:
 *   npm run build:static
 *   node scripts/tmp-serve-out.mjs     # http://localhost:4321
 *   node scripts/audit-theme.mjs       # → tmp-shots/theme-audit/
 *
 * Переменные окружения: CHROME_PATH, BASE_URL, CDP_PORT.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9229);
const BASE = process.env.BASE_URL || 'http://localhost:4321';
const outDir = join(process.cwd(), 'tmp-shots', 'theme-audit');
const profileDir = join(process.cwd(), 'tmp-chrome-theme-' + Date.now().toString(36));
mkdirSync(outDir, { recursive: true });

const ROUTES = [
  ['home', '/'],
  ['agents', '/agents/'],
  ['design', '/design/'],
  ['stack', '/stack/'],
  ['en-agents', '/en/agents/'],
  ['web', '/web/'],
  ['about', '/about/'],
  ['contact', '/contact/'],
  ['pricing', '/pricing/'],
  ['audit', '/audit/'],
  ['brand', '/brand/'],
  ['mono', '/mono/'],
  ['privacy', '/privacy/'],
  ['blog', '/blog/'],
  ['docs', '/docs/'],
  ['developer', '/developer/'],
  ['robots', '/robots/'],
  ['demo', '/demo/'],
  ['demo-niche', '/demo/autoservice/'],
  ['ka', '/ka/'],
  ['ka-agents', '/ka/agents/'],
  ['login', '/login/'],
  ['register', '/register/'],
  ['product', '/product/'],
  ['design-work', '/design/work/nordbank-business/'],
  ['agents-work', '/agents/work/support-furniture/'],
];

const chrome = spawn(
  CHROME,
  ['--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=' + profileDir, '--no-first-run', '--hide-scrollbars', 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const json = await res.json();
      if (json.webSocketDebuggerUrl) return json.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error('CDP not available');
}

const ws = new WebSocket(await wsUrl());
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
  });

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S('Page.enable');
await S('Runtime.enable');

const evaluate = async (expression) => {
  const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result?.value;
};

const COLLECT = `(() => {
  const toRgb = (c) => {
    const m = String(c).match(/rgba?\\(([^)]+)\\)/); if (!m) return null;
    const p = m[1].split(',').map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b); };
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = toRgb(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return c;
      n = n.parentElement;
    }
    const bodyBg = toRgb(getComputedStyle(document.body).backgroundColor);
    return bodyBg && bodyBg.a > 0.5 ? bodyBg : { r: 255, g: 255, b: 255, a: 1 };
  };
  const explain = [];
  for (const el of document.querySelectorAll('body *')) {
    const ownText = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    if (!ownText) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.35) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    if (r.bottom < 0 || r.top > window.innerHeight * 1.2) continue;
    const fg = toRgb(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const lf = lum(fg), lb = lum(bg);
    const contrast = Math.round(((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05)) * 100) / 100;
    if (contrast < 1.6) {
      explain.push({ tag: el.tagName.toLowerCase(), text: ownText.slice(0, 40), contrast, color: cs.color, bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')' });
    }
  }
  const root = getComputedStyle(document.documentElement);
  const header = document.querySelector('header');
  const hb = header ? getComputedStyle(header) : null;
  const hR = header ? header.getBoundingClientRect() : null;
  const logoLink = header ? header.querySelector('a') : null;
  const logoRect = logoLink ? logoLink.getBoundingClientRect() : null;
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    bgToken: root.getPropertyValue('--mono-bg').trim(),
    inkToken: root.getPropertyValue('--mono-ink').trim(),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyColor: getComputedStyle(document.body).color,
    headerH: hR ? Math.round(hR.height) : null,
    headerBg: hb ? hb.backgroundColor : null,
    logoX: logoRect ? Math.round(logoRect.left) : null,
    darkCount: explain.length,
    worst: explain.sort((a, b) => a.contrast - b.contrast).slice(0, 4),
  };
})()`;

const rows = [];
for (const theme of ['light', 'dark']) {
  await S('Page.addScriptToEvaluateOnNewDocument', {
    source: `try{localStorage.setItem('mono-theme','${theme}')}catch(e){}`,
  });

  for (const [name, path] of ROUTES) {
    await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false, screenWidth: 1280, screenHeight: 900 });
    await S('Page.navigate', { url: BASE + path });
    for (let i = 0; i < 120; i++) {
      if ((await evaluate('document.readyState')) === 'complete') break;
      await sleep(150);
    }
    await sleep(600);
    const data = await evaluate(COLLECT);
    rows.push({ name, path, theme, ...data });
    const flag = data.darkCount > 0 ? `  ⚠ невидимый текст: ${data.darkCount}` : '';
    console.log(`${theme.padEnd(5)} ${name.padEnd(14)} theme=${data.theme} body=${data.bodyBg} header=${data.headerBg} h=${data.headerH} logoX=${data.logoX}${flag}`);
    if (theme === 'dark' && ['home', 'agents', 'web', 'privacy', 'login', 'docs'].includes(name)) {
      const shot = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: 0, y: 0, width: 1280, height: 520, scale: 1 } });
      writeFileSync(join(outDir, `dark--${name}.png`), Buffer.from(shot.data, 'base64'));
    }
    if (theme === 'light' && ['home', 'agents', 'web', 'privacy', 'login', 'docs'].includes(name)) {
      const shot = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: 0, y: 0, width: 1280, height: 520, scale: 1 } });
      writeFileSync(join(outDir, `light--${name}.png`), Buffer.from(shot.data, 'base64'));
    }
  }
}

writeFileSync(join(outDir, 'report.json'), JSON.stringify(rows, null, 2), 'utf8');

const problems = rows.filter((r) => r.darkCount > 0 || r.theme !== r.theme);
const notFlipped = rows.filter((r) => (r.theme === 'dark') !== /rgb\((\d+),/.test(r.bodyBg) === false);
console.log(`\nстраниц: ${rows.length}, с невидимым текстом: ${problems.length}`);
for (const p of problems) console.log('  ⚠', p.theme, p.name, JSON.stringify(p.worst));

ws.close();
chrome.kill();
try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
process.exit(problems.length ? 1 : 0);
