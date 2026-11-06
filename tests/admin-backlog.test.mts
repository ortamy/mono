// «Бэклог» (админка): маршрут, API, master–detail, фильтры и источник.
//
// Тест статический, как admin-roadmap: в Node нет DOM и Next. Он ловит то,
// что не видно в диффе:
//   • `/admin/backlog` не заведён в TAB_FROM_PATH/AdminGate/tabPath;
//   • API вернул старую форму без `items`/`meta`;
//   • источник съехал с BACKLOG.md на ROADMAP.md;
//   • панель снова рендерит весь markdown вместо списка и детали;
//   • `bodyHtml` вставлен без серверного экранирования;
//   • фильтры/URL потерялись при рефакторинге;
//   • в одной из локалей нет новых строк;
//   • тесты не подключены к `npm test`.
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
  const route = read('app/api/admin/backlog/route.ts');
  const server = read('lib/backlog/server.ts');
  const data = read('data/backlog.ts');
  const panel = read('components/admin/backlog-panel.tsx');
  const detail = read('components/admin/backlog/backlog-detail.tsx');
  const ui = read('components/admin/backlog/backlog-ui.ts');
  const page = read('app/admin/(panel)/backlog/page.tsx');
  const dashboard = read('components/admin/admin-dashboard.tsx');
  const gate = read('components/admin/admin-gate.tsx');
  const client = read('lib/admin/client.ts');
  const source = read('docs/01-product/BACKLOG.md');
  const ru = adminMessages('ru');
  const en = adminMessages('en');

  /* ------------------------------- роут ---------------------------------- */

  check('route is guarded by the admin cookie', route.includes('isAdminRequest'));
  check(
    'the guard runs before the backlog is built',
    route.indexOf('isAdminRequest(request)') !== -1 &&
      route.indexOf('isAdminRequest(request)') < route.indexOf('getBacklog()'),
  );
  check('route delegates to the server builder', route.includes('getBacklog'));
  check('route returns items and meta', route.includes('...backlog'));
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

  /* ------------------------------- источник ------------------------------- */

  check('source path is fixed and lives under docs/', data.includes("'docs/01-product/BACKLOG.md'"));
  check('server joins the project root with the fixed path', server.includes('process.cwd()') && server.includes('BACKLOG_SOURCE'));
  check('source document exists', source.length > 1000);
  check('source has the H1 header', source.startsWith('# Бэклог'));
  check('source still has Voice', source.includes('Голосовой AI-администратор'));
  check('source still has Phase 2', source.includes('HR Hunter — боевой пайплайн (Phase 2)'));
  check('source still has AEO', source.includes('AEO-агент'));
  check('data index has AEO', data.includes("id: 'aeo-agent'"));
  check('data index splits Voice', data.includes("id: 'voice-ai-launch'") && data.includes("id: 'voice-ai-pilot'"));

  /* ------------------------------ страница -------------------------------- */

  check('dedicated page renders the backlog tab', page.includes('initialTab="backlog"'));
  check('page is noindex', page.includes('index: false'));
  check('page has a localized title', page.includes("title: 'Бэклог'"));
  check(
    'dashboard knows the dedicated path',
    dashboard.includes("'/admin/backlog': 'backlog'") &&
      dashboard.includes("if (tab === 'backlog') return '/admin/backlog/';") &&
      dashboard.includes("path.startsWith('/admin/backlog')"),
  );
  check('gate returns to the backlog after login', gate.includes("pathname?.startsWith('/admin/backlog')"));

  /* ------------------------------- панель -------------------------------- */

  check('panel fetches the guarded route through the client layer', panel.includes('fetchAdminBacklog'));
  check('panel only loads when the tab is opened', panel.includes("if (!active || loadedRef.current) return"));
  check('panel has a labelled region', panel.includes('aria-labelledby="admin-heading-backlog"'));
  check('panel delegates detail to its component', panel.includes('BacklogDetail') && panel.includes('BacklogDetailDialog'));
  check('panel uses pure filters', panel.includes('filterItems') && panel.includes('countByStatus') && panel.includes('countByTag'));
  check('panel uses URL state', panel.includes('parseSearch') && panel.includes('serializeSearch'));
  check('panel has loading, error and empty states', panel.includes('loading') && panel.includes('error') && panel.includes('items.length === 0'));
  check('panel has a no-results state', panel.includes('filtered.length === 0') && panel.includes('copy.states.noResults'));
  check('panel points to the docs reader', panel.includes('/admin/docs#01-product/BACKLOG'));
  check('panel does not render whole markdown anymore', !panel.includes('markdownToHtml') && !panel.includes('dangerouslySetInnerHTML'));
  check('panel uses agentos tokens and no raw hex', panel.includes('agentos-card') && panel.includes('agentos-line') && !/#[0-9a-fA-F]{3,8}/.test(panel));
  check('panel has a desktop split', panel.includes('xl:grid-cols-[minmax(320px,360px)_minmax(0,1fr)]'));

  /* ------------------------------- деталь -------------------------------- */

  check(
    'detail injects only server-rendered bodyHtml',
    detail.includes('dangerouslySetInnerHTML={{ __html: item.bodyHtml }}') && detail.includes('bodyHtml собран на сервере'),
  );
  check('detail links to the source document', detail.includes('item.sourceHref'));
  check('detail has copy-link and source actions', detail.includes('CopyLinkButton') && detail.includes('copy.detail.source'));
  check('detail uses a dialog on small screens', detail.includes('@radix-ui/react-dialog') && detail.includes('Dialog.Title'));
  check('detail uses agentos tokens and no raw hex', detail.includes('agentos-card') && !/#[0-9a-fA-F]{3,8}/.test(detail));

  /* -------------------------------- фильтры -------------------------------- */

  check('ui keeps an explicit status order', ui.includes("['in_progress', 'todo', 'done', 'icebox']"));
  check('ui keeps a tag vocabulary', ui.includes("'aeo'") && ui.includes("'marketplace'") && ui.includes("'frontend'"));
  check('ui filters by query, status, type and tags', ui.includes('filterItems') && ui.includes('countByStatus') && ui.includes('countByTag'));
  check('ui parses and serializes the URL', ui.includes('parseSearch') && ui.includes('serializeSearch'));
  check('ui is pure (no React)', !ui.includes("from 'react'"));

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
    'tab description points to BACKLOG.md in both languages',
    ru.shell.tabs.backlog.description.includes('BACKLOG.md') &&
      en.shell.tabs.backlog.description.includes('BACKLOG.md'),
  );
  check(
    'panel copy is complete in both languages',
    Boolean(
      ru.backlog.heading &&
        ru.backlog.subtitle &&
        ru.backlog.loading &&
        ru.backlog.empty &&
        ru.backlog.unavailable &&
        ru.backlog.searchPlaceholder &&
        ru.backlog.searchLabel &&
        ru.backlog.clearSearch &&
        ru.backlog.resultCount &&
        ru.backlog.warning &&
        en.backlog.heading &&
        en.backlog.subtitle &&
        en.backlog.loading &&
        en.backlog.empty &&
        en.backlog.unavailable &&
        en.backlog.searchPlaceholder &&
        en.backlog.searchLabel &&
        en.backlog.clearSearch &&
        en.backlog.resultCount &&
        en.backlog.warning,
    ),
  );
  check(
    'both locales define every status',
    Object.keys(ru.backlog.status).length === 4 &&
      Object.keys(en.backlog.status).length === 4 &&
      Object.values(ru.backlog.status).every(Boolean) &&
      Object.values(en.backlog.status).every(Boolean),
  );
  check(
    'both locales define every type',
    Object.keys(ru.backlog.type).length === 5 &&
      Object.keys(en.backlog.type).length === 5 &&
      Object.values(ru.backlog.type).every(Boolean) &&
      Object.values(en.backlog.type).every(Boolean),
  );
  check(
    'both locales define every tag',
    Object.keys(ru.backlog.tags).length === 11 &&
      Object.keys(en.backlog.tags).length === 11 &&
      Object.values(ru.backlog.tags).every(Boolean) &&
      Object.values(en.backlog.tags).every(Boolean),
  );
  check(
    'detail and states copy is complete',
    Boolean(
      ru.backlog.detail.selectItem &&
        ru.backlog.detail.source &&
        ru.backlog.detail.copyLink &&
        ru.backlog.detail.copied &&
        ru.backlog.detail.close &&
        ru.backlog.detail.back &&
        ru.backlog.states.noResults &&
        ru.backlog.states.reset &&
        ru.backlog.states.errorTitle &&
        en.backlog.detail.selectItem &&
        en.backlog.detail.source &&
        en.backlog.detail.copyLink &&
        en.backlog.detail.copied &&
        en.backlog.detail.close &&
        en.backlog.detail.back &&
        en.backlog.states.noResults &&
        en.backlog.states.reset &&
        en.backlog.states.errorTitle,
    ),
  );
  check('an error is not rendered as an empty backlog', panel.includes(') : error ? (') || panel.includes('error ?'));

  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  check(
    'button labels stay within two words',
    [
      ru.common.refresh,
      ru.common.retry,
      ru.backlog.states.reset,
      ru.backlog.detail.source,
      ru.backlog.detail.copyLink,
      ru.backlog.detail.close,
      ru.backlog.detail.back,
      en.common.refresh,
      en.common.retry,
      en.backlog.states.reset,
      en.backlog.detail.source,
      en.backlog.detail.copyLink,
      en.backlog.detail.close,
      en.backlog.detail.back,
    ].every(twoWords),
  );

  /* ------------------------------- админка -------------------------------- */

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

  /* ------------------------------- клиент --------------------------------- */

  check(
    'client helper calls the guarded backlog route',
    client.includes('export async function fetchAdminBacklog') && client.includes("'/backlog'"),
  );
  check(
    'client contract carries items and meta',
    client.includes('items: BacklogItemView[]') && client.includes('meta: BacklogMeta'),
  );

  /* --------------------------------- гейт --------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check(
    'backlog test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/admin-backlog.test.mts'),
  );
  check(
    'backlog parser test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/backlog-parse.test.mts'),
  );
  check(
    'backlog ui test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/backlog-ui.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
