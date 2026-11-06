// «Стратегия» (админка): пять фаз, паритет RU/EN и последняя — Agent Marketplace.
//
// Тест статический, как promptbooks/admin-metrics: в Node нет ни DOM, ни Next.
// Он ловит то, что не видно в диффе глазами:
//   • PHASES и объединение RoadmapPhaseId разъехались (в массиве фаза есть,
//     в типах — нет, или наоборот);
//   • в одной из локалей нет текста фазы — на /admin/roadmap пустой заголовок;
//   • рельса таймлайна и отступы завязаны на «четыре», а не на длину массива,
//     поэтому пятая карточка повисает без линии;
//   • в метаданных страницы и в описании вкладки остались «четыре фазы».
import { readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  const src = read('components/admin/roadmap.tsx');
  const page = read('app/admin/(panel)/roadmap/page.tsx');
  const ru = adminMessages('ru');
  const en = adminMessages('en');

  /* -------------------------- массив и типы фаз --------------------------- */

  // `id: '...'` в PHASES; в типе объединение записано как `type X = 'a' | 'b'`.
  const ids = [...src.matchAll(/\bid: '([a-zA-Z]+)',/g)].map((match) => match[1]);
  const unionLine = src.match(/type RoadmapPhaseId = ([^;]+);/)?.[1] ?? '';
  const unionIds = [...unionLine.matchAll(/'([a-zA-Z]+)'/g)].map((match) => match[1]);

  check('PHASES has five phases', ids.length === 5, ids.join(','));
  check('Agent Marketplace closes the timeline', ids.at(-1) === 'marketplace', ids.join(','));
  check(
    'PHASES and RoadmapPhaseId stay in sync',
    unionIds.length === ids.length && unionIds.every((id, index) => id === ids[index]),
    `${unionIds.join(',')} vs ${ids.join(',')}`,
  );

  /* --------------------------- паритет локалей ---------------------------- */

  const phases = (lang: 'ru' | 'en') => adminMessages(lang).roadmap.phases;
  check(
    'both locales define every phase',
    ids.every((id) => {
      const copy = (phases('ru') as Record<string, { title?: string }>)[id];
      return Boolean(copy && copy.title);
    }) &&
      ids.every((id) => {
        const copy = (phases('en') as Record<string, { title?: string }>)[id];
        return Boolean(copy && copy.title);
      }),
  );

  const marketplaceRu = phases('ru').marketplace;
  const marketplaceEn = phases('en').marketplace;
  check(
    'RU card is titled Agent Marketplace',
    marketplaceRu.title === 'Agent Marketplace',
    marketplaceRu.title,
  );
  check(
    'RU card is a vision/icebox hypothesis',
    marketplaceRu.status === 'Vision' && marketplaceRu.badge === 'Icebox',
    `${marketplaceRu.status}/${marketplaceRu.badge}`,
  );
  check(
    'RU card carries the roadmap description verbatim',
    marketplaceRu.body ===
      'Платформа, где клиенты подключают готовых AI-агентов через API/MCP и платят подписку. Переход от агентства к масштабируемой платформе.',
  );
  check('EN card is translated, not copied', marketplaceEn.body.length > 0 && marketplaceEn.body !== marketplaceRu.body);

  /* ------------------------- таймлайн любой длины ------------------------- */

  check('last phase is computed from the array, not hardcoded', src.includes('index === PHASES.length - 1'));
  check('first phase owns the top of the rail', src.includes("index === 0"));
  check('rail opens below the first dot', src.includes('top-[17px] bottom-0'));
  check('rail stops at the last dot', src.includes('top-0 h-[9px]'));
  check('spacing between cards is keyed off isLast', src.includes("!isLast && 'mb-4'"));

  /* ------------------------------ документ ------------------------------ */

  check(
    'marketplace card links to the roadmap doc',
    src.includes("docHref: '/admin/docs#01-product/ROADMAP'"),
  );
  check(
    'roadmap doc has the Phase 5 section',
    read('docs/01-product/ROADMAP.md').includes('## Фаза 5: Agent Marketplace (Vision)'),
  );

  /* ------------------------- тексты вокруг страницы ----------------------- */

  check(
    'tab description says five phases',
    ru.shell.tabs.roadmap.description.includes('Пять фаз') &&
      ru.shell.tabs.roadmap.description.includes('Agent Marketplace'),
    ru.shell.tabs.roadmap.description,
  );
  check(
    'EN tab description says five phases',
    en.shell.tabs.roadmap.description.includes('Five phases') &&
      en.shell.tabs.roadmap.description.includes('Agent Marketplace'),
    en.shell.tabs.roadmap.description,
  );
  check(
    'no stale "four phases" copy survives',
    !/Четыре фазы|четыре фазы|Four phases|four phases/i.test(
      [ru.roadmap.subtitle, en.roadmap.subtitle, ru.shell.tabs.roadmap.description, en.shell.tabs.roadmap.description, page].join('\n'),
    ),
  );
  check(
    'page metadata counts five phases',
    page.includes('Пять фаз') && page.includes('Agent Marketplace'),
  );

  /* --------------------------------- гейт ---------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check(
    'roadmap test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/admin-roadmap.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
