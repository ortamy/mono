// Публичный хост: канон — Render, canonical всегда ведёт на него.
import assert from 'node:assert/strict';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const site = await import('../lib/site.ts');

check('resolveSiteUrl exported', typeof site.resolveSiteUrl === 'function');
check('canonicalPageUrl exported', typeof site.canonicalPageUrl === 'function');
check('CANONICAL_HOST is Render', site.CANONICAL_HOST === 'https://mono-79im.onrender.com', String(site.CANONICAL_HOST));

if (typeof site.resolveSiteUrl === 'function') {
  check(
    'empty env falls back to Render',
    site.resolveSiteUrl(undefined) === 'https://mono-79im.onrender.com',
    String(site.resolveSiteUrl(undefined)),
  );
  check(
    'empty string falls back to Render',
    site.resolveSiteUrl('') === 'https://mono-79im.onrender.com',
  );
  check(
    'strips trailing slash',
    site.resolveSiteUrl('https://mono-79im.onrender.com/') === 'https://mono-79im.onrender.com',
  );
  check(
    'keeps an explicit host',
    site.resolveSiteUrl('https://example.com/sub') === 'https://example.com/sub',
  );
}

if (typeof site.canonicalPageUrl === 'function') {
  check('canonical home', site.canonicalPageUrl('/') === 'https://mono-79im.onrender.com/');
  check('canonical audit', site.canonicalPageUrl('/audit') === 'https://mono-79im.onrender.com/audit/');
  check('canonical agents', site.canonicalPageUrl('/ai-agents/') === 'https://mono-79im.onrender.com/ai-agents/');
  check('canonical ai-audience', site.canonicalPageUrl('/ai-audience') === 'https://mono-79im.onrender.com/ai-audience/');
}

try {
  assert.equal(typeof site.resolveSiteUrl, 'function');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
