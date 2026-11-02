// «Бэклог» (админка): read-only-вкладка с `docs/01-product/ROADMAP.md`.
//
// Тест статический, как admin-roadmap и notifications: в Node нет ни DOM, ни
// Next. Он ловит то, что не видно в диффе глазами:
//   • роут потерял `isAdminRequest` — внутренний roadmap стал публичным;
//   • роут начал читать путь/источник из query или тела — path traversal;
//   • вкладка объявлена в типах, но забыта в TABS или в разметке tabpanel;
//   • панель вставляет markdown как HTML, минуя экранирующий `markdownToHtml`;
//   • в одной из локалей нет строк — на /admin пустой заголовок вкладки;
//   • тест не подключён к `npm test` и не защищает от регрессий в CI.
import { readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';
import { markdownToHtml } from '../lib/markdown.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  const route = read('app/api/admin/backlog/route.ts');
  const panel = read('components/admin/backlog-panel.tsx');
  const dashboard = read('components/admin/admin-dashboard.tsx');
  const client = read('lib/admin/client.ts');
  const roadmap = read('docs/01-product/ROADMAP.md');
  const ru = adminMessages('ru');
  const en = adminMessages('en');

  /* ------------------------------- роут ---------------------------------- */

  check('route is guarded by the admin cookie', route.includes('isAdminRequest'));
  check(
    'the guard runs before the file is read',
    route.indexOf('isAdminRequest(request)') !== -1 &&
      route.indexOf('isAdminRequest(request)') < route.indexOf('readFileSync(ROADMAP_PATH'),
  );
  check('route reads the roadmap markdown', route.includes("'ROADMAP.md'"));
  check(
    'the roadmap path is fixed and lives under docs/',
    route.includes("join(process.cwd(), 'docs', '01-product', 'ROADMAP.md')"),
  );
  check(
    'no user input reaches the file path',
    !route.includes('searchParams') &&
      !route.includes('request.json') &&
      !route.includes('request.nextUrl'),
  );
  check('route is dynamic, not build-time static', route.includes("dynamic = 'force-dynamic'"));
  check('route runs on the nodejs runtime', route.includes("runtime = 'nodejs'"));
  check('responses are not cached', route.includes("cache-control', 'no-store'"));
  check('unauthorized requests get a 401', route.includes('status: 401'));

  /* ------------------------------- панель -------------------------------- */

  check('panel renders with the shared markdown renderer', panel.includes('markdownToHtml'));
  check(
    'markdown is escaped before being injected as HTML',
    panel.includes('dangerouslySetInnerHTML={{ __html: markdownToHtml(markdown) }}'),
  );
  check('panel fetches the guarded route through the client layer', panel.includes('fetchAdminBacklog'));
  check('panel only loads when the tab is opened', panel.includes('if (!active || loadedRef.current) return'));
  check('panel has a labelled region', panel.includes('aria-labelledby="admin-heading-backlog"'));
  check(
    'panel has loading, error and empty states',
    panel.includes('copy.loading') && panel.includes('copy.empty') && panel.includes('copy.unavailable'),
  );
  check(
    'panel uses agentos tokens and no raw hex',
    panel.includes('agentos-card') && panel.includes('agentos-line') && !/#[0-9a-fA-F]{3,8}/.test(panel),
  );

  /* ------------------------------- словарь ------------------------------- */

  check('backlog is a real admin tab key', 'backlog' in ru.shell.tabs && 'backlog' in en.shell.tabs);
  check(
    'tab copy is complete in both languages',
    Boolean(
      ru.shell.tabs.backlog.label &&
        ru.shell.tabs.backlog.title &&
        ru.shell.tabs.backlog.description &&
        en.shell.tabs.backlog.label &&
        en.shell.tabs.backlog.title &&
        en.shell.tabs.backlog.description,
    ),
  );
  check(
    'tab label is localized, not copied',
    ru.shell.tabs.backlog.label !== en.shell.tabs.backlog.label,
    `${ru.shell.tabs.backlog.label}/${en.shell.tabs.backlog.label}`,
  );
  check(
    'panel copy is complete in both languages',
    Boolean(
      ru.backlog.heading &&
        ru.backlog.subtitle &&
        ru.backlog.loading &&
        ru.backlog.empty &&
        ru.backlog.unavailable &&
        en.backlog.heading &&
        en.backlog.subtitle &&
        en.backlog.loading &&
        en.backlog.empty &&
        en.backlog.unavailable,
    ),
  );
  check(
    'an error is not rendered as an empty backlog',
    panel.includes(') : error ? null : ('),
  );

  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  check(
    'button labels stay within two words',
    [ru.common.refresh, ru.common.retry, en.common.refresh, en.common.retry].every(twoWords),
    [ru.common.refresh, ru.common.retry, en.common.refresh, en.common.retry].join(', '),
  );

  /* ------------------------------- админка ------------------------------- */

  const unionLine = dashboard.match(/export type AdminTabId =([\s\S]*?);/)?.[1] ?? '';
  check("the tab id is part of AdminTabId", unionLine.includes("'backlog'"));

  const tabsStart = dashboard.indexOf('const TABS: TabDefinition[] = [');
  const tabsBlock = dashboard.slice(tabsStart, dashboard.indexOf('];', tabsStart));
  check(
    'the tab is wired into TABS with the ListTodo icon',
    tabsBlock.includes("{ id: 'backlog', icon: ListTodo }"),
  );
  check(
    'the tab sits next to Strategy',
    tabsBlock.indexOf("id: 'roadmap'") < tabsBlock.indexOf("id: 'backlog'") &&
      tabsBlock.indexOf("id: 'backlog'") < tabsBlock.indexOf("id: 'blog'"),
  );
  check(
    'the panel is mounted as its own tabpanel',
    dashboard.includes('id="admin-panel-backlog"') &&
      dashboard.includes('<BacklogPanel active={activeTab === \'backlog\'} />'),
  );
  check(
    'the panel is not mounted on other tabs',
    dashboard.includes("hidden={activeTab !== 'backlog'}"),
  );

  /* ------------------------------- клиент -------------------------------- */

  check(
    'client helper calls the guarded backlog route',
    client.includes('export async function fetchAdminBacklog') && client.includes("'/backlog'"),
  );

  /* ------------------------------- документ ------------------------------ */

  const roadmapHtml = markdownToHtml(roadmap);
  check(
    'the heading of the roadmap doc is stripped in favour of the tab heading',
    !roadmapHtml.includes('>Roadmap `mono.`<') && roadmapHtml.includes('<h2'),
  );
  check(
    'the roadmap renders headings and links, not raw HTML',
    roadmapHtml.includes('<h2') && !/<script/i.test(roadmapHtml),
  );
  check('the roadmap doc still exists and has content', roadmap.length > 1000);

  /* --------------------------------- гейт --------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check(
    'backlog test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/admin-backlog.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
