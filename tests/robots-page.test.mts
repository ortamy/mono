// Пульт /robots: данные, дерево, лента и то, что страница остаётся статической.
import { existsSync, readFileSync } from 'node:fs';
import {
  actionCount,
  activityByHour,
  AGENTS,
  childrenOf,
  errorCount,
  formatHours,
  HOURS_PER_ACTION,
  LOGS,
  LOG_STATS,
  ROOT_AGENT,
  savedHours,
} from '../lib/robots-log.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  // --- Данные ---------------------------------------------------------------
  check('data/robots-log.json exists', existsSync(new URL('../data/robots-log.json', import.meta.url)));

  const raw = JSON.parse(read('data/robots-log.json')) as {
    agents: { id: string; name: string; role: string; parent: string | null }[];
    logs: { time: string; agent: string; action: string; status: string }[];
  };

  check('4-5 agents in the file', raw.agents.length >= 4 && raw.agents.length <= 5, String(raw.agents.length));
  check('10-15 log lines in the file', raw.logs.length >= 10 && raw.logs.length <= 15, String(raw.logs.length));
  check(
    'every agent has id, name, role',
    raw.agents.every((a) => Boolean(a.id && a.name && a.role)),
  );
  check(
    'every log line has time, agent, action, status',
    raw.logs.every((l) => Boolean(l.time && l.agent && l.action && l.status)),
  );
  check(
    'status is only ok | error',
    raw.logs.every((l) => l.status === 'ok' || l.status === 'error'),
  );

  // --- Дерево ---------------------------------------------------------------
  check('exactly one root', AGENTS.filter((a) => a.parent === null).length === 1);
  check('root is supervisor', ROOT_AGENT.id === 'supervisor', ROOT_AGENT.id);

  const ids = new Set(AGENTS.map((a) => a.id));
  check(
    'every parent exists',
    AGENTS.every((a) => a.parent === null || ids.has(a.parent)),
  );
  check('ids are unique', ids.size === AGENTS.length);
  check('no self-parent', AGENTS.every((a) => a.parent !== a.id));

  // Корень не должен оказаться внутри своего же поддерева — иначе рекурсия
  // разметки уйдёт в бесконечность на этапе сборки.
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return childrenOf(id).every((kid) => walk(kid.id));
  };
  check('tree is acyclic and fully reachable', walk(ROOT_AGENT.id) && seen.size === AGENTS.length);

  // По ТЗ под supervisor идут ровно coder, reviewer, tester, api.
  const kidIds = childrenOf('supervisor').map((a) => a.id).sort();
  check('supervisor has coder, reviewer, tester, api', kidIds.join(',') === 'api,coder,reviewer,tester', kidIds.join(','));

  // --- Лента ----------------------------------------------------------------
  check('logs reference known agents', raw.logs.every((l) => ids.has(l.agent)));
  check('all logs survive normalization', LOGS.length === raw.logs.length, `${LOGS.length}/${raw.logs.length}`);
  check('feed is newest-first', LOGS.every((l, i) => i === 0 || LOGS[i - 1].time >= l.time), LOGS[0]?.time);
  check('time looks like HH:MM', LOGS.every((l) => /^\d{2}:\d{2}$/.test(l.time)));
  check('both ok and error are present', LOGS.some((l) => l.status === 'ok') && LOGS.some((l) => l.status === 'error'));

  check('LOG_STATS counts agents', LOG_STATS.agents === AGENTS.length);
  check('LOG_STATS counts actions', LOG_STATS.actions === LOGS.length);
  check('LOG_STATS counts errors', LOG_STATS.errors === LOGS.filter((l) => l.status === 'error').length);
  check('actionCount sums to the feed length', AGENTS.reduce((n, a) => n + actionCount(a.id), 0) === LOGS.length);
  check('errorCount matches the feed', AGENTS.reduce((n, a) => n + errorCount(a.id), 0) === LOG_STATS.errors);

  // --- Страница -------------------------------------------------------------
  check('app/robots/page.tsx exists', existsSync(new URL('../app/robots/page.tsx', import.meta.url)));

  const page = read('app/robots/page.tsx');
  check('page has its own metadata', page.includes('export const metadata'));
  check('page is noindex', /index:\s*false/.test(page));
  check('page does not declare a client boundary', !page.includes("'use client'"));
  check('page has the refresh control', page.includes('RefreshButton'));
  check('page renders the interactive dashboard', page.includes('RobotsDashboard'));
  check('page uses the agentos palette', page.includes('bg-agentos-bg') && page.includes('font-agentos'));
  check('page has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(page));

  // --- Дашборд --------------------------------------------------------------
  const dashboard = read('components/robots/robots-dashboard.tsx');
  check('dashboard is a client component', dashboard.includes("'use client'"));
  check('dashboard keeps the tree and the feed side by side', dashboard.includes('AgentsTree') && dashboard.includes('LogsFeed'));
  check('dashboard tracks the selected agent', dashboard.includes('selectedAgentId'));
  check('dashboard has the errors-only switch', dashboard.includes('errorsOnly'));
  check('dashboard appends mock launches to the feed', dashboard.includes('launched') && dashboard.includes('задача запущена'));
  check('dashboard counts saved hours', dashboard.includes('savedHours') && dashboard.includes('Сэкономлено времени'));
  check('dashboard has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(dashboard));

  const tree = read('components/robots/agents-tree.tsx');
  check('tree draws connectors with border/pixel lines', /h-px|w-px/.test(tree));
  check('tree uses lucide icons', tree.includes("from 'lucide-react'"));
  check('tree cards are clickable', tree.includes('onSelect') && tree.includes('aria-pressed'));
  check('tree has a run button per agent', tree.includes('Запустить') && tree.includes('onRun'));
  check('tree has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(tree));

  const feed = read('components/robots/logs-feed.tsx');
  check('feed renders time, agent, action, status', ['entry.time', 'entry.agent', 'entry.action', 'status.label'].every((t) => feed.includes(t)));
  check('feed filters by agent', feed.includes('selectedAgent.id'));
  check('feed filters by status', feed.includes("entry.status === 'error'"));
  check('feed has the errors-only toggle', feed.includes('Показать только сбои') && feed.includes('aria-pressed'));
  check(
    'feed draws the sparkline as inline svg',
    feed.includes('<svg') && feed.includes('activityByHour') && feed.includes('role="img"'),
  );
  check('feed has an empty state', feed.includes('EmptyState'));
  check('feed has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(feed));

  const dialog = read('components/robots/run-task-dialog.tsx');
  check('run dialog asks for a task', dialog.includes('<textarea') && dialog.includes('Задача'));
  check('run dialog is a client component', dialog.includes("'use client'"));
  check('run dialog is accessible', dialog.includes('Dialog.Title') && dialog.includes('Dialog.Description'));
  check('run dialog has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(dialog));

  const refresh = read('components/robots/refresh-button.tsx');
  check('refresh reloads the page', refresh.includes('location.reload'));

  // --- Спарклайн и экономия ------------------------------------------------
  const buckets = activityByHour(LOGS);
  check('hour buckets cover the feed', buckets.reduce((n, b) => n + b.count, 0) === LOGS.length, String(buckets.length));
  check('hour buckets are contiguous', buckets.every((b, i) => i === 0 || b.hour === buckets[i - 1].hour + 1));
  check('hour labels look like HH:00', buckets.every((b) => /^\d{2}:00$/.test(b.label)));
  check('busiest hour matches the raw data', (() => {
    const raw = new Map<string, number>();
    for (const entry of LOGS) raw.set(entry.time.slice(0, 2), (raw.get(entry.time.slice(0, 2)) ?? 0) + 1);
    const peak = Math.max(...buckets.map((b) => b.count));
    return peak === Math.max(...raw.values());
  })());

  check('HOURS_PER_ACTION is a quarter hour', HOURS_PER_ACTION === 0.25);
  check('savedHours multiplies actions by a quarter hour', savedHours(15) === 3.75 && savedHours(48) === 12);
  check('formatHours uses a comma and drops zeros', formatHours(3.75) === '3,75 ч' && formatHours(4) === '4 ч');
  check('saved time for the feed is 3,75 ч', formatHours(savedHours(LOGS.length)) === '3,75 ч');

  // --- SEO ------------------------------------------------------------------
  const robots = read('app/robots.ts');
  // Правило Disallow: /robots зацепило бы сам /robots.txt по префиксу.
  check('robots.txt does not disallow /robots', !/['"]\/robots['"]/.test(robots));

  const sitemap = read('app/sitemap.ts');
  check('sitemap does not list /robots', !sitemap.includes("canonicalPageUrl('/robots')"));
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
