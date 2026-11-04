// Developer Mode: контракт капсулы, четырёх модалок и их стейт-машины.
//
// Лист (`dev-mode-drawer.tsx`) удалён: всё, что раньше жило в одном скроллящемся
// столбце, разделено на четыре поверхности. Проверяем по исходникам, потому что
// именно здесь легко «потерять» защиту: модалка без Radix, модалка без заголовка,
// капсула без aria или снова с иконкой разворота.
import { existsSync, readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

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
  check(`${name}: роут защищён сессией админки`, GUARD_MARKERS.some((marker) => source.includes(marker)));
}

check('stream: SSE-контент и отключённый кэш', streamRoute.includes('text/event-stream') && streamRoute.includes('no-store'));
check('stream: прокси не буферизует поток', streamRoute.includes('x-accel-buffering'));
check(
  'stream: предохранитель от утечки соединений',
  streamRoute.includes('MAX_STREAMS') && streamRoute.includes('clearInterval'),
);
check(
  'stream: статус несёт шаги плана',
  streamRoute.includes('steps') &&
    streamRoute.includes('session.plan.steps.map') &&
    streamRoute.includes('DEV_DEMO_TIMELINE'),
);
check(
  'decision: версия предложения и запрет прода',
  decisionRoute.includes('expectedVersion') && decisionRoute.includes('appliedToProduction: false'),
);

/* ------------------------------- Монтирование ----------------------------- */

const panelLayout = read('app/admin/(panel)/layout.tsx');
check('провайдер стоит в (panel)/layout', panelLayout.includes('DevModeProvider'));
check('провайдер внутри AdminGate', /<AdminGate>[\s\S]*DevModeProvider[\s\S]*<\/AdminGate>/.test(panelLayout));

/* --------------------------------- Токены -------------------------------- */

