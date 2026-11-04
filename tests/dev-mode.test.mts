// Developer Mode: контракт листа и его серверной части.
//
// Проверяем по исходникам, а не по памяти: лист легко «потерять» при рефакторинге
// админки (он живёт в layout, а не в панели), а HITL-роут — единственное место,
// где правка становится решением. Те же инварианты, что у остальных экранов:
// сессия проверяется в каждом /api/admin/*, палитра — только токены, RU и EN
// выходят вместе, подписи кнопок не длиннее двух слов.
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { adminMessages } = await import('../lib/admin-i18n.ts');
const { safeDevPath, devPreviewPath, pendingProposals, DEV_MODE_PREVIEW_PATHS } = await import(
  '../lib/admin/dev-mode.ts'
);

/* ---------------------------- Роуты и защита ------------------------------ */

const GUARD_MARKERS = ['withAdmin', 'withAdminPost', 'isAdminRequest', 'adminRequestLogin'];

const streamRoute = read('app/api/admin/dev-mode/stream/route.ts');
const proposalsRoute = read('app/api/admin/dev-mode/proposals/route.ts');
const decisionRoute = read('app/api/admin/dev-mode/proposals/[id]/decision/route.ts');

for (const [name, source] of [
  ['stream', streamRoute],
  ['proposals', proposalsRoute],
  ['decision', decisionRoute],
] as const) {
  check(
    `${name}: роут защищён сессией админки`,
    GUARD_MARKERS.some((marker) => source.includes(marker)),
  );
}

check('stream: SSE-контент и отключённый кэш', streamRoute.includes('text/event-stream') && streamRoute.includes('no-store'));
check('stream: прокси не буферизует поток', streamRoute.includes('x-accel-buffering'));
check(
  'stream: есть предохранитель от утечки соединений',
  streamRoute.includes('MAX_STREAMS') && streamRoute.includes('clearInterval'),
);
check(
  'stream: живой режим и демо различаются полем source',
  streamRoute.includes("source === 'real'") && streamRoute.includes("'demo'"),
);

check(
  'decision: версия предложения обязательна',
  decisionRoute.includes('expectedVersion') && decisionRoute.includes('409'),
);
check(
  'decision: правка не уходит в прод',
  decisionRoute.includes('appliedToProduction: false'),
);
check('decision: решение попадает в журнал', decisionRoute.includes('logAdminAction'));

/* ------------------------------- Монтирование ----------------------------- */

const panelLayout = read('app/admin/(panel)/layout.tsx');
check('провайдер стоит в (panel)/layout', panelLayout.includes('DevModeProvider'));
check('провайдер внутри AdminGate', /<AdminGate>[\s\S]*DevModeProvider[\s\S]*<\/AdminGate>/.test(panelLayout));

/* --------------------------------- Токены -------------------------------- */

const COMPONENTS = [
  'components/admin/dev-mode-provider.tsx',
  'components/admin/dev-mode-pill.tsx',
  'components/admin/dev-mode-appearance.tsx',
  'components/admin/dev-mode-drawer.tsx',
  'components/admin/dev-mode-preview.tsx',
  'components/admin/dev-mode-run.tsx',
  'components/admin/dev-mode-motion.ts',
  'components/admin/settings-panel.tsx',
];

const HEX = /#[0-9a-fA-F]{3,8}/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

for (const file of COMPONENTS) {
  const source = read(file);
  check(`${file}: только токены, без HEX`, !HEX.test(source));
  check(`${file}: без dark:-переопределений`, !source.includes('dark:'));
  check(`${file}: без эмодзи`, !EMOJI.test(source));
  check(`${file}: не тянет серверный стор`, !source.includes('dev-mode-store'));
}

check(
  'лист не рвёт поток при закрытии: соединение у провайдера',
  read('components/admin/dev-mode-provider.tsx').includes('new EventSource(') &&
    !read('components/admin/dev-mode-drawer.tsx').includes('new EventSource('),
);

/* ----------------------------- Свёрнутое состояние ------------------------ */

const provider = read('components/admin/dev-mode-provider.tsx');
const pill = read('components/admin/dev-mode-pill.tsx');
const appearance = read('components/admin/dev-mode-appearance.tsx');
const drawer = read('components/admin/dev-mode-drawer.tsx');

