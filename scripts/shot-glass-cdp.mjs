/**
 * Скриншоты стеклянной темы через Chrome DevTools Protocol.
 * Playwright-браузер в песочнице не стартует (pipe), поэтому запускаем
 * установленный Chrome с --remote-debugging-port и говорим с ним по WebSocket.
 *
 * Запуск: node scripts/shot-glass-cdp.mjs   (dev-сервер на localhost:3100)
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9411);
const BASE = process.env.BASE_URL || 'http://localhost:3100';
const OUT = join(process.cwd(), 'tmp-shots', 'glass');
mkdirSync(OUT, { recursive: true });

const profileDir = join(process.cwd(), 'tmp-chrome-glass-' + Date.now().toString(36));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + profileDir,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    'about:blank',
  ],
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

const SHOTS = [
  { name: 'home-light', path: '/', theme: 'light', width: 1440, height: 900 },
  { name: 'home-dark', path: '/', theme: 'dark', width: 1440, height: 900 },
  { name: 'home-light-mobile', path: '/', theme: 'light', width: 390, height: 844 },
  { name: 'home-dark-mobile', path: '/', theme: 'dark', width: 390, height: 844 },
  { name: 'en-light', path: '/en', theme: 'light', width: 1440, height: 900 },
  { name: 'home-light-scrolled', path: '/', theme: 'light', width: 1440, height: 900, scrollY: 420 },
  { name: 'home-dark-scrolled', path: '/', theme: 'dark', width: 1440, height: 900, scrollY: 420 },
  { name: 'home-light-scrolled-120', path: '/', theme: 'light', width: 1440, height: 900, scrollY: 120 },
  { name: 'home-dark-scrolled-120', path: '/', theme: 'dark', width: 1440, height: 900, scrollY: 120 },
  { name: 'home-light-mobile-panel', path: '/', theme: 'light', width: 390, height: 844, scrollY: 600 },
  { name: 'home-dark-mobile-panel', path: '/', theme: 'dark', width: 390, height: 844, scrollY: 600 },
  { name: 'concierge-light', path: '/concierge', theme: 'light', width: 1440, height: 900 },
  { name: 'home-light-cta', path: '/?cta=light#cta', theme: 'light', width: 1440, height: 900 },
  { name: 'home-dark-cta', path: '/?cta=dark#cta', theme: 'dark', width: 1440, height: 900 },
  { name: 'concierge-dark-cta', path: '/concierge?cta=dark#start', theme: 'dark', width: 1440, height: 900 },
  { name: 'docs-light', path: '/docs', theme: 'light', width: 1440, height: 900 },
];

for (const shot of SHOTS) {
  await S('Page.addScriptToEvaluateOnNewDocument', {
    source: `try{localStorage.setItem('mono-theme','${shot.theme}')}catch(e){}`,
  });
  await S('Emulation.setDeviceMetricsOverride', {
    width: shot.width,
    height: shot.height,
    deviceScaleFactor: 1,
    mobile: shot.width < 600,
    screenWidth: shot.width,
    screenHeight: shot.height,
  });
  await S('Page.navigate', { url: BASE + shot.path });
  for (let i = 0; i < 120; i++) {
    if ((await evaluate('document.readyState')) === 'complete') break;
    await sleep(200);
  }
  await evaluate(`(() => {
    const style = document.createElement('style');
    style.textContent = 'nextjs-portal{display:none!important}';
    document.head.appendChild(style);
    if (${JSON.stringify(shot.selector ?? '')}) {
      const el = document.querySelector(${JSON.stringify(shot.selector ?? '')});
      if (el) {
        el.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -80);
      }
    } else if (${shot.scrollBottom ? 'true' : 'false'}) window.scrollTo(0, document.body.scrollHeight);
    else if (${shot.scrollY ?? 0}) window.scrollTo(0, ${shot.scrollY ?? 0});
    return true;
  })()`);
  await sleep(2600);
  const shotResult = await S('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const file = join(OUT, shot.name + '.png');
  writeFileSync(file, Buffer.from(shotResult.data, 'base64'));
  console.log('saved', file);
}

ws.close();
chrome.kill();
process.exit(0);