const COMPONENTS = [
  'components/admin/dev-mode-provider.tsx',
  'components/admin/dev-mode-pill.tsx',
  'components/admin/dev-mode-surface.tsx',
  'components/admin/dev-mode-stream-modal.tsx',
  'components/admin/dev-mode-hitl-modal.tsx',
  'components/admin/dev-mode-run-modal.tsx',
  'components/admin/dev-mode-preview-modal.tsx',
  'components/admin/dev-mode-appearance.tsx',
  'components/admin/dev-mode-agents-status.tsx',
  'components/admin/dev-mode-off-panel.tsx',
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

/* ------------------------------ Стейт-машина ------------------------------ */

const provider = read('components/admin/dev-mode-provider.tsx');
const pill = read('components/admin/dev-mode-pill.tsx');
const surface = read('components/admin/dev-mode-surface.tsx');
const streamModal = read('components/admin/dev-mode-stream-modal.tsx');
const hitlModal = read('components/admin/dev-mode-hitl-modal.tsx');
const runModal = read('components/admin/dev-mode-run-modal.tsx');
const previewModal = read('components/admin/dev-mode-preview-modal.tsx');
const appearance = read('components/admin/dev-mode-appearance.tsx');
const agentsStatus = read('components/admin/dev-mode-agents-status.tsx');
const offPanel = read('components/admin/dev-mode-off-panel.tsx');

check('drawer удалён', !exists('components/admin/dev-mode-drawer.tsx'));
check(
  'стейт-машина: surface + openSurface/closeSurface',
  provider.includes('useState<DevSurface | null>(null)') &&
    provider.includes('const openSurface = useCallback') &&
    provider.includes('const closeSurface = useCallback'),
);
check(
  'рендерятся все четыре поверхности',
  ['DevModeStreamModal', 'DevModeHitlModal', 'DevModeRunModal', 'DevModePreviewModal'].every((name) =>
    provider.includes(name),
  ),
);
check(
  'капсула видна только при surface === null',
  provider.includes('visible={surface === null}') && provider.includes('modalOpen={surface !== null}'),
);
check(
  'иконки открывают свои поверхности',
  provider.includes("openSurface('stream')") &&
    provider.includes("openSurface('hitl')") &&
    provider.includes("openSurface('preview')") &&
    provider.includes("openSurface('run')"),
);
check('Cmd/Ctrl+K открывает поток', provider.includes('current === \'stream\' ? null : \'stream\''));
check('провайдер не тянет новые зависимости', !provider.includes('@radix-ui/react-popover'));

/* -------------------------------- Оболочка -------------------------------- */

check(
  'оболочка на Radix Dialog с заголовком и описанием',
  surface.includes("from '@radix-ui/react-dialog'") &&
    surface.includes('Dialog.Title') &&
    surface.includes('Dialog.Description'),
);
check(
  'оболочка закрывается той же кнопкой, что и Esc/оверлей',
  surface.includes('onOpenChange') && surface.includes('aria-label={t.devMode.close}'),
);
check(
  'мобильный bottom-sheet и десктопная центровка',
  surface.includes('inset-x-0') &&
    surface.includes('rounded-t-[20px]') &&
    surface.includes('sm:top-1/2') &&
    surface.includes('sm:-translate-x-1/2'),
);
check('оболочка учитывает safe-area', surface.includes('safe-area-inset-bottom'));
check('оболочка не использует layout-проекцию', !/^\s*layout$/m.test(surface) && !surface.includes('layoutId='));

/* ----------------------------- Модалка «Поток» ---------------------------- */

check('поток использует оболочку', streamModal.includes('DevModeSurface'));
check(
  'шаги ограничены восемью и без скролла списка',
  streamModal.includes('slice(0, 8)') &&
    (streamModal.match(/overflow-y-auto/g) ?? []).length === 1 &&
    streamModal.includes('min-h-0 flex-1 px-4 pb-4'),
);
check(
  'переключатель Шаги/События',
  streamModal.includes("useState<'steps' | 'events'>('steps')") &&
    streamModal.includes('copy.tabs.steps') &&
    streamModal.includes('copy.tabs.events'),
);
check(
  'пауза, стоп и очистка лога в модалке',
  streamModal.includes('onPlayPause') &&
    streamModal.includes('onStop') &&
    streamModal.includes('onClearLog') &&
    streamModal.includes('copy.transport.stopNote'),
);
check(
  'статусы БД, платных и пульса в шапке потока',
  streamModal.includes('copy.status.dbSupabase') &&
    streamModal.includes('copy.status.paid') &&
    streamModal.includes('copy.status.health'),
);
check(
  'пустое состояние ведёт в запуск',
  streamModal.includes('copy.stepsEmpty') && streamModal.includes('onOpenRun') && streamModal.includes('Sparkles'),
);
check('демо-режим помечен', streamModal.includes('copy.demoBadge') && streamModal.includes('copy.stream.demoNote'));

/* ------------------- Control plane: пауза/стоп реального запуска ---------- */

const sessionModule = read('lib/admin/dev-mode-session.ts');
const sessionStatus = read('lib/admin/dev-mode-session-status.ts');
const orchestratorSrc = read('lib/agents/orchestrator.ts');
const approveRoute = read('app/api/admin/agents/orchestrate/approve/route.ts');
const pauseRoute = read('app/api/admin/dev-mode/session/pause/route.ts');
const resumeRoute = read('app/api/admin/dev-mode/session/resume/route.ts');
const stopRoute = read('app/api/admin/dev-mode/session/stop/route.ts');
const stateRoute = read('app/api/admin/dev-mode/session/state/route.ts');

check(
  'контроль агентов: точка, число и пять мини-точек',
  agentsStatus.includes('DevModeAgentsStatus') &&
    agentsStatus.includes('MINI_DOTS = 5') &&
    agentsStatus.includes('aria-label={label}') &&
    agentsStatus.includes('bg-agentos-down'),
);
check(
  '⏻ прячется за подтверждением',
  offPanel.includes('powerTitle') && offPanel.includes('confirmDisable') && pill.includes('DevModeOffPanel'),
);
check('дефолт: пауза, SSE не открыт до Play', provider.includes('const [paused, setPaused] = useState(true)'));
check(
  'один GET контроля на монтирование',
  provider.includes('fetchAdminDevSessionState') && provider.includes('setSessionStatus'),
);
check(
  'умный Play: resume, запуск или решения',
  provider.includes("applyTransport('resume')") &&
    provider.includes("openSurface('run')") &&
    provider.includes("openSurface('hitl')") &&
    provider.includes('sessionStatus === \'awaiting_approval\''),
);
check(
  'транспорт идёт через API и берёт фактическое состояние',
  provider.includes('pauseAdminDevSession') &&
    provider.includes('resumeAdminDevSession') &&
    provider.includes('stopAdminDevSession') &&
    provider.includes('setControl(result.control)'),
);
check(
  'ошибка транспорта не притворяется успехом',
  provider.includes('transportError') && pill.includes('role="status"') && streamModal.includes('transportError'),
);
check('⏻ отключает режим через настройки', provider.includes('updateAdminDevSettings') || provider.includes('updateAdminSettings({ devModeEnabled: false })'));
check(
  'state_change приходит отдельным событием',
  streamRoute.includes("send('state_change'") && streamRoute.includes('reconcileDevSession'),
);
check(
  'снимок несёт контроль',
  streamRoute.includes('control: reconcileDevSession') && streamRoute.includes('control: getDevSessionControl'),
);
check('gate стоит перед запуском агента', orchestratorSrc.includes('await devSessionGate(session.id)'));
check('стоп закрывает сессию, а не вешает executing', orchestratorSrc.includes("decision === 'stop'"));
check('прогресс уходит в контроль', orchestratorSrc.includes('noteDevSessionProgress'));
check('одобрение плана стартует контроль', approveRoute.includes('beginDevSession'));
check(
  'стейт-машина: шесть состояний',
  read('lib/admin/dev-mode.ts').includes("'IDLE' | 'RUNNING' | 'PAUSING' | 'PAUSED' | 'STOPPED' | 'ERROR'"),
);
check(
  'стейт-машина: JSON-персист и gate',
  sessionModule.includes('writeFileSync') && sessionModule.includes('MONO_DEV_SESSION_STORE') && sessionModule.includes('devSessionGate'),
);
check(
  'примирение: пусто + executing → RUNNING',
  sessionStatus.includes('reconcileDevSession') && sessionStatus.includes("latest.status === 'executing'"),
);
for (const [name, source, action] of [
  ['pause', pauseRoute, 'dev_mode.pause'],
  ['resume', resumeRoute, 'dev_mode.resume'],
  ['stop', stopRoute, 'dev_mode.stop'],
] as const) {
  check(
    `${name}: guard, аудит и no-store`,
    source.includes('withAdmin') && source.includes('logAdminAction') && source.includes(action) && source.includes('no-store'),
  );
}
check('state: только чтение под guard', stateRoute.includes('withAdmin') && stateRoute.includes('readDevSessionStatus'));
check('тест стейт-машины подключён в npm test', read('package.json').includes('tests/dev-mode-session.test.mts'));

/* ------------------------------ Модалки ---------------------------------- */

check(
  'HITL: карточки, дифф и решения',
  hitlModal.includes('DevModeSurface') &&
    hitlModal.includes('copy.showDiff') &&
    hitlModal.includes('copy.approve') &&
    hitlModal.includes('copy.reject') &&
    hitlModal.includes('onLocate'),
);
check(
  'Запуск: форма и план',
  runModal.includes('DevModeSurface') &&
    runModal.includes('DevModeRun') &&
    runModal.includes('focusToken') &&
    runModal.includes('onDecide'),
);
check(
  'Превью: iframe только в модалке',
  previewModal.includes('DevModeSurface') && previewModal.includes('DevModePreview') && previewModal.includes('focus'),
);
check(
  'провайдер передаёт план, решения и фокус',
  provider.includes('plan={plan}') &&
    provider.includes('deciding={deciding}') &&
    provider.includes('proposals={pending}') &&
    provider.includes('onDecide={decide}') &&
    provider.includes('onLocate={locateProposal}') &&
    provider.includes('focusToken={runFocusToken}'),
);
check(
  'одобрение плана открывает поток',
  provider.includes("setSurface('stream')") && provider.includes('restartStream()'),
);
check(
  '«Показать» ведёт в превью',
  provider.includes('const locateProposal') && provider.includes("openSurface('preview')"),
);

/* --------------------------------- Капсула -------------------------------- */

check(
  'капсула: Activity с точкой связи',
  pill.includes('Activity') && pill.includes('streamTone') && pill.includes('motion-safe:animate-pulse'),
);
check(
  'капсула: метрики только отображаются',
  pill.includes('role="group"') && !pill.includes('onExpand') && !pill.includes('copy.openSheet'),
);
check(
  'капсула: решения, превью, запуск и оформление',
  pill.includes('onOpenDecisions') &&
    pill.includes('onOpenPreview') &&
    pill.includes('Monitor') &&
    pill.includes('onCompose') &&
    pill.includes('Sparkles') &&
    pill.includes('DevModeAppearance'),
);
check(
  'капсула: бейдж решений красный при critical',
  pill.includes('hasCritical') && pill.includes('bg-agentos-down'),
);
check(
  'капсула: транспорт и отключение',
  pill.includes('onPlayPause') &&
    pill.includes('onPower') &&
    pill.includes('Power') &&
    pill.includes('PAUSING') &&
    pill.includes('Loader2') &&
    !pill.includes('Maximize2'),
);
check('капсула: панель Aa закрывается при открытии модалки', pill.includes('modalOpen') && pill.includes('setAppearanceOpen(false)'));
check(
  'капсула: точка и ширина не прыгают',
  pill.includes('inset-x-0') && pill.includes('w-fit') && pill.includes('mx-auto'),
);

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
check('EN-словарь без кириллицы', !/[А-Яа-яЁё]/.test(JSON.stringify(en)));

function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value as Record<string, unknown>).flatMap(stringsOf);
}

