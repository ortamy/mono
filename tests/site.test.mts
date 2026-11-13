// Публичный хост: канон — https://getmono.site, canonical всегда ведёт на него.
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
check('CANONICAL_HOST is getmono.site', site.CANONICAL_HOST === 'https://getmono.site', String(site.CANONICAL_HOST));

if (typeof site.resolveSiteUrl === 'function') {
  check(
    'empty env falls back to getmono.site',
    site.resolveSiteUrl(undefined) === 'https://getmono.site',
    String(site.resolveSiteUrl(undefined)),
  );
  check(
    'empty string falls back to getmono.site',
    site.resolveSiteUrl('') === 'https://getmono.site',
  );
  check(
    'strips trailing slash',
    site.resolveSiteUrl('https://getmono.site/') === 'https://getmono.site',
  );
  check(
    'keeps an explicit host',
    site.resolveSiteUrl('https://example.com/sub') === 'https://example.com/sub',
  );
}

if (typeof site.canonicalPageUrl === 'function') {
  check('canonical home', site.canonicalPageUrl('/') === 'https://getmono.site/');
  check('canonical audit', site.canonicalPageUrl('/audit') === 'https://getmono.site/audit/');
  check('canonical agents', site.canonicalPageUrl('/ai-agents/') === 'https://getmono.site/ai-agents/');
  check('canonical ai-audience', site.canonicalPageUrl('/ai-audience') === 'https://getmono.site/ai-audience/');
}

try {
  assert.equal(typeof site.resolveSiteUrl, 'function');
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
