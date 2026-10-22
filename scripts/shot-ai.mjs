import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9222;
const BASE = 'http://localhost:4321';
const outDir = join(process.cwd(), 'tmp-shots', 'ai-widget');
mkdirSync(outDir, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=' + join(process.cwd(), 'tmp-chrome-profile'),
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      const json = await res.json();
      if (json.webSocketDebuggerUrl) return json.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error('CDP not available');
}

const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

let id = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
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

await S('Page.navigate', { url: BASE });
await sleep(2500);

// Open the widget
const opened = await S('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="AI Консьерж"]');
    const opened = btn ? btn.click() : false;
    return !!document.querySelector('div[class*="bg-[#0A0A0A]/95"]');
  })()`,
  returnByValue: true,
});
console.log('WIDGET OPENED:', opened);
await sleep(2000);

const qAll = await S('Runtime.evaluate', {
  expression: `(() => {
    const res = {};
    res.hasMain = !!document.querySelector('[class*="bg-[#0A0A0A]/95"]');
    res.hasInput = !!document.querySelector('input');
    res.hasSend = !!document.querySelector('button[aria-label="Отправить"]');
    res.hasSparkles = !!document.querySelector('button[aria-label="AI Консьерж"]');
    res.hasBot = !!document.querySelector('div[class*="rounded-tl-sm"]');
    res.hasUser = !!document.querySelector('div[class*="rounded-tr-sm"]');
    res.bodyBg = getComputedStyle(document.body).backgroundColor;
    res.widgets = document.querySelectorAll('div[class*="rounded-tl-sm"]').length;
    return res;
  })()`,
  returnByValue: true,
});
console.log('QUERY:', JSON.stringify(qAll.result));

// Measure key elements (precise: within the widget root)
const qWidgetInput = await S('Runtime.evaluate', {
  expression: `(() => {
    const root = document.querySelector('[class*="bg-[#0A0A0A]/95"]');
    if (!root) return { hasRoot: false, input: null, inputBg: null, inputColor: null };
    const input = root.querySelector('input');
    const bg = input ? getComputedStyle(input).backgroundColor : null;
    const color = input ? getComputedStyle(input).color : null;
    return { hasRoot: true, hasInput: !!input, input: input ? input.className : null, inputBg: bg, inputColor: color };
  })()`,
  returnByValue: true,
});
console.log('WIDGET INPUT:', JSON.stringify(qWidgetInput.result));

const metrics = await S('Runtime.evaluate', {
  expression: `(() => {
    const q = (s) => document.querySelector(s);
    const res = {};
    res.mainBg = q('[class*="bg-[#0A0A0A]/95"]') ? getComputedStyle(q('[class*="bg-[#0A0A0A]/95"]')).backgroundColor : null;
    // res.inputBg = q('input') ? getComputedStyle(q('input')).backgroundColor : null;   // was global input; now scoped below
    res.botMsgBg = q('div[class*="rounded-tl-sm"]') ? getComputedStyle(q('div[class*="rounded-tl-sm"]')).backgroundColor : null;
    res.sendBtnBg = q('button[aria-label="Отправить"]') ? getComputedStyle(q('button[aria-label="Отправить"]')).backgroundColor : null;
    res.bodyBg = getComputedStyle(document.body).backgroundColor;
    return res;
  })()`,
  returnByValue: true,
});
console.log('METRICS:', JSON.stringify(metrics.result));

const shot = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
writeFileSync(join(outDir, 'widget.png'), Buffer.from(shot.data, 'base64'));
console.log('saved', join(outDir, 'widget.png'));

ws.close();
chrome.kill();
process.exit(0);