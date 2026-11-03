// Редиректы локали агентов: /ru/agents → /agents.
// /en больше НЕ редиректится: это самостоятельная английская главная
// (app/en/page.tsx), поэтому старые правила /en → /en/agents удалены.
//
// Плюс снятая заглушка среднего бизнеса: /mid-market/agentic-system → /agent-os
// (2026-11-03). Проверяем и сами правила, и то, что next.config их подключает:
// забытый import — единственный способ, которым 301 может «исчезнуть» незаметно.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agentsRedirects, midMarketAgenticRedirects } from '../lib/agents-redirects.mjs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/**
 * Убирает комментарии, чтобы текстовые проверки смотрели на код, а не на
 * пояснения: в шапке proxy.ts вполне может упоминаться /en как «не редиректим».
 */
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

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

  check(
    'no redirect for /en (the EN home is a real page now)',
    !redirects.some((r) => r.source === '/en' || r.source === '/en/'),
    redirects.filter((r) => r.source === '/en' || r.source === '/en/').map((r) => r.source).join(' '),
  );
  check(
    'nothing redirects to /en/agents',
    !redirects.some((r) => String(r.destination).startsWith('/en/agents')),
    redirects.filter((r) => String(r.destination).startsWith('/en/agents')).map((r) => r.destination).join(' '),
  );
  check(
    'no self-redirect for /en/agents',
    !redirects.some((r) => r.source === '/en/agents' || r.source === '/en/agents/'),
  );

  const configSrc = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8');
  check('next.config wires agentsRedirects', configSrc.includes('agentsRedirects'));
  check(
    'next.config omits redirects() when STATIC_EXPORT=true',
    // Конфиг пишет это как `...(process.env.STATIC_EXPORT === 'true' ? {} : {...})`,
    // поэтому проверяем именно пустую ветку, а не старый идентификатор isStaticExport.
    /STATIC_EXPORT === 'true'[\s\S]*?\?\s*\{\s*\}/.test(configSrc) && configSrc.includes('agentsRedirects'),
  );
  check(
    'next.config does not import TypeScript',
    !/from ['"][^'"]+\.ts['"]/.test(configSrc),
  );

  /* -------------- снятая заглушка среднего бизнеса → Agent OS ------------- */

  // 2026-11-03: «Агентная система» перестала быть отдельным продуктом, меню
  // ведёт на /agent-os, а старый адрес отдаёт 301. Обе формы пути (со слэшем и
  // без) обязательны: при trailingSlash: true source без слэша не матчит
  // канонический URL. EN-двойник ведёт на свой лендинг, а не на русский.
  const retired = midMarketAgenticRedirects();
  const retiredBySource = new Map(retired.map((r) => [r.source, r]));
  const expectRetired = (source: string, destination: string) => {
    const rule = retiredBySource.get(source);
    check(`${source} exists`, Boolean(rule));
    if (!rule) return;
    check(`${source} → ${destination}`, rule.destination === destination, String(rule.destination));
    const status = rule.statusCode ?? (rule.permanent ? 308 : 307);
    check(`${source} is 301`, status === 301, String(status));
  };
  expectRetired('/mid-market/agentic-system', '/agent-os/');
  expectRetired('/mid-market/agentic-system/', '/agent-os/');
  expectRetired('/en/mid-market/agentic-system', '/en/agent-os/');
  expectRetired('/en/mid-market/agentic-system/', '/en/agent-os/');
  check(
    'next.config wires midMarketAgenticRedirects',
    configSrc.includes('midMarketAgenticRedirects'),
  );
  check(
    'EN placeholder never redirects to the RU landing',
    !retired.some(
      (r) => String(r.source).startsWith('/en/') && !String(r.destination).startsWith('/en/'),
    ),
  );

  const proxySrc = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
  const proxyCode = stripComments(proxySrc);
  check('proxy redirects /ru/agents', proxyCode.includes('/ru/agents'));
  // Ищем именно редирект на /en: сам по себе литерал '/en' в proxy.ts —
  // это определение локали (`pathname === '/en'`), а не правило редиректа.
  // Раньше проверка запрещала любую строку '/en' в файле и падала на этом
  // месте, хотя /en никуда не редиректится.
  const enRedirectLines = proxyCode
    .split('\n')
    .filter((line) => /redirect/i.test(line) && /['"]\/en\/?['"]/.test(line));
  check(
    'proxy no longer redirects /en to /en/agents',
    !proxyCode.includes('/en/agents') && enRedirectLines.length === 0,
    enRedirectLines.join(' '),
  );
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
