// Промптбуки: контракт MVP (вкладка, API, сид, словари).
//
// Тест статический, как agents-ui/admin-routes-guard: в Node нет ни DOM, ни
// Supabase. Проверяем то, что легко сломать незаметно и что нельзя увидеть
// глазами в диффе:
//   • вкладка реально вшита в TABS и панель, а не только в файле панели;
//   • каждый новый роут закрыт проверкой сессии;
//   • сид Business Value Translator одинаков в SQL и в файловом fallback —
//     иначе прод и локальная среда разойдутся текстом промпта;
//   • подписи кнопок в словарях не длиннее двух слов (правило UI, §5
//     docs/ENGINEERING_RULES.md), и оба языка заполнены.
import { existsSync, readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  /* ------------------------------- вкладка -------------------------------- */

  const dash = read('components/admin/admin-dashboard.tsx');
  const page = read('app/admin/(panel)/promptbooks/page.tsx');

  check('admin tab union has promptbooks', dash.includes("| 'promptbooks'"));
  check('tabs array has promptbooks with an icon', /id: 'promptbooks', icon: \w+/.test(dash));
  check('promptbooks panel is wired into the shell', dash.includes('<PromptbooksPanel'));
  check('panel id and aria wiring exist', dash.includes('admin-panel-promptbooks') && dash.includes('admin-tab-promptbooks'));
  check('re-login returns to the promptbooks tab', dash.includes("'/admin/promptbooks'"));
  check('page renders the dashboard with the tab', page.includes('initialTab="promptbooks"'));
  check('page is noindex', page.includes('index: false'));

  // Порядок: AI-блок (actions) → промптбуки → стратегия. Ссылка на порядок
  // важна: вкладка должна замыкать блок инструментов, а не разрывать его.
  const actionsAt = dash.indexOf("{ id: 'actions'");
  const promptbooksAt = dash.indexOf("{ id: 'promptbooks'");
  const roadmapAt = dash.indexOf("{ id: 'roadmap'");
  check(
    'tab order is actions → promptbooks → roadmap',
    actionsAt >= 0 && promptbooksAt > actionsAt && roadmapAt > promptbooksAt,
    `${actionsAt}/${promptbooksAt}/${roadmapAt}`,
  );

  /* -------------------------------- панель -------------------------------- */

  check(
    'panel file exists',
    existsSync(new URL('../components/admin/promptbooks-panel.tsx', import.meta.url)),
  );
  const panel = read('components/admin/promptbooks-panel.tsx');
  check('panel copies the prompt to the clipboard', panel.includes('copyToClipboard'));
  check('clipboard has an insecure-context fallback', panel.includes("execCommand('copy')"));
  check('panel runs the prompt through the admin client', panel.includes('runAdminPromptbook'));
  check('panel warns when storage is the file fallback', panel.includes('t.promptbooks.storageFile'));
  check('panel loads lazily on tab activation', panel.includes('if (!active || loaded) return;'));
  check('panel buttons do not wrap', panel.includes('whitespace-nowrap'));
  check('panel uses only agentos tokens', !/#[0-9a-fA-F]{3,8}/.test(panel) && !/dark:/.test(panel));

  /* --------------------------------- API ---------------------------------- */

  const routes = [
    'app/api/admin/promptbooks/route.ts',
    'app/api/admin/promptbooks/[id]/route.ts',
    'app/api/admin/promptbooks/[id]/run/route.ts',
  ];
  const missing = routes.filter((route) => !existsSync(new URL(`../${route}`, import.meta.url)));
  check('three promptbooks routes exist', missing.length === 0, missing.join(', '));

  for (const route of routes) {
    const source = read(route);
    // `[id]/run` берёт логин (нужен для аудита), поэтому проверяет сессию через
    // `adminRequestLogin`; остальные — через `isAdminRequest`. Оба маркера
    // считаются валидным guard'ом (см. tests/admin-routes-guard.test.mts).
    check(
      `route requires an admin session: ${route}`,
      source.includes('isAdminRequest') || source.includes('adminRequestLogin'),
    );
    check(`route sets no-store for writes: ${route}`, source.includes('no-store'));
  }

  const runRoute = read(routes[2]);
  check('run wraps the material as untrusted data', runRoute.includes("wrapUntrusted('REQUEST'"));
  check('run caps the provider timeout budget', runRoute.includes('maxDuration'));
  check('run audits the launch without the prompt text', runRoute.includes('promptbook_run'));

  /* ------------------------------ типы/стор -------------------------------- */

  const types = read('lib/promptbooks/types.ts');
  check('content limit mirrors the DB check', types.includes('20_000'));
  check('run input limit exists', types.includes('4_000'));
  check(
    'draft schema trims and requires a title',
    types.includes('promptbookDraftSchema') &&
      types.includes('.trim()') &&
      types.includes('Название обязательно'),
  );
  check('run schema exists', types.includes('promptbookRunSchema'));

  const store = read('lib/promptbooks/store.ts');
  check('store seeds the Business Value Translator', store.includes("title: 'Business Value Translator'"));
  check('store falls back to a file when the table is missing', store.includes('isMissingTable'));
  check('store reports the file storage mode', store.includes("storage: 'file'"));

  /* ------------------------------- миграция -------------------------------- */

  check(
    'Migration 050 exists',
    existsSync(new URL('../supabase/migrations/050_promptbooks.sql', import.meta.url)),
  );
  const sql = read('supabase/migrations/050_promptbooks.sql');
  check('migration creates the promptbooks table', sql.includes('create table if not exists public.promptbooks'));
  check('migration enforces unique lower(title)', sql.includes('lower(title)'));
  check('migration enables RLS', sql.includes('alter table public.promptbooks enable row level security'));
  check('migration revokes browser access', sql.includes('revoke all on public.promptbooks from anon, authenticated'));
  check('migration grants service_role', sql.includes('grant all on public.promptbooks to service_role'));
  check('migration seeds the Business Value Translator', sql.includes("'Business Value Translator'"));

  // Дрейф сида: текст промпта должен совпадать в TS и SQL построчно.
  const tsSeed = /const BUSINESS_VALUE_TRANSLATOR = `([\s\S]*?)`;/.exec(store);
  const sqlSeed = /\$bvt\$([\s\S]*?)\$bvt\$/.exec(sql);
  check(
    'seed text is identical in store.ts and 050_promptbooks.sql',
    Boolean(tsSeed) && Boolean(sqlSeed) && tsSeed[1].trim() === sqlSeed[1].trim(),
    tsSeed && sqlSeed ? `${tsSeed[1].trim().length} vs ${sqlSeed[1].trim().length}` : 'not found',
  );
  if (tsSeed) {
    const seedText = tsSeed[1];
    check(
      'seed keeps the four output blocks',
      ['1. Суть', '2. Боль', '3. Эффект', '4. Разговор'].every((block) => seedText.includes(block)),
    );
  }

  /* -------------------------------- словари -------------------------------- */

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check('RU tab label', ru.shell.tabs.promptbooks.label === 'Промптбуки', ru.shell.tabs.promptbooks.label);
  check('EN tab label', en.shell.tabs.promptbooks.label === 'Promptbooks', en.shell.tabs.promptbooks.label);
  check(
    'tab copy is complete in both languages',
    Boolean(ru.shell.tabs.promptbooks.description && en.shell.tabs.promptbooks.description),
  );

  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  const ruButtons = [
    ru.promptbooks.newPrompt,
    ru.promptbooks.save,
    ru.promptbooks.saving,
    ru.promptbooks.copy,
    ru.promptbooks.copied,
    ru.promptbooks.run,
    ru.promptbooks.runSubmit,
    ru.promptbooks.delete,
  ];
  const enButtons = [
    en.promptbooks.newPrompt,
    en.promptbooks.save,
    en.promptbooks.saving,
    en.promptbooks.copy,
    en.promptbooks.copied,
    en.promptbooks.run,
    en.promptbooks.runSubmit,
    en.promptbooks.delete,
  ];
  check(
    'RU button labels stay within two words',
    ruButtons.every(twoWords),
    ruButtons.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'EN button labels stay within two words',
    enButtons.every(twoWords),
    enButtons.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'copy and run labels are localized in both languages',
    ru.promptbooks.copy !== en.promptbooks.copy &&
      ru.promptbooks.run !== en.promptbooks.run &&
      ru.promptbooks.copyError.length > 0 &&
      en.promptbooks.copyError.length > 0,
  );

  /* --------------------------------- гейт ---------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check('promptbooks test is part of npm test', (pkg.scripts?.test ?? '').includes('tests/promptbooks.test.mts'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