check('пилюля по умолчанию: isMinimized = true', provider.includes('useState(true)') && provider.includes('isMinimized'));
check(
  'поток не зависит от видимости листа',
  !provider.includes('if (!open) return') &&
    /if \(!paused && settings\.devModeEnabled\) \{\s*openStream\(\);/.test(provider),
);
check('провайдер рендерит пилюлю и лист', provider.includes('DevModePill') && provider.includes('DevModeDrawer'));
check(
  'лист получает onMinimize, пилюля — onExpand',
  provider.includes('onMinimize={() => setIsMinimized(true)}') &&
    provider.includes('onExpand={() => setIsMinimized(false)}'),
);
check('лист свёрнут, когда пилюля видима', /visible=\{isMinimized\}/.test(provider) && /open=\{!isMinimized\}/.test(provider));

check('кнопка «свернуть» в шапке листа', drawer.includes('onMinimize') && drawer.includes('copy.minimize'));
check('переходы вынесены в общий модуль', drawer.includes('sheetTransition') && pill.includes('pillTransition'));

check(
  'пилюля: точка связи внутри иконки потока и пульс',
  pill.includes('Activity') &&
    pill.includes('streamTone') &&
    pill.includes('motion-safe:animate-pulse') &&
    pill.includes('tabular-nums'),
);
check(
  'пилюля доступна как кнопка диалога',
  pill.includes('aria-haspopup="dialog"') && pill.includes('aria-expanded={false}') && pill.includes('aria-label'),
);
check('пилюля не рвёт поток сама', !pill.includes('EventSource'));
check('лимит потоков поднят под постоянную пилюлю', read('app/api/admin/dev-mode/stream/route.ts').includes('MAX_STREAMS = 6'));

/* ----------------------------- Dynamic Island ---------------------------- */

check(
  'капсула: тёмные токены, без bg-black/text-white',
  pill.includes('bg-agentos-island') &&
    pill.includes('text-agentos-islandInk') &&
    !pill.includes('bg-black') &&
    !pill.includes('text-white'),
);
check(
  'капсула и лист не связаны layout-проекцией (фикс дёрганья)',
  !pill.includes('layoutId=') && !drawer.includes('layoutId=') && /^\s*layout$/m.test(pill),
);
check('капсула: layout без входной анимации', pill.includes('initial={false}'));

/* ---------------------- P0: капсула из шести целей ------------------------ */

check(
  'P0: Maximize2 и пауза убраны из капсулы',
  !pill.includes('Maximize2') && !pill.includes('Pause') && !pill.includes('onTogglePause'),
);
check(
  'P0: тап по телу капсулы раскрывает лист',
  pill.includes('onExpand') && pill.includes('copy.openSheet'),
);
check(
  'P0: поток и решения — отдельные иконки',
  pill.includes('onOpenStream') &&
    pill.includes('onOpenDecisions') &&
    pill.includes('Activity') &&
    pill.includes('ShieldCheck'),
);
check(
  'P0: оформление вынесено в микро-панель Aa',
  pill.includes('DevModeAppearance') &&
    pill.includes('appearanceOpen') &&
    appearance.includes('useTheme') &&
    appearance.includes('useLanguage'),
);
check(
  'P0: панель Aa закрывается по Esc и клику вне',
  appearance.includes('Escape') && appearance.includes('pointerdown') && appearance.includes('aria-modal="false"'),
);
check(
  'P0: решения открываются на своём блоке в листе',
  provider.includes("openSection('hitl')") && drawer.includes('dev-mode-hitl'),
);
check(
  'лист: стабильный вход вместо проекции',
  drawer.includes('initial={{ opacity: 0 }}') && !/^\s*layout$/m.test(drawer),
);

check(
  'островок показывает агентов и MRR',
  pill.includes('agentsRunning') &&
    pill.includes('system.mrr') &&
    pill.includes('formatMoney') &&
    pill.includes('DollarSign') &&
    pill.includes('Bot'),
);

/* --------------------- Тема, язык и системные статусы --------------------- */

check(
  'тема переключается из панели Aa',
  appearance.includes('useTheme') && appearance.includes("setTheme('light')") && appearance.includes("setTheme('dark')"),
);
check(
  'язык переключается из панели Aa',
  appearance.includes('useLanguage') && appearance.includes('setLang(code)'),
);
check(
  'звёздочки Meta-Orchestrator вернулись в островок',
  pill.includes('Sparkles') && pill.includes('onCompose') && pill.includes('copy.run.compose'),
);
check(
  'лист показывает хранилище, платных клиентов и пульс',
  drawer.includes('copy.status.dbSupabase') &&
    drawer.includes('copy.status.paid') &&
    drawer.includes('copy.status.health') &&
    drawer.includes('storageMode'),
);
check(
  'в островке нет меняющегося текста',
  !pill.includes('flash') && !pill.includes('latest') && !pill.includes('criticalProposalId'),
);
check(
  'числа анимируются, а не появляются скачком',
  pill.includes('AnimatePresence') && pill.includes('key={agentsRunning}') && pill.includes('key={system.mrr}'),
);
check('уменьшенное движение учитывается', pill.includes('reduceMotion'));
check(
  'MRR и системные статусы грузятся одним запросом',
  provider.includes('fetchAdminMetrics') && provider.includes('setSystem') && provider.includes('storageMode'),
);

const tokensCss = read('components/ui/tokens.css');
check(
  'токены острова объявлены в обеих темах',
  (tokensCss.match(/--agentos-island-bg/g) ?? []).length === 2,
);
check('tailwind знает токены острова', read('tailwind.config.ts').includes('islandInk'));
check('TOKENS.md описывает остров', read('docs/ui/TOKENS.md').includes('agentos-island'));

/* ------------------------ Пакет S: быстрые действия ----------------------- */

check(
  'капсула по центру и с безопасной зоной iPhone',
  pill.includes('inset-x-0') &&
    pill.includes('mx-auto') &&
    pill.includes('w-fit') &&
    pill.includes('safe-area-inset-bottom'),
);
check(
  'бейдж ожидающих решений на иконке решений',
  pill.includes('pendingCount') && pill.includes('ShieldCheck') && pillowHasBadge(),
);

function pillowHasBadge(): boolean {
  return pill.includes('hasCritical') && pill.includes('bg-agentos-down');
}
check(
  'пауза переехала в шапку листа (в капсуле её нет)',
  drawer.includes('onTogglePause') && drawer.includes('copy.pause') && !pill.includes('copy.pause'),
);
check('пауза потока: состояние и тумблер', provider.includes('const [paused, setPaused]') && provider.includes('togglePause'));
check(
  'пауза реально закрывает поток',
  provider.includes("esRef.current?.close()") && provider.includes("setConnection('idle')"),
);
check(
  'кнопка паузы в шапке листа',
  drawer.includes('onTogglePause') && drawer.includes('copy.pause') && drawer.includes('copy.resume'),
);
check('на десктопе лист центрируется', drawer.includes('lg:mx-auto') && drawer.includes('lg:max-w-[960px]'));

/* --------------------------- Пакет M: запуск ----------------------------- */

const runBlock = read('components/admin/dev-mode-run.tsx');

check('блок запуска подключён в лист', drawer.includes('DevModeRun') && runBlock.includes('onRun'));
check(
  'запуск идёт через существующие роуты оркестратора',
  provider.includes('orchestrateAdminAgents') &&
    provider.includes('approveAdminOrchestration') &&
    provider.includes('rejectAdminOrchestration'),
);
check(
  'состояние запуска в провайдере',
  provider.includes('const [planning, setPlanning]') &&
    provider.includes('const [plan, setPlan]') &&
    provider.includes('decideRun'),
);
check('платный вызов обозначен честно', runBlock.includes('copy.cost'));
check(
  'кнопка «Промпт» осталась в шапке листа',
  drawer.includes('onCompose') && drawer.includes('copy.run.compose') && drawer.includes('Sparkles'),
);
check(
  'фокус поля после «Промпт»',
  provider.includes('setComposerToken') && drawer.includes('composerToken') && runBlock.includes('focusToken'),
);
check('после одобрения поток перезапускается', provider.includes('restartStream'));

/* --------------------------- Настройки админки --------------------------- */

const {
  ADMIN_SETTINGS_DEFAULTS,
  sanitizeAdminSettings,
} = await import('../lib/admin/settings.ts');

const panel = read('components/admin/settings-panel.tsx');
const dashboardSrc = read('components/admin/admin-dashboard.tsx');
const sidebarStart = dashboardSrc.indexOf('function DesktopSidebar');
const sidebar = dashboardSrc.slice(sidebarStart, dashboardSrc.indexOf('function MobileHeader'));

check(
  'настройки: дефолты безопасные',
  ADMIN_SETTINGS_DEFAULTS.devModeEnabled === true &&
    ADMIN_SETTINGS_DEFAULTS.liveMrr === true &&
    ADMIN_SETTINGS_DEFAULTS.startTab === 'overview',
);
check('настройки: мусор из localStorage игнорируется', Object.keys(sanitizeAdminSettings({ devModeEnabled: 'yes', evil: 1 })).length === 0);
check(
  'настройки: валидные поля проходят',
  sanitizeAdminSettings({ devModeEnabled: false, liveMrr: false, startTab: 'payments' }).startTab === 'payments',
);
check(
  'панель: режим разработчика, живой MRR, стартовая вкладка, сброс',
  ['devModeEnabled', 'liveMrr', 'startTab', 'resetAdminSettings'].every((key) => panel.includes(key)),
);
check('панель: переключатели доступны как switch', panel.includes('role="switch"') && panel.includes('aria-checked'));
check('панель не тянет серверные модули', !panel.includes('dev-mode-store') && !panel.includes('next/server'));
check(
  'настройки в подвале меню над «Выйти»',
  sidebar.includes("onSelect('settings')") &&
    sidebar.indexOf("onSelect('settings')") < sidebar.indexOf('onClick={onLogout}'),
);
check(
  'порядок разделов: сигнал и деньги сверху',
  ['overview', 'notifications', 'leads', 'payments', 'agents', 'pipeline', 'actions'].every(
    (id, index, list) =>
      index === 0 || dashboardSrc.indexOf(`id: '${id}'`) > dashboardSrc.indexOf(`id: '${list[index - 1]}'`),
  ),
);
check(
  'инварианты порядка вкладок сохранены',
  dashboardSrc.indexOf("id: 'promptbooks'") < dashboardSrc.indexOf("id: 'roadmap'") &&
    dashboardSrc.indexOf("id: 'roadmap'") < dashboardSrc.indexOf("id: 'backlog'") &&
    dashboardSrc.indexOf("id: 'backlog'") < dashboardSrc.indexOf("id: 'blog'"),
);
check(
  'мастер-выключатель гасит островок',
  provider.includes('useAdminSettings') && provider.includes('settings.devModeEnabled'),
);
check(
  'живой MRR: минута и возврат на вкладку',
  provider.includes('60_000') && provider.includes('visibilitychange'),
);

const ruAll = adminMessages('ru');
const enAll = adminMessages('en');
check(
  'раздел «Настройки» объявлен на двух языках',
  Boolean(ruAll.shell.tabs.settings?.label) && Boolean(enAll.shell.tabs.settings?.label),
);
check(
  'словарь настроек совпадает по структуре',
  JSON.stringify(shapeOf(ruAll.settingsPanel)) === JSON.stringify(shapeOf(enAll.settingsPanel)),
);
check(
  'вкладка настроек есть в типах и панели',
  dashboardSrc.includes("| 'settings'") && dashboardSrc.includes('admin-panel-settings'),
);

/* --------------------- Статусы системы — только в островке ----------------- */

check(
  'островок: иконка базы данных и точка синхронизации',
  pill.includes('Database') && pill.includes('dbState') && pill.includes('dbDotTone'),
);
check(
  'миграции не применены — красная точка',
  pill.includes('migrationsPending > 0') && pill.includes('bg-agentos-down'),
);
check(
  'провайдер проверяет миграции',
  provider.includes('fetchAdminMigrationStatus') && provider.includes('setMigrationsPending'),
);
check(
  'лист показывает состояние БД и число миграций',
  drawer.includes('copy.status.migrationsPending') &&
    drawer.includes('copy.status.synced') &&
    drawer.includes('Database'),
);
check(
  'баннер миграций и чип хранилища убраны из админки',
  !dashboardSrc.includes('MigrationsBanner') && !dashboardSrc.includes('storageSupabase'),
);
check(
  'чипы хранилища убраны из пульса, аналитики и партнёров',
  !read('components/admin/product-pulse.tsx').includes('storageMode') &&
    !read('components/admin/analytics-panel.tsx').includes('storageSupabase') &&
    !read('components/admin/partners-panel.tsx').includes('storageMode'),
);

/* ------------------- Компактный хром админки и /admin/settings ------------- */

const topBar = read('components/admin/admin-top-bar.tsx');

check(
  'верхняя панель — один компактный ряд со скрытым h1',
  topBar.includes('h-11') && topBar.includes('sr-only') && topBar.includes('LanguageToggle'),
);
check(
  'статус хранилища в панели — точка, а не чип',
  topBar.includes('storageSupabase') && topBar.includes('h-1.5') && topBar.includes('title='),
);
check(
  'надзаголовок и описание вкладки убраны из шапки',
  !dashboardSrc.includes('t.shell.kicker') && !dashboardSrc.includes('activeTabCopy.description'),
);
check(
  'страница настроек доступна по отдельному адресу',
  read('app/admin/(panel)/settings/page.tsx').includes('initialTab="settings"'),
);

/* ------------------- Фикс обрезанного контента и lite-мобилка -------------- */

const preview = read('components/admin/dev-mode-preview.tsx');

check(
  'левая колонка листа скроллится, а не обрезается',
  drawer.includes('lg:overflow-y-auto') && drawer.includes('overscroll-contain'),
);
check('нижний отступ учитывает safe-area', drawer.includes('safe-area-inset-bottom'));
check(
  'HITL-блок больше не заперт в фиксированной высоте',
  !drawer.includes('max-h-[172px]'),
);
check(
  'мобильное превью грузится по тапу',
  preview.includes('matchMedia') &&
    preview.includes('showFrame') &&
    preview.includes('mobileOpen') &&
    preview.includes('copy.show') &&
    preview.includes('copy.hide'),
);

/* ------------------------- Пакет L: высота и lite ------------------------- */

check(
  'высота листа переключается кнопкой',
  drawer.includes('ChevronsUpDown') && drawer.includes('aria-expanded={tall}') && drawer.includes('setTall'),
);
check(
  'жест по ручке меняет высоту, а не только закрывает',
  drawer.includes('info.offset.y > 96') && drawer.includes('setTall(false)'),
);
check(
  'компактная высота — отдельный класс',
  drawer.includes('58vh') && drawer.includes('86vh'),
);
check(
  'lite-режим прячет поток и превью',
  drawer.includes('lite:') && drawer.includes('!lite &&') && provider.includes('isNarrow') && provider.includes('max-width: 1023px'),
);
check(
  'шаги показаны точками, текст в aria-label',
  drawer.includes('StepDots') && drawer.includes('role="img"') && drawer.includes('aria-label={label}'),
);

/* -------------------------------- Контракт -------------------------------- */

const contract = read('lib/admin/dev-mode.ts');
check('контракт не тянет node:* и next/server', !/from '(node:|next\/server)/.test(contract));
check('безопасный путь отбивает protocol-relative', safeDevPath('//evil.example') === '/');
check('безопасный путь отбивает чужую схему', safeDevPath('https://evil.example') === '/');
check('безопасный путь отбивает обратный слэш', safeDevPath('/admin\\evil') === '/');
check('обычный путь сохраняется', safeDevPath('/pricing') === '/pricing');
check(
  'превью открывает только известные страницы',
  devPreviewPath('/admin') === '/' &&
    DEV_MODE_PREVIEW_PATHS.every((path) => devPreviewPath(path) === path),
);
const fakeProposals = [
  { id: 'a', status: 'proposed' },
  { id: 'b', status: 'approved' },
] as unknown as Parameters<typeof pendingProposals>[0];
check('в HITL попадают только открытые предложения', pendingProposals(fakeProposals).length === 1);

/* --------------------------------- Словарь -------------------------------- */

function shapeOf(value: unknown, prefix = ''): string[] {
  if (typeof value === 'function') return [`${prefix}:fn/${value.length}`];
  if (value === null || typeof value !== 'object') return [`${prefix}:${typeof value}`];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([key, item]) => shapeOf(item, `${prefix}.${key}`))
    .sort();
}

const ru = adminMessages('ru').devMode;
const en = adminMessages('en').devMode;

check('RU и EN совпадают по структуре', JSON.stringify(shapeOf(ru)) === JSON.stringify(shapeOf(en)));

check(
  'все подписи заполнены в обоих языках',
  Object.values(shapeOfStrings(ru)).every((value) => value.trim().length > 0) &&
    Object.values(shapeOfStrings(en)).every((value) => value.trim().length > 0),
);

function shapeOfStrings(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  if (value === null || typeof value !== 'object') return {};
  return Object.entries(value as Record<string, unknown>).reduce<Record<string, string>>(
    (acc, [key, item]) => ({ ...acc, ...shapeOfStrings(item, `${prefix}.${key}`) }),
    {},
  );
}

/** Подписи кнопок: docs/ENGINEERING_RULES.md §5 — не больше двух слов. */
const BUTTON_LABELS: Array<[string, string]> = [
  ['trigger', ru.trigger],
  ['close', ru.close],
  ['minimize', ru.minimize],
  ['expand', ru.expand],
  ['pause', ru.pause],
  ['resume', ru.resume],
  ['themeDark', ru.themeDark],
  ['themeLight', ru.themeLight],
  ['languageToggle', ru.languageToggle],
  ['appearance', ru.appearance],
  ['streamLabel', ru.streamLabel],
  ['decisions', ru.decisions],
  ['openSheet', ru.openSheet],
  ['themeLightShort', ru.themeLightShort],
  ['themeDarkShort', ru.themeDarkShort],
  ['languageLabel', ru.languageLabel],
  ['height', ru.height],
  ['run.send', ru.run.send],
  ['run.compose', ru.run.compose],
  ['clear', ru.stream.clear],
  ['approve', ru.hitl.approve],
  ['reject', ru.hitl.reject],
  ['showDiff', ru.hitl.showDiff],
  ['hideDiff', ru.hitl.hideDiff],
  ['locate', ru.hitl.locate],
  ['reload', ru.preview.reload],
  ['preview.show', ru.preview.show],
  ['preview.hide', ru.preview.hide],
  ['en.trigger', en.trigger],
  ['en.close', en.close],
  ['en.minimize', en.minimize],
  ['en.expand', en.expand],
  ['en.pause', en.pause],
  ['en.resume', en.resume],
  ['en.themeDark', en.themeDark],
  ['en.themeLight', en.themeLight],
  ['en.languageToggle', en.languageToggle],
  ['en.appearance', en.appearance],
  ['en.streamLabel', en.streamLabel],
  ['en.decisions', en.decisions],
  ['en.openSheet', en.openSheet],
  ['en.themeLightShort', en.themeLightShort],
  ['en.themeDarkShort', en.themeDarkShort],
  ['en.languageLabel', en.languageLabel],
  ['en.height', en.height],
  ['en.run.send', en.run.send],
  ['en.run.compose', en.run.compose],
  ['en.clear', en.stream.clear],
  ['en.approve', en.hitl.approve],
  ['en.reject', en.hitl.reject],
  ['en.showDiff', en.hitl.showDiff],
  ['en.hideDiff', en.hitl.hideDiff],
  ['en.locate', en.hitl.locate],
  ['en.reload', en.preview.reload],
  ['en.preview.show', en.preview.show],
  ['en.preview.hide', en.preview.hide],
];

for (const [key, label] of BUTTON_LABELS) {
  const words = label.split(/\s+/).filter((word) => /[A-Za-zА-Яа-яЁё0-9]/.test(word));
  check(`подпись ${key}: не длиннее двух слов`, words.length <= 2, `[${words.length}] ${label}`);
}

check(
  'пресеты целей в двух словарях',
  Array.isArray(ru.run.presets) && ru.run.presets.length >= 3 && en.run.presets.length === ru.run.presets.length,
);

for (const [index, preset] of ru.run.presets.entries()) {
  const words = preset.label.split(/\s+/).filter((word) => /[A-Za-zА-Яа-яЁё0-9]/.test(word));
  check(`RU-пресет ${index + 1}: подпись ≤ 2 слов`, words.length <= 2, `[${words.length}] ${preset.label}`);
}

for (const [index, preset] of en.run.presets.entries()) {
  const words = preset.label.split(/\s+/).filter((word) => /[A-Za-zА-Яа-яЁё0-9]/.test(word));
  check(`EN-пресет ${index + 1}: подпись ≤ 2 слов`, words.length <= 2, `[${words.length}] ${preset.label}`);
}

check('EN-словарь без кириллицы', !/[А-Яа-яЁё]/.test(JSON.stringify(en)));

/* --------------------------------- Доставка ------------------------------- */

const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
check('тест подключён в npm test', (pkg.scripts?.test ?? '').includes('tests/dev-mode.test.mts'));
check('архитектура описывает новый срез', read('ARCHITECTURE.md').includes('/api/admin/dev-mode/stream'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
