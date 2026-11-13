// Фильтры каталога агентов: поиск по name/slug/description и статусы.
//
// Тест чистый: DOM и Supabase не нужны. Он фиксирует договорённости, которые
// иначе видны только в разметке панели:
//   • поиск сравнивает три поля и не зависит от регистра и пробелов;
//   • «Активные» и «В разработке» — это жизненный цикл (заглушка или роль);
//   • «Свободен» и «Занят» — это `status` прогона;
//   • «Daily» и «As needed» — человекочитаемый `frequency`, а не enum.
import { matchesAgentSearch, matchesAgentStatus, matchesAgentTrigger } from '../lib/agents/filters.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const searchable = {
  name: 'AEO-Аудитор',
  slug: 'aeo-auditor',
  description: 'Проверяет, найдут ли сайт answer engine: JSON-LD, robots, sitemap.',
};

try {
  /* ------------------------------- поиск ---------------------------------- */

  check('empty query matches everything', matchesAgentSearch(searchable, ''));
  check('whitespace-only query matches everything', matchesAgentSearch(searchable, '   '));
  check('search finds the name', matchesAgentSearch(searchable, 'аудитор'));
  check('search is case-insensitive in the name', matchesAgentSearch(searchable, 'AEO-АУД'));
  check('search finds the slug', matchesAgentSearch(searchable, 'aeo-auditor'));
  check('search finds the description', matchesAgentSearch(searchable, 'JSON-LD'));
  check('search trims the query', matchesAgentSearch(searchable, '  sitemap  '));
  check('search misses a foreign word', !matchesAgentSearch(searchable, 'финансовый'));

  /* ------------------------------ статусы --------------------------------- */

  const working = { slug: 'aeo-auditor', status: 'idle' as const };
  const running = { slug: 'seo-auditor', status: 'running' as const };
  const stub = { slug: 'eval-agent', status: 'idle' as const };

  check('active means a role with a runtime', matchesAgentStatus(working, 'active'));
  check('active excludes stubs', !matchesAgentStatus(stub, 'active'));
  check('development means a stub', matchesAgentStatus(stub, 'development'));
  check('development excludes working roles', !matchesAgentStatus(working, 'development'));
  check('free means not running', matchesAgentStatus(working, 'free') && matchesAgentStatus(stub, 'free'));
  check('free excludes a running agent', !matchesAgentStatus(running, 'free'));
  check('busy means running', matchesAgentStatus(running, 'busy'));
  check('busy excludes an idle agent', !matchesAgentStatus(working, 'busy'));

  /* ------------------------------ триггеры -------------------------------- */

  check('daily matches exactly Daily', matchesAgentTrigger({ frequency: 'Daily' }, 'daily'));
  check('daily is case-insensitive and trimmed', matchesAgentTrigger({ frequency: ' daily ' }, 'daily'));
  check('daily does not match As needed', !matchesAgentTrigger({ frequency: 'As needed' }, 'daily'));
  check('as-needed matches As needed', matchesAgentTrigger({ frequency: 'As needed' }, 'as-needed'));
  check('as-needed matches the dashed spelling', matchesAgentTrigger({ frequency: 'as-needed' }, 'as-needed'));
  check('as-needed is case-insensitive', matchesAgentTrigger({ frequency: 'AS NEEDED' }, 'as-needed'));
  check('as-needed does not match Weekly', !matchesAgentTrigger({ frequency: 'Weekly' }, 'as-needed'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