check(
  'все подписи заполнены в обоих языках',
  stringsOf(ru).every((value) => value.trim().length > 0) &&
    stringsOf(en).every((value) => value.trim().length > 0),
);

/** Подписи кнопок: docs/ENGINEERING_RULES.md §5 — не больше двух слов. */
const BUTTON_LABELS: Array<[string, string]> = [
  ['trigger', ru.trigger],
  ['close', ru.close],
  ['expand', ru.expand],
  ['pause', ru.pause],
  ['resume', ru.resume],
  ['appearance', ru.appearance],
  ['streamLabel', ru.streamLabel],
  ['decisions', ru.decisions],
  ['openSheet', ru.openSheet],
  ['themeLightShort', ru.themeLightShort],
  ['themeDarkShort', ru.themeDarkShort],
  ['languageLabel', ru.languageLabel],
  ['run.send', ru.run.send],
  ['run.compose', ru.run.compose],
  ['run.heading', ru.run.heading],
  ['clear', ru.stream.clear],
  ['approve', ru.hitl.approve],
  ['reject', ru.hitl.reject],
  ['showDiff', ru.hitl.showDiff],
  ['hideDiff', ru.hitl.hideDiff],
  ['locate', ru.hitl.locate],
  ['reload', ru.preview.reload],
  ['preview.show', ru.preview.show],
  ['preview.hide', ru.preview.hide],
  ['tabs.steps', ru.tabs.steps],
  ['tabs.events', ru.tabs.events],
  ['transport.play', ru.transport.play],
  ['transport.pause', ru.transport.pause],
  ['transport.stop', ru.transport.stop],
  ['transport.power', ru.transport.power],
  ['transport.cancel', ru.transport.cancel],
  ['transport.confirmDisable', ru.transport.confirmDisable],
  ['surface.stream', ru.surface.stream.title],
  ['surface.hitl', ru.surface.hitl.title],
  ['surface.run', ru.surface.run.title],
  ['surface.preview', ru.surface.preview.title],
  ['en.trigger', en.trigger],
  ['en.close', en.close],
  ['en.expand', en.expand],
  ['en.pause', en.pause],
  ['en.resume', en.resume],
  ['en.appearance', en.appearance],
  ['en.streamLabel', en.streamLabel],
  ['en.decisions', en.decisions],
  ['en.openSheet', en.openSheet],
  ['en.tabs.steps', en.tabs.steps],
  ['en.tabs.events', en.tabs.events],
];

