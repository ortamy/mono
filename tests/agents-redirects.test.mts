// Редиректы локали агентов: /ru/agents → /agents, /en → /en/agents.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agentsRedirects } from '../lib/agents-redirects.mjs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const redirects = agentsRedirects();
const bySource = new Map(redirects.map((r) => [r.source, r]));

function expect301(source: string, destination: string) {
  const rule = bySource.get(source);
  check(`${source} exists`, Boolean(rule));
  if (!rule) return;
  check(`${source} → ${destination}`, rule.destination === destination, String(rule.destination));
  const status = rule.statusCode ?? (rule.permanent ? 308 : 307);
  check(`${source} is 301`, status === 301, String(status));
}

try {
  expect301('/ru/agents', '/agents/');
  expect301('/ru/agents/', '/agents/');
  expect301('/ru/agents/:path*', '/agents/:path*');
  expect301('/en', '/en/agents/');
  expect301('/en/', '/en/agents/');

  check(
    'no self-redirect for /en/agents',
    !redirects.some((r) => r.source === '/en/agents' || r.source === '/en/agents/'),
  );

  const configSrc = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8');
  check('next.config wires agentsRedirects', configSrc.includes('agentsRedirects'));
  check(
    'next.config omits redirects() when STATIC_EXPORT=true',
    /isStaticExport\s*\?\s*\{\s*\}/.test(configSrc) &&
      configSrc.includes('agentsRedirects'),
  );
  check(
    'next.config does not import TypeScript',
    !/from ['"][^'"]+\.ts['"]/.test(configSrc),
  );

  const proxySrc = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  check('proxy redirects /ru/agents', proxySrc.includes('/ru/agents'));
  check('proxy redirects /en to /en/agents', proxySrc.includes('/en/agents'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

try {
  assert.ok(redirects.length >= 4);
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
