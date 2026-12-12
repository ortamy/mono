// P1: вкладка «Графы» (конструктор Execution Graph) реально подключена к админке,
// а словари есть на обоих языках. Статический тест ловит классический пропуск:
// тип и TABS обновлены, а панель/маршрут/копирайт забыты.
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
  const dashboard = read('components/admin/admin-dashboard.tsx');
  const tabKey = read('lib/admin-i18n.ts');
  const pipelinesI18n = read('lib/admin-pipelines-i18n.ts');
  const page = read('app/admin/(panel)/pipelines/page.tsx');
  const panel = read('components/admin/pipelines/pipelines-panel.tsx');
  const editor = read('components/admin/pipelines/graph-editor.tsx');

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check(
    'pipelines is a real admin tab key',
    'pipelines' in ru.shell.tabs && 'pipelines' in en.shell.tabs,
  );
  check(
    'both locales label the tab',
    Boolean(ru.shell.tabs.pipelines?.label && en.shell.tabs.pipelines?.label),
    `${ru.shell.tabs.pipelines?.label}/${en.shell.tabs.pipelines?.label}`,
  );
  // C2: конструктор графов больше не называется «Пиплайнами» — иначе его снова
  // путают с аутрич-воронкой «Аутрич» (бывший «Пайплайн»).
  check(
    'the graph editor is labelled as graphs, not pipelines',
    ru.shell.tabs.pipelines.label === 'Графы' && en.shell.tabs.pipelines.label === 'Graphs',
    `${ru.shell.tabs.pipelines.label}/${en.shell.tabs.pipelines.label}`,
  );
  check(
    'the screen title names the graph builder',
    ru.shell.tabs.pipelines.title === 'Конструктор графов' &&
      en.shell.tabs.pipelines.title === 'Graph builder',
    `${ru.shell.tabs.pipelines.title}/${en.shell.tabs.pipelines.title}`,
  );
  check(
    'the tab has a title and description in both locales',
    Boolean(
      ru.shell.tabs.pipelines?.title &&
        ru.shell.tabs.pipelines?.description &&
        en.shell.tabs.pipelines?.title &&
        en.shell.tabs.pipelines?.description,
    ),
  );
  check(
    'pipelines is wired into TABS with an icon',
    dashboard.includes("{ id: 'pipelines', icon: Waypoints }"),
  );
  check(
    'pipelines has a canonical path',
    dashboard.includes("if (tab === 'pipelines') return '/admin/pipelines/';"),
  );
  check(
    'pipelines deep link maps back to the tab',
    dashboard.includes("'/admin/pipelines': 'pipelines'"),
  );
  check(
    'the panel is mounted in a tabpanel',
    dashboard.includes('id="admin-panel-pipelines"') &&
      dashboard.includes("activeTab === 'pipelines' ? <PipelinesPanel active /> : null"),
  );
  check(
    'the page opens the dashboard on the pipelines tab',
    page.includes('initialTab="pipelines"') && page.includes('AdminDashboard'),
  );

  check(
    'panel renders palette, editor and both inspectors',
    panel.includes('NodePalette') &&
      panel.includes('GraphEditor') &&
      panel.includes('NodeInspector') &&
      panel.includes('EdgeInspector'),
  );
  check(
    'editor uses React Flow and dynamic browser-only loading',
    editor.includes('ReactFlow') && editor.includes('ReactFlowProvider') && panel.includes('ssr: false'),
  );
  check(
    'editor keeps drag and drop on the palette MIME',
    editor.includes('PALETTE_MIME') && editor.includes('screenToFlowPosition'),
  );
  check(
    'save uses the optimistic version for an existing graph',
    panel.includes('expectedVersion: state.version') && panel.includes('updateAdminGraph'),
  );

  check(
    'panel copy exists in both locales',
    Boolean(
      ru.pipelines?.heading &&
        ru.pipelines?.subtitle &&
        en.pipelines?.heading &&
        en.pipelines?.subtitle,
    ),
  );
  check(
    'EN copy has no Cyrillic',
    !/[А-Яа-яЁё]/.test(JSON.stringify(en.pipelines)),
  );
  check(
    'RU and EN headings differ',
    ru.pipelines.heading !== en.pipelines.heading,
  );
  check(
    'visible button labels stay within two words',
    [ru.pipelines.save, en.pipelines.save, ru.pipelines.newGraph, en.pipelines.newGraph].every(
      (label) => label.trim().split(/\s+/).length <= 2,
    ),
  );
  check(
    'pipelines i18n module is imported by the admin dictionary',
    tabKey.includes('ADMIN_PIPELINES_RU') && tabKey.includes('ADMIN_PIPELINES_EN'),
  );
  check(
    'pipelines dictionary has both locales',
    pipelinesI18n.includes('ADMIN_PIPELINES_RU') &&
      pipelinesI18n.includes('ADMIN_PIPELINES_EN'),
  );
} catch (error) {
  console.error(error);
  fail++;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
