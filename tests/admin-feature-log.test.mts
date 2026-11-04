// «Журнал фич» (админка): статическая лента релизов, паритет RU/EN и таймлайн.
//
// Тест статический, как admin-roadmap и admin-backlog: в Node нет ни DOM, ни
// Next. Он ловит то, что не видно в диффе глазами:
//   • запись объявлена в данных, но у неё нет текста в одной из локалей;
//   • union ChangelogEntryId разъехался с массивом FEATURE_LOG;
//   • дата не ISO или лента перестала идти «от новых к старым»;
//   • вкладка объявлена в типах, но забыта в TABS или в разметке tabpanel;
//   • панель притащила glass/HEX/`text-white` или перекрасила категорию;
//   • тест не подключён к `npm test` и не защищает от регрессий в CI.
import { readFileSync } from 'node:fs';

import { FEATURE_LOG } from '../data/changelog.ts';
import { adminMessages } from '../lib/admin-i18n.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const TWO_WORDS = (label: string) => label.trim().split(/\s+/).length <= 2;

try {
  const dataSrc = read('data/changelog.ts');
  const panel = read('components/admin/feature-log-panel.tsx');
  const dashboard = read('components/admin/admin-dashboard.tsx');
  const architecture = read('ARCHITECTURE.md');
  const ru = adminMessages('ru');
  const en = adminMessages('en');

  /* ------------------------------ данные ------------------------------- */

  const ids = FEATURE_LOG.map((entry) => entry.id);
  const unionLine = dataSrc.match(/export type ChangelogEntryId =([\s\S]*?);/)?.[1] ?? '';
  const unionIds = [...unionLine.matchAll(/'([a-z-]+)'/g)].map((match) => match[1]);

  check('the log ships the three release entries', FEATURE_LOG.length >= 3, String(FEATURE_LOG.length));
  check('every entry has a unique id', new Set(ids).size === ids.length, ids.join(','));
  check(
    'dev mode, demo and motion are in the log',
    ['dev-mode-drawer', 'trilingual-demo', 'torph-animations'].every((id) => ids.includes(id as never)),
    ids.join(','),
  );
  check(
    'the union of ids and the array stay in sync',
    unionIds.length === ids.length && unionIds.every((id, index) => id === ids[index]),
    `${unionIds.join(',')} vs ${ids.join(',')}`,
  );
  check(
    'dates are ISO calendar days',
    FEATURE_LOG.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date)),
    FEATURE_LOG.map((entry) => entry.date).join(','),
  );
  check(
    'the log is ordered newest first',
    FEATURE_LOG.every((entry, index) => index === 0 || FEATURE_LOG[index - 1].date >= entry.date),
    FEATURE_LOG.map((entry) => entry.date).join(','),
  );
  check(
    'versions are semantic',
    FEATURE_LOG.every((entry) => /^\d+\.\d+\.\d+$/.test(entry.version)),
    FEATURE_LOG.map((entry) => entry.version).join(','),
  );
  check(
    'categories stay inside the closed list',
    FEATURE_LOG.every((entry) => ['UI', 'AI', 'Sales'].includes(entry.category)),
    FEATURE_LOG.map((entry) => entry.category).join(','),
  );
  check(
    'kinds stay inside feature|fix',
    FEATURE_LOG.every((entry) => ['feature', 'fix'].includes(entry.kind)),
    FEATURE_LOG.map((entry) => entry.kind).join(','),
  );

  /* ----------------------------- словарь ------------------------------- */

  const ruEntries = ru.featureLog.entries;
  const enEntries = en.featureLog.entries;

  check(
    'both locales define every entry',
    ids.every((id) => Boolean(ruEntries[id]?.title && ruEntries[id]?.description)),
  );
  check(
    'both locales translate every entry',
    ids.every((id) => Boolean(enEntries[id]?.title && enEntries[id]?.description)),
  );
  check(
    'RU and EN descriptions are different text, not copies',
    ids.every((id) => ruEntries[id].description !== enEntries[id].description),
  );
  check(
    'category and kind labels exist in both locales',
    (['UI', 'AI', 'Sales'] as const).every(
      (category) => Boolean(ru.featureLog.categories[category] && en.featureLog.categories[category]),
    ) &&
      (['feature', 'fix'] as const).every(
        (kind) => Boolean(ru.featureLog.kinds[kind] && en.featureLog.kinds[kind]),
      ),
  );
  check(
    'the panel has heading, subtitle and an empty state',
    [ru, en].every(
      (messages) =>
        Boolean(
          messages.featureLog.heading &&
            messages.featureLog.subtitle &&
            messages.featureLog.empty,
        ),
    ),
  );

  /* ------------------------------ вкладка ------------------------------ */

  check('feature log is a real admin tab key', 'feature-log' in ru.shell.tabs && 'feature-log' in en.shell.tabs);
  check(
    'tab copy is complete in both languages',
    [ru.shell.tabs['feature-log'], en.shell.tabs['feature-log']].every(
      (copy) => Boolean(copy.label && copy.title && copy.description),
    ),
  );
  check(
    'tab labels are localized and within two words',
    ru.shell.tabs['feature-log'].label !== en.shell.tabs['feature-log'].label &&
      TWO_WORDS(ru.shell.tabs['feature-log'].label) &&
      TWO_WORDS(en.shell.tabs['feature-log'].label),
    `${ru.shell.tabs['feature-log'].label}/${en.shell.tabs['feature-log'].label}`,
  );

  const tabUnion = dashboard.match(/export type AdminTabId =([\s\S]*?);/)?.[1] ?? '';
  check("the tab id is part of AdminTabId", tabUnion.includes("'feature-log'"));

  const tabsStart = dashboard.indexOf('const TABS: TabDefinition[] = [');
  const tabsBlock = dashboard.slice(tabsStart, dashboard.indexOf('];', tabsStart));
  check(
    'the tab is wired into TABS with the Rocket icon',
    tabsBlock.includes("{ id: 'feature-log', icon: Rocket }"),
  );
  check(
    'the tab closes the section list',
    tabsBlock.trimEnd().endsWith("{ id: 'feature-log', icon: Rocket },"),
  );
  check(
    'the panel is mounted as its own tabpanel',
    dashboard.includes('id="admin-panel-feature-log"') &&
      dashboard.includes('<FeatureLogPanel />') &&
      dashboard.includes("hidden={activeTab !== 'feature-log'}"),
  );

  /* ------------------------------ панель ------------------------------- */

  check('panel maps features to Rocket', panel.includes('feature: Rocket'));
  check('panel maps fixes to Bug', panel.includes('fix: Bug'));
  check('panel renders a timeline list', panel.includes('<ol') && panel.includes('<article'));
  check(
    'panel marks dates as machine-readable time',
    panel.includes('<time') && panel.includes('dateTime={entry.date}'),
  );
  check(
    'panel has a labelled region',
    panel.includes('aria-labelledby="admin-heading-feature-log"'),
  );
  check(
    'panel reads the static log, not an API',
    panel.includes('FEATURE_LOG') && !panel.includes('fetch(') && !panel.includes('useEffect'),
  );
  check(
    'panel uses agentos tokens and no raw hex',
    panel.includes('agentos-card') &&
      panel.includes('agentos-line') &&
      !/#[0-9a-fA-F]{3,8}/.test(panel),
  );
  check(
    'panel keeps glass and inverted-text debt out',
    !panel.includes('backdrop-blur') &&
      !panel.includes('text-white') &&
      !panel.includes('glassmor'),
  );
  check(
    'the rail is computed from the array length, not hardcoded',
    panel.includes('index === FEATURE_LOG.length - 1') && panel.includes('index === 0'),
  );

  /* ----------------------------- документы ----------------------------- */

  check(
    'the panel is documented in the component guide',
    read('docs/ui/COMPONENTS.md').includes('feature-log-panel.tsx'),
  );
  check(
    'the architecture counts the new tab and names it',
    architecture.includes('22 вкладки') && architecture.includes('feature-log'),
  );

  /* -------------------------------- гейт -------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check(
    'feature log test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/admin-feature-log.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
