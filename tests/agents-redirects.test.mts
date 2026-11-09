// Редиректы локали агентов: /ru/ai-agents → /ai-agents.
// /en больше НЕ редиректится: это самостоятельная английская главная
// (app/en/page.tsx), поэтому старые правила /en → /en/ai-agents удалены.
//
// Плюс снятая заглушка среднего бизнеса: /mid-market/agentic-system → /agent-os
// (2026-11-03). Проверяем и сами правила, и то, что next.config их подключает:
// забытый import — единственный способ, которым 301 может «исчезнуть» незаметно.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agentsRedirects, midMarketAgenticRedirects, positioningRedirects } from '../lib/agents-redirects.mjs';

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
  expect301('/ru/ai-agents', '/ai-agents/');
  expect301('/ru/ai-agents/', '/ai-agents/');
  expect301('/ru/ai-agents/:path*', '/ai-agents/:path*');

  check(
    'no redirect for /en (the EN home is a real page now)',
    !redirects.some((r) => r.source === '/en' || r.source === '/en/'),
    redirects.filter((r) => r.source === '/en' || r.source === '/en/').map((r) => r.source).join(' '),
  );
  check(
    'nothing redirects to /en/ai-agents',
    !redirects.some((r) => String(r.destination).startsWith('/en/ai-agents')),
    redirects.filter((r) => String(r.destination).startsWith('/en/ai-agents')).map((r) => r.destination).join(' '),
  );
  check(
    'no self-redirect for /en/ai-agents',
    !redirects.some((r) => r.source === '/en/ai-agents' || r.source === '/en/ai-agents/'),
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
  // Вход остаётся историческим (/ru/agents), а цель — новый канон /ai-agents:
// алиас локали не должен вести через удалённый /agents (он сам отдаёт 301).
check('proxy redirects /ru/agents', proxyCode.includes('/ru/agents') && proxyCode.includes('/ai-agents'));
  // Ищем именно редирект на /en: сам по себе литерал '/en' в proxy.ts —
  // это определение локали (`pathname === '/en'`), а не правило редиректа.
  // Раньше проверка запрещала любую строку '/en' в файле и падала на этом
  // месте, хотя /en никуда не редиректится.
  const enRedirectLines = proxyCode
    .split('\n')
    .filter((line) => /redirect/i.test(line) && /['"]\/en\/?['"]/.test(line));
  check(
    'proxy no longer redirects /en to /en/ai-agents',
    !proxyCode.includes('/en/ai-agents') && enRedirectLines.length === 0,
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

/* -------- реструктуризация URL 2026-11-05 (positioningRedirects) ---------- */

// Новое позиционирование: «Agent OS» и «AI-агенты для бизнеса». Сегментные
// префиксы (/mid-market/*) и старые имена продуктов (/lead-gen, /solutions,
// /agentic) ушли, поэтому каждый старый адрес обязан отдавать 301, иначе
// закладки, внешние ссылки и сниппеты в поиске попадут в 404.
//
// Проверяем три вещи, которые ломаются незаметно:
//   1) сами правила и их 301 (statusCode),      2) обе формы пути (со слэшем и
//   без — из-за trailingSlash: true),           3) что EN-адрес не уводит на
//   русскую страницу и что правила подключены в next.config.
const positioningConfigSrc = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8');
const positioned = positioningRedirects();
const positionedBySource = new Map(positioned.map((r) => [r.source, r]));

const expectMoved = (source: string, destination: string) => {
  const rule = positionedBySource.get(source);
  check(`positioning: ${source} exists`, Boolean(rule));
  if (!rule) return;
  check(`positioning: ${source} → ${destination}`, rule.destination === destination, String(rule.destination));
  const status = rule.statusCode ?? (rule.permanent ? 308 : 307);
  check(`positioning: ${source} is 301`, status === 301, String(status));
};

// Шаг 7: полный каталог переехал с главной на `/agents`, поэтому старый
// `/marketplace` ведёт в каталог. Голые `/agents` и `/en/agents` — настоящие
// роуты (app/agents/page.tsx и app/en/agents/page.tsx) и редиректить их
// нельзя: next.config проверяет redirects раньше файловой системы, и правило
// перехватило бы страницу.
expectMoved('/marketplace', '/agents/');
expectMoved('/marketplace/', '/agents/');
expectMoved('/en/marketplace', '/en/agents/');
expectMoved('/en/marketplace/', '/en/agents/');

check(
  'no redirect swallows the /agents catalog page',
  !positionedBySource.has('/agents') &&
    !positionedBySource.has('/agents/') &&
    !positionedBySource.has('/en/agents') &&
    !positionedBySource.has('/en/agents/') &&
    !positionedBySource.has('/agents/:path*') &&
    !positionedBySource.has('/en/agents/:path*'),
  positioned
    .filter((r) => ['/agents', '/agents/', '/en/agents', '/en/agents/'].includes(String(r.source)))
    .map((r) => r.source)
    .join(' '),
);

expectMoved('/agents/work/:path*', '/ai-agents/work/:path*');
expectMoved('/agents/pipeline', '/ai-agents/pipeline/');
expectMoved('/en/agents/work/:path*', '/en/ai-agents/work/:path*');
expectMoved('/ka/agents', '/ka/ai-agents/');
expectMoved('/agentic', '/ai-agents/clinics-hotels/');
expectMoved('/en/agentic', '/en/ai-agents/clinics-hotels/');
expectMoved('/mid-market/growth-ai-team', '/revenue-engine/');
expectMoved('/mid-market/customer-ai-team', '/omnichannel-ai/');
expectMoved('/en/mid-market/growth-ai-team', '/en/revenue-engine/');
expectMoved('/lead-gen', '/ai-search/');
expectMoved('/en/lead-gen', '/en/ai-search/');
expectMoved('/solutions', '/for-small-business/');
expectMoved('/en/solutions', '/en/for-small-business/');

check(
  'positioning rules cover no chained redirects',
  // Цепочка «старый → промежуточный → финальный» тратит лишний хоп и вес
  // ссылки. Ни одна цель не должна сама быть источником.
  positioned.every((rule) => !positionedBySource.has(String(rule.destination).replace(/\/$/, ''))),
  positioned
    .filter((rule) => positionedBySource.has(String(rule.destination).replace(/\/$/, '')))
    .map((rule) => rule.source)
    .join(' '),
);
check(
  'positioning keeps every EN source on an EN destination',
  positioned.every(
    (rule) => !String(rule.source).startsWith('/en/') || String(rule.destination).startsWith('/en/'),
  ),
  positioned
    .filter((rule) => String(rule.source).startsWith('/en/') && !String(rule.destination).startsWith('/en/'))
    .map((rule) => rule.source)
    .join(' '),
);
check(
  'next.config wires positioningRedirects',
  positioningConfigSrc.includes('positioningRedirects') &&
    positioningConfigSrc.indexOf('...positioningRedirects()') < positioningConfigSrc.indexOf('...agentsRedirects()'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