for (const [key, label] of BUTTON_LABELS) {
  const words = label.split(/\s+/).filter((word) => /[A-Za-zА-Яа-яЁё0-9]/.test(word));
  check(`подпись ${key}: не длиннее двух слов`, words.length <= 2, `[${words.length}] ${label}`);
}

/* -------------------------- Настройки администратора ---------------------- */

const {
  ADMIN_SETTINGS_DEFAULTS,
  sanitizeAdminSettings,
} = await import('../lib/admin/settings.ts');

const panel = read('components/admin/settings-panel.tsx');
const dashboardSrc = read('components/admin/admin-dashboard.tsx');

check(
  'настройки: дефолты безопасные',
  ADMIN_SETTINGS_DEFAULTS.devModeEnabled === true &&
    ADMIN_SETTINGS_DEFAULTS.liveMrr === true &&
    ADMIN_SETTINGS_DEFAULTS.startTab === 'overview',
);
check('настройки: мусор игнорируется', Object.keys(sanitizeAdminSettings({ devModeEnabled: 'yes', evil: 1 })).length === 0);
check(
  'панель: dev mode, живой MRR, стартовая вкладка, сброс',
  ['devModeEnabled', 'liveMrr', 'startTab', 'resetAdminSettings'].every((key) => panel.includes(key)),
);
check('настройки в подвале меню над «Выйти»', read('components/admin/admin-dashboard.tsx').includes("onSelect('settings')"));
check(
  'вкладка настроек есть в типах и панели',
  dashboardSrc.includes("| 'settings'") && dashboardSrc.includes('admin-panel-settings'),
);

/* ------------------- Статусы системы — только в островке ----------------- */

check(
  'островок: иконка базы данных и точка синхронизации',
  pill.includes('Database') && pill.includes('dbState') && pill.includes('dbDotTone'),
);
check(
  'миграции не применены — красная точка',
  pill.includes('migrationsPending > 0') && pill.includes('bg-agentos-down'),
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

/* -------------------------------- Контракт -------------------------------- */

const contract = read('lib/admin/dev-mode.ts');
check('контракт не тянет node:* и next/server', !/from '(node:|next\/server)/.test(contract));
check('поверхности объявлены в контракте', contract.includes("'stream' | 'hitl' | 'run' | 'preview'"));
check('шаг плана описан контрактом', contract.includes('DevStepSnapshot') && contract.includes('steps: DevStepSnapshot[]'));
check('безопасный путь отбивает protocol-relative', safeDevPath('//evil.example') === '/');
check('безопасный путь отбивает чужую схему', safeDevPath('https://evil.example') === '/');
check('безопасный путь отбивает обратный слэш', safeDevPath('/admin\\evil') === '/');
check('обычный путь сохраняется', safeDevPath('/pricing') === '/pricing');
check('превью открывает только известные страницы', devPreviewPath('/admin') === '/' && DEV_MODE_PREVIEW_PATHS.every((path) => devPreviewPath(path) === path));
check(
  'в HITL попадают только открытые предложения',
  pendingProposals([
    { id: 'a', status: 'proposed' },
    { id: 'b', status: 'approved' },
  ] as unknown as Parameters<typeof pendingProposals>[0]).length === 1,
);

check('тест подключён в npm test', read('package.json').includes('tests/dev-mode.test.mts'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
