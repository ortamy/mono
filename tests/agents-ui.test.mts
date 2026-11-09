// «Паспорт агента», брифы перед запуском и печатная версия отчёта: контракт UI.
//
// Тест статический и намеренно не рендерит Radix-модалки: в Node нет DOM, а
// печатную верстку браузеры строят по своим правилам. Проверяем то, от чего
// зависят экраны и что легко сломать незаметно: id печатного контейнера,
// классы цепочки предков (их сбрасывает `@media print`), вызов window.print(),
// общий обработчик запуска, маршрутизацию брифов по слагу и строки в обоих
// словарях.
import { existsSync, readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';
import { STACK_SLUGS, STACK_TOOL_IDS, stackForAgent } from '../lib/agents/tech-stack.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

try {
  /* ------------------------- паспорт агента ------------------------------ */

  check(
    'passport modal file exists',
    existsSync(new URL('../components/admin/agents/agent-passport-modal.tsx', import.meta.url)),
  );

  const passport = read('components/admin/agents/agent-passport-modal.tsx');
  const overviewTab = read('components/admin/agents/passport/overview-tab.tsx');
  const stackTab = read('components/admin/agents/passport/stack-tab.tsx');
  const historyTab = read('components/admin/agents/passport/history-tab.tsx');

  check('passport shows the agent name as dialog title', passport.includes('<Dialog.Title'));
  check('passport has an accessible description', passport.includes('<Dialog.Description'));
  check('passport shows the full description', overviewTab.includes('{agent.description}'));
  check(
    'passport shows role, frequency and priority',
    overviewTab.includes('t.agents.passport.roleNames[agent.agentType]') &&
      overviewTab.includes('agent.frequency') &&
      overviewTab.includes('t.agents.priorityNames[agent.priority]'),
  );
  check('passport runs the shared onRun handler', passport.includes('onRun(agent)'));
  check('passport disables run while another agent runs', passport.includes('runningId !== null'));

  // Дашборд из трёх вкладок: обзор, стек, история. Проверяем не «красивость»,
  // а контракт: роли ARIA, клавиатуру и то, что панели действительно три.
  const passportTabs = ['overview', 'stack', 'history'] as const;
  check(
    'passport declares three tabs',
    passport.includes("type PassportTab = 'overview' | 'stack' | 'history'") &&
      passportTabs.every((tab) => passport.includes(`admin-passport-tab-${tab}`)),
  );
  check(
    'passport tablist is accessible',
    passport.includes('role="tablist"') &&
      passport.includes('aria-selected={active}') &&
      passport.includes('aria-controls={`admin-passport-panel-${id}`}') &&
      passportTabs.every((tab) => passport.includes(`id="admin-passport-panel-${tab}"`)),
  );
  check(
    'passport tabs answer arrow keys and Home/End',
    passport.includes("event.key === 'ArrowRight'") &&
      passport.includes("event.key === 'ArrowLeft'") &&
      passport.includes("event.key === 'Home'") &&
      passport.includes("event.key === 'End'"),
  );
  check(
    'passport tab panels stay in the DOM for aria-controls',
    passport.includes('hidden={tab !==') && passport.includes('role="tabpanel"'),
  );
  check(
    'passport keeps history lazy until the tab opens',
    passport.includes("{tab === 'history' ?") && passport.includes('<HistoryTab'),
  );
  check('passport widens the dialog to 720', passport.includes('max-w-[720px]'));
  check(
    'passport header reuses the card icon',
    passport.includes("from './agent-icon'") && passport.includes('<AgentGlyph slug={agent.slug}'),
  );
  check(
    'overview tab shows the three metrics without extra fetches',
    overviewTab.includes('agent.valueCount') &&
      overviewTab.includes('agent.lastRunAt') &&
      overviewTab.includes('agent.successCount'),
  );
  check(
    'stack tab renders the provider ladder and the tools',
    stackTab.includes('providersFor(stack.model)') && stackTab.includes('TOOL_ICONS[toolId]'),
  );
  check(
    'stack tab does not invent a stack for stubs',
    stackTab.includes('isStubAgent(agent.slug)') && stackTab.includes('copy.stubText'),
  );
  check(
    'history tab reads only card runs',
    historyTab.includes('fetchAdminAgentRuns') &&
      historyTab.includes('RUN_LIMIT') &&
      !historyTab.includes('agent.recentRuns'),
  );
  check(
    'history tab opens the full report through the parent',
    historyTab.includes('fetchAdminAgentRun') && historyTab.includes('onOpenRun(result.run)'),
  );
  check(
    'history tab has loading, empty and error states',
    historyTab.includes('role="status"') &&
      historyTab.includes('copy.empty') &&
      historyTab.includes('role="alert"') &&
      historyTab.includes('copy.retry'),
  );
  check('history tab has no hex colors', !/#[0-9a-fA-F]{3,8}\b/.test(historyTab));

  // Маршруты: история читается по агенту, отчёт — по агенту и прогону.
  const agentRunsRoute = read('app/api/admin/agents/[id]/runs/route.ts');
  const agentRunRoute = read('app/api/admin/agents/[id]/runs/[runId]/route.ts');
  check(
    'per-agent history route is guarded and reads the store',
    agentRunsRoute.includes('isAdminRequest') && agentRunsRoute.includes('listAgentRunHistory'),
  );
  check(
    'single report route is guarded and checks ownership',
    agentRunRoute.includes('isAdminRequest') && agentRunRoute.includes('run.agentId !== id'),
  );

  /* --------------------------- карта стека агента ------------------------ */

  // Карта лежит рядом с кодом, а не в базе: правда о модели и источниках —
  // в `llm.ts` и `executive.ts`. Проверяем то, что легко разъедется молча:
  // покрытие ростера, vision у аудиторов и запись через очередь одобрения.
  check('stack map covers the roster', STACK_SLUGS.length >= 30, `slugs: ${STACK_SLUGS.length}`);
  check(
    'vision auditors read a screenshot',
    STACK_SLUGS.includes('ui-auditor') &&
      stackForAgent('ui-auditor').model === 'vision' &&
      stackForAgent('ui-auditor').tools.includes('screenshot') &&
      stackForAgent('ux-architect').model === 'vision',
  );
  check(
    'the planner keeps the text model (orchestrator is a separate route)',
    stackForAgent('meta-agent').model === 'text',
  );
  check(
    'lifecycle agents write through the action queue',
    stackForAgent('client-onboarder').output === 'action' &&
      stackForAgent('support-concierge').output === 'action' &&
      stackForAgent('outreach-hunter').output === 'action',
  );
  check(
    'a role without sources honestly reports none',
    stackForAgent('legal-compliance').tools.length === 0,
  );
  check(
    'unknown slugs fall back instead of throwing',
    stackForAgent('brand-new-role').tools.length === 0 &&
      stackForAgent('brand-new-role').model === 'text',
  );

  const panel = read('components/admin/agents-panel.tsx');
  check('panel imports the passport modal', panel.includes("from './agents/agent-passport-modal'"));
  check(
    'card has an info button with a dictionary label',
    panel.includes('aria-label={t.agents.passport.open}') && panel.includes('<Info'),
  );
  check('info button opens the passport', panel.includes('setPassportAgent(agent)'));
  check(
    'panel closes the passport before starting the run',
    panel.includes('setPassportAgent(null);') && panel.includes('void handleRun(agent)'),
  );
  check('panel renders the passport next to the result modal', panel.includes('<AgentPassportModal'));
  check(
    'panel remounts the passport per agent',
    panel.includes("key={passportAgent?.id ?? 'closed'}"),
  );
  check(
    'panel opens an archived report from the passport',
    panel.includes('onOpenRun={(agent, run) =>') &&
      panel.includes('setResult({ agentName: agent.name, run })'),
  );
  check(
    'the agent icon lives in one module',
    panel.includes("from './agents/agent-icon'") && !panel.includes('const AGENT_ICONS'),
  );

  /* ---------------------- брифы перед запуском (две роли) ---------------- */

  // Состояние брифа — размеченное объединение по слагу, а не один
  // `AgentSummary`: иначе форма одной роли открывалась бы для другой.
  check(
    'panel keeps the brief state as a slug union',
    panel.includes('type BriefRequest =') &&
      panel.includes('kind: typeof REVENUE_SCOUT_SLUG') &&
      panel.includes('kind: typeof LEAD_DEVELOPER_SLUG'),
  );
  check(
    'panel branches on both brief slugs',
    panel.includes('setBrief({ kind: REVENUE_SCOUT_SLUG, agent })') &&
      panel.includes('setBrief({ kind: LEAD_DEVELOPER_SLUG, agent })'),
  );
  check(
    'the lead developer branch lives inside startRun',
    panel
      .slice(panel.indexOf('function startRun('), panel.indexOf('const visibleAgents'))
      .includes('LEAD_DEVELOPER_SLUG'),
  );
  check(
    'the prompt architect branch lives inside startRun',
    panel
      .slice(panel.indexOf('function startRun('), panel.indexOf('const visibleAgents'))
      .includes('PROMPT_ARCHITECT_SLUG'),
  );
  check(
    'panel imports every brief modal',
    panel.includes("from './agents/revenue-scout-brief-modal'") &&
      panel.includes("from './agents/lead-developer-brief-modal'") &&
      panel.includes("from './agents/prompt-architect-brief-modal'"),
  );
  check(
    'panel renders every brief modal',
    panel.includes('<RevenueScoutBriefModal') &&
      panel.includes('<LeadDeveloperBriefModal') &&
      panel.includes('<PromptArchitectBriefModal'),
  );
  check(
    'each brief modal receives the agent of its own kind',
    panel.includes('brief?.kind === REVENUE_SCOUT_SLUG') &&
      panel.includes('brief?.kind === LEAD_DEVELOPER_SLUG') &&
      panel.includes('brief?.kind === PROMPT_ARCHITECT_SLUG') &&
      panel.includes('agent={brief.agent}'),
  );
  check(
    'panel still funnels every entry point through startRun',
    panel.includes('void handleRun(agent);') && /onRun=\{\(agent\) => \{\s*setPassportAgent\(null\);\s*startRun\(agent\);/.test(panel),
  );
  check(
    'the brief reaches the run handler unchanged',
    panel.includes('void handleRun(agent, scoutBrief)') &&
      panel.includes('void handleRun(agent, developerBrief)') &&
      panel.includes('void handleRun(agent, architectBrief)'),
  );

  /* ------------------------ иконки в карточках агентов ------------------- */

  // Карта роль → иконка: слаг — стабильный ключ, поэтому проверяем пары
  // «слаг : компонент», а не порядок строк в файле.
  const iconMap = [
    ['outreach-hunter', 'Crosshair'],
    ['linkedin-scribe', 'PenTool'],
    ['system-doctor', 'Stethoscope'],
    ['migration-guardian', 'ShieldCheck'],
    ['revenue-guardian', 'TrendingUp'],
    ['cto-architect', 'Code2'],
    ['ceo-strategist', 'Briefcase'],
    ['marketing-strategist', 'Megaphone'],
    ['customer-success-officer', 'HeartHandshake'],
    ['meta-orchestrator', 'Network'],
    ['visual-prompt-smith', 'Image'],
    ['revenue-scout', 'Telescope'],
    ['lead-developer', 'FileCode2'],
    ['prompt-architect', 'Wand2'],
    ['ax-designer', 'Braces'],
    ['video-creator', 'Video'],
    ['email-hunter', 'Mail'],
    ['case-study-writer', 'FileText'],
    ['invoice-collector', 'Receipt'],
    ['onboarding-specialist', 'UserCheck'],
    ['video-scripter', 'Film'],
    ['product-manager', 'Briefcase'],
  ] as const;

  const iconModule = read('components/admin/agents/agent-icon.ts');
  const missingIcons = iconMap.filter(
    ([slug, icon]) => !new RegExp(`'${slug}'\\s*:\\s*${icon}\\b`).test(iconModule),
  );
  check(
    'every role slug maps to its lucide icon',
    missingIcons.length === 0,
    missingIcons.map(([slug]) => slug).join(','),
  );
  check('fallback icon is Bot', /AGENT_ICONS\[slug\]\s*\?\?\s*Bot/.test(iconModule));

  const iconAt = panel.indexOf('<AgentGlyph');
  const nameAt = panel.indexOf('{agent.name}');
  check(
    'card renders the icon right before the agent name',
    iconAt !== -1 && nameAt !== -1 && iconAt < nameAt,
  );
  const iconSnippet = panel.slice(iconAt, iconAt + 260);
  check(
    'card icon is 16px and muted',
    iconSnippet.includes('size={16}') && iconSnippet.includes('text-agentos-muted'),
  );
  // Декоративность задаётся один раз в модуле глифа: иначе карточка и паспорт
  // могли бы разойтись в том, читает ли скринридер иконку как текст.
  check('agent glyphs are decorative by default', /'aria-hidden': true/.test(iconModule));
  check(
    'agent name row aligns icon and text vertically',
    /flex items-center gap-1\.5[\s\S]{0,600}<AgentGlyph/.test(panel),
  );
  check('card looks the icon up by slug', panel.includes('slug={agent.slug}'));

  const priority = read('components/admin/agents/priority-dot.ts');
  check(
    'priority dot is shared by the card and the passport',
    priority.includes('PRIORITY_DOT') && passport.includes("from './priority-dot'"),
  );

  /* ------------ бриф «Ведущего разработчика»: статический контракт -------- */

  const leadModalPath = 'components/admin/agents/lead-developer-brief-modal.tsx';
  check(
    'lead developer brief modal file exists',
    existsSync(new URL(`../${leadModalPath}`, import.meta.url)),
  );

  const lead = read(leadModalPath);
  check('lead modal is a client component', lead.includes("'use client'"));
  check(
    'lead modal is a Radix dialog with title and description',
    lead.includes('<Dialog.Title') && lead.includes('<Dialog.Description'),
  );
  check(
    'lead modal close button has a dictionary label',
    lead.includes('aria-label={t.common.close}'),
  );
  check(
    'lead modal uses the shared submit and cancel copy',
    lead.includes('{copy.submit}') && lead.includes('{copy.cancel}'),
  );
  check(
    'lead modal reports validation errors',
    lead.includes('role="alert"') && lead.includes('copy.invalid'),
  );
  check(
    'lead modal blocks a second paid run',
    lead.includes('disabled={isBlocked}') &&
      lead.includes('aria-busy={isRunning}') &&
      lead.includes('if (isBlocked) return;'),
  );
  check(
    'lead modal shows a ThinkingOrb while running',
    lead.includes('ThinkingOrb') && lead.includes('state="working"'),
  );
  check(
    'lead modal caps the request at 2000 and constraints at 500',
    lead.includes('maxLength={2000}') && lead.includes('maxLength={500}'),
  );
  check(
    'lead modal requires ten characters after trim',
    lead.includes('trimmedRequest.length < 10'),
  );
  check(
    'lead modal autofocuses the request textarea',
    lead.includes('autoFocus') && lead.includes('rows={5}'),
  );
  // Иконка вместо эмодзи: UI-правило запрещает эмодзи, а предупреждение нужно.
  check(
    'lead modal warns with an icon, not an emoji',
    lead.includes('<AlertTriangle') && !/\p{Extended_Pictographic}/u.test(lead),
  );
  check(
    'lead modal uses agentos tokens for its shell',
    [
      'rounded-agentos',
      'rounded-control',
      'border-agentos-line',
      'bg-agentos-card',
      'text-agentos-ink',
      'bg-agentos-ink',
      'rounded-full',
    ].every((cls) => lead.includes(cls)),
  );
  check('lead modal has no hex colors', !/#[0-9a-fA-F]{3,8}\b/.test(lead));
  check('lead modal has no dark: overrides', !lead.includes('dark:'));
  // Чип не должен стирать уже написанный запрос — только пустое поле или
  // предыдущую подсказку.
  check(
    'preset chips fill the request only while it is untouched',
    lead.includes('appliedPreset') && lead.includes('trimmed !== appliedPreset'),
  );
  check(
    'lead modal takes its brief type from the client-safe types module',
    lead.includes("from '@/lib/agents/types'") && lead.includes('LeadDeveloperBrief'),
  );
  check(
    'lead modal never imports the server role module',
    !lead.includes("from '@/lib/agents/lead-developer'"),
  );

  /* ----------------------- печатная версия отчёта ------------------------ */

  const result = read('components/admin/agents/agent-result-modal.tsx');
  check('report container has the print id', result.includes('id="printable-agent-report"'));
  check('print handler calls window.print()', result.includes('window.print()'));
  check('footer has the PDF button', result.includes('t.agents.downloadPdf') && result.includes('<Printer'));

  const chain = [
    'agent-result-overlay',
    'agent-result-dialog',
    'agent-result-scroll',
    'agent-report-frame',
    'agent-report-toolbar',
  ];
  const missingChain = chain.filter((cls) => !result.includes(cls));
  check('print chain classes are in the modal markup', missingChain.length === 0, missingChain.join(','));

  const dash = read('components/admin/admin-dashboard.tsx');
  check('admin shell is marked for print', dash.includes('data-admin-shell'));

  const css = read('app/globals.css');
  const printCss = css.slice(css.indexOf('@media print'));
  check('print styles exist', printCss.length > 0, String(printCss.length));
  check('print hides the admin shell and the modal backdrop', printCss.includes('[data-admin-shell]') && printCss.includes('.agent-result-overlay'));
  check(
    'print resets every scroll container above the report',
    ['agent-result-dialog', 'agent-result-scroll', 'agent-report-frame', '#printable-agent-report'].every(
      (selector) => printCss.includes(selector),
    ),
  );
  check('print is black on white', printCss.includes('#000 !important') && printCss.includes('#fff !important'));
  check(
    'print unlocks the Radix body scroll lock',
    /html,\s*body\s*\{[^}]*overflow:\s*visible !important/.test(printCss),
  );

  // Критичная регрессия: печатный контейнер не должен попасть в группу display:none.
  const hiddenRule = /display:\s*none !important;\s*\}/.exec(printCss);
  const hiddenSelectors = hiddenRule ? printCss.slice(hiddenRule.index - 400, hiddenRule.index) : '';
  check('print rule does not hide the report itself', !hiddenSelectors.includes('#printable-agent-report'));
  check('print keeps only the report in the page flow', printCss.includes('@page'));

  /* --------------------------- словари RU + EN --------------------------- */

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check('RU PDF label', ru.agents.downloadPdf === 'Скачать PDF', ru.agents.downloadPdf);
  check('EN PDF label', en.agents.downloadPdf === 'Download PDF', en.agents.downloadPdf);
  check(
    'RU passport copy is complete',
    Boolean(ru.agents.passport.title && ru.agents.passport.subtitle && ru.agents.passport.open),
  );
  check(
    'EN passport copy is complete',
    Boolean(en.agents.passport.title && en.agents.passport.subtitle && en.agents.passport.open),
  );
  check(
    'role names exist in both languages',
    ru.agents.passport.roleNames.worker.length > 0 &&
      ru.agents.passport.roleNames.orchestrator.length > 0 &&
      en.agents.passport.roleNames.worker.length > 0 &&
      en.agents.passport.roleNames.orchestrator.length > 0,
  );

  // Правило UI: подпись кнопки — не длиннее двух слов (RU и EN).
  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  check(
    'button labels stay within two words',
    twoWords(ru.agents.downloadPdf) &&
      twoWords(en.agents.downloadPdf) &&
      twoWords(ru.agents.passport.runButton) &&
      twoWords(en.agents.passport.runButton) &&
      twoWords(ru.agents.passport.history.refresh) &&
      twoWords(en.agents.passport.history.refresh) &&
      twoWords(ru.agents.passport.history.retry) &&
      twoWords(en.agents.passport.history.retry),
  );

  /* --------------------- вкладки паспорта: RU + EN ----------------------- */

  const passportTabsCopy = ['overview', 'stack', 'history'] as const;
  check(
    'passport tab labels exist in both languages',
    passportTabsCopy.every(
      (tab) =>
        ru.agents.passport.tabs[tab].trim().length > 0 &&
        en.agents.passport.tabs[tab].trim().length > 0,
    ) && ru.agents.passport.tabs.label.trim().length > 0 && en.agents.passport.tabs.label.trim().length > 0,
  );
  check(
    'overview and history copy exists in both languages',
    [ru, en].every(
      (dictionary) =>
        dictionary.agents.passport.overview.reports.trim().length > 0 &&
        dictionary.agents.passport.overview.lastRun.trim().length > 0 &&
        dictionary.agents.passport.overview.success.trim().length > 0 &&
        dictionary.agents.passport.overview.schedule.trim().length > 0 &&
        dictionary.agents.passport.history.heading.trim().length > 0 &&
        dictionary.agents.passport.history.empty.trim().length > 0 &&
        dictionary.agents.passport.history.emptyHint.trim().length > 0 &&
        dictionary.agents.passport.history.error.trim().length > 0 &&
        dictionary.agents.passport.history.open.trim().length > 0,
    ),
  );
  check(
    'success hint keeps the denominator',
    ru.agents.passport.overview.successHint(4, 5).includes('4') &&
      ru.agents.passport.overview.successHint(4, 5).includes('5') &&
      en.agents.passport.overview.successHint(4, 5).includes('4') &&
      en.agents.passport.overview.successHint(4, 5).includes('5'),
  );

  /* --------------- словари брифа «Ведущего разработчика» ------------------ */

  const noEmoji = (text: string) => !/\p{Extended_Pictographic}/u.test(text);

  // Инструменты стека приходят id-ами из `lib/agents/tech-stack.ts`, поэтому
  // пропущенная подпись — пустая строка на экране, а не ошибка TypeScript:
  // `Record<StackToolId, ...>` ловит это только при точном литеральном ключе.
  const stackStrings = (dictionary: typeof ru) => [
    ...STACK_TOOL_IDS.flatMap((id) => [
      dictionary.agents.passport.stack.tools[id].label,
      dictionary.agents.passport.stack.tools[id].detail,
    ]),
    dictionary.agents.passport.stack.chainHint,
    dictionary.agents.passport.stack.noTools,
    dictionary.agents.passport.stack.memoryText,
    dictionary.agents.passport.stack.approvalText,
    dictionary.agents.passport.stack.stubText,
  ];

  check(
    'every stack tool is labelled in both languages',
    STACK_TOOL_IDS.every(
      (id) =>
        ru.agents.passport.stack.tools[id].label.trim().length > 0 &&
        ru.agents.passport.stack.tools[id].detail.trim().length > 0 &&
        en.agents.passport.stack.tools[id].label.trim().length > 0 &&
        en.agents.passport.stack.tools[id].detail.trim().length > 0,
    ),
  );
  check(
    'EN stack copy has no Cyrillic',
    !stackStrings(en).some((text) => /[\u0400-\u04FF]/.test(text)),
  );
  check(
    'stack copy is emoji-free in both languages',
    [...stackStrings(ru), ...stackStrings(en)].every(noEmoji),
  );
  check(
    'RU stack copy is translated, not copied',
    ru.agents.passport.stack.noTools !== en.agents.passport.stack.noTools &&
      ru.agents.passport.stack.memoryText !== en.agents.passport.stack.memoryText,
  );

  // Строковые ключи блока: `presets` и `presetAria` проверяются отдельно —
  // у них другая форма, и «непустота» доказывается иначе.
  const leadCopyKeys = [
    'title',
    'subtitle',
    'requestLabel',
    'requestPlaceholder',
    'requestHint',
    'constraintsLabel',
    'constraintsPlaceholder',
    'constraintsHint',
    'contextHint',
    'warning',
    'submit',
    'cancel',
    'invalid',
  ] as const;

  const leadStrings = (copy: typeof ru.agents.leadDeveloper) => [
    ...leadCopyKeys.map((key) => copy[key]),
    ...Object.values(copy.presets),
    copy.presetAria('x'),
  ];

  check(
    'RU lead developer copy is complete',
    leadCopyKeys.every((key) => ru.agents.leadDeveloper[key].trim().length > 0),
  );
  check(
    'EN lead developer copy is complete',
    leadCopyKeys.every((key) => en.agents.leadDeveloper[key].trim().length > 0),
  );
  check(
    'both languages label three presets',
    (['marketplace', 'billing', 'census'] as const).every(
      (key) =>
        ru.agents.leadDeveloper.presets[key].trim().length > 0 &&
        en.agents.leadDeveloper.presets[key].trim().length > 0,
    ),
  );
  check(
    'preset aria label names the action and the example',
    ru.agents.leadDeveloper.presetAria('X').includes('X') &&
      en.agents.leadDeveloper.presetAria('X').includes('X'),
  );
  check(
    'lead developer submit and cancel stay within two words',
    twoWords(ru.agents.leadDeveloper.submit) &&
      twoWords(en.agents.leadDeveloper.submit) &&
      twoWords(ru.agents.leadDeveloper.cancel) &&
      twoWords(en.agents.leadDeveloper.cancel),
  );
  check(
    'lead developer copy is emoji-free in both languages',
    [...leadStrings(ru.agents.leadDeveloper), ...leadStrings(en.agents.leadDeveloper)].every(noEmoji),
  );
  check(
    'EN lead developer copy has no Cyrillic',
    leadStrings(en.agents.leadDeveloper).every((text) => !/[\u0400-\u04FF]/.test(text)),
  );
  check(
    'RU lead developer copy is translated, not copied',
    ru.agents.leadDeveloper.title !== en.agents.leadDeveloper.title &&
      ru.agents.leadDeveloper.subtitle !== en.agents.leadDeveloper.subtitle &&
      ru.agents.leadDeveloper.warning !== en.agents.leadDeveloper.warning,
  );

  /* ------------------------- Battle Card в очереди ------------------------ */

  check(
    'RU battle card copy is complete',
    Boolean(
      ru.actionQueue.battleCard.issue &&
        ru.actionQueue.battleCard.revenueLoss &&
        ru.actionQueue.battleCard.estimate &&
        ru.actionQueue.battleCard.solution &&
        ru.actionQueue.battleCard.loyaltyImpact &&
        ru.actionQueue.battleCard.channel &&
        ru.actionQueue.battleCard.draftLabel &&
        ru.actionQueue.battleCard.channels.phone,
    ),
  );
  check(
    'EN battle card copy is complete',
    Boolean(
      en.actionQueue.battleCard.issue &&
        en.actionQueue.battleCard.revenueLoss &&
        en.actionQueue.battleCard.estimate &&
        en.actionQueue.battleCard.solution &&
        en.actionQueue.battleCard.loyaltyImpact &&
        en.actionQueue.battleCard.channel &&
        en.actionQueue.battleCard.draftLabel &&
        en.actionQueue.battleCard.channels.phone,
    ),
  );
  check(
    'the revenue note is labelled as an estimate in both languages',
    ru.actionQueue.battleCard.estimate === 'оценка' &&
      en.actionQueue.battleCard.estimate === 'estimate',
  );

  const channelKinds = ['telegram', 'instagram', 'email', 'phone', 'website'] as const;
  check(
    'every outreach channel is labelled in both languages',
    channelKinds.every(
      (kind) =>
        Boolean(ru.actionQueue.battleCard.channels[kind]) &&
        Boolean(en.actionQueue.battleCard.channels[kind]),
    ),
  );
  check(
    'battle card button labels stay within two words',
    twoWords(ru.actionQueue.battleCard.copy) &&
      twoWords(en.actionQueue.battleCard.copy) &&
      twoWords(ru.actionQueue.battleCard.copied) &&
      twoWords(en.actionQueue.battleCard.copied),
  );

  const queue = read('components/admin/action-queue.tsx');
  check('the queue reads the battle card from the payload', queue.includes('payload.battleCard'));
  check(
    'the queue copies the draft body, not the relay header',
    queue.includes('battleCard?.draftBody'),
  );
  check(
    'the queue falls back to the plain payload text',
    queue.includes('action.payload.text'),
  );
  check(
    'the queue renders all four battle-card notes',
    queue.includes('battleCard.painPoint') &&
      queue.includes('battleCard.revenueLoss') &&
      queue.includes('battleCard.angle') &&
      queue.includes('battleCard.loyaltyImpact'),
  );
  check('the queue marks the revenue note as an estimate', queue.includes('battleCard.estimate'));
  check('the queue has no hex colors', !/#[0-9a-fA-F]{3,8}\b/.test(queue));
  check('the queue has no dark: overrides', !queue.includes('dark:'));

  /* ------------------- thinking-orbs: индикаторы работы агента ------------------- */

  const orbWrapper = read('components/admin/ThinkingOrb.tsx');
  check('orb: клиентский компонент-обёртка', orbWrapper.includes("'use client'"));
  check(
    'orb: берёт ThinkingOrb из пакета, а не рисует свой canvas',
    orbWrapper.includes("import { ThinkingOrb as Orb } from 'thinking-orbs'"),
  );
  check(
    'orb: пробрасывает state, size, speed и paused',
    ['state', 'size', 'speed', 'paused'].every((prop) =>
      orbWrapper.includes(`${prop}={${prop}}`),
    ),
  );
  check(
    'orb: обязательная подпись и aria-hidden для декорации',
    orbWrapper.includes('label: string') &&
      orbWrapper.includes('decorative?: boolean') &&
      orbWrapper.includes('aria-label={label}') &&
      orbWrapper.includes('aria-hidden={decorative'),
  );
  check(
    'orb: тема остаётся auto — data-theme читает библиотека',
    !orbWrapper.includes('theme={'),
  );

  const gate = read('components/admin/admin-gate.tsx');
  check(
    'gate: крупный working-орб вместо спиннера',
    gate.includes('state="working"') &&
      gate.includes('size={64}') &&
      !gate.includes('Loader2'),
  );

  const aeoCard = read('components/admin/agents/aeo-agent-card.tsx');
  check(
    'aeo card: searching-орб на время сканирования',
    aeoCard.includes('state="searching"') &&
      aeoCard.includes('size={20}') &&
      !aeoCard.includes('Loader2'),
  );

  const reportStatus = read('components/admin/agents/aeo/report-status.tsx');
  check(
    'report status: фаза build показывает solving',
    reportStatus.includes("building ? 'solving' : 'searching'") &&
      reportStatus.includes('copy.building'),
  );

  const orbRunModal = read('components/admin/agents/aeo-agent-run-modal.tsx');
  check(
    'run modal: searching-орб на отправке',
    orbRunModal.includes('state="searching"') && !orbRunModal.includes('Loader2'),
  );

  const orbGrid = read('components/admin/agents-panel.tsx');
  check(
    'agent cards: running показывает working-орб',
    orbGrid.includes('state="working"') && orbGrid.includes('size={20}'),
  );
  const orbNetwork = read('components/admin/agents-network.tsx');
  check('agent network: running показывает working-орб', orbNetwork.includes('state="working"'));

  check(
    'orb copy: фаза сборки описана на RU и EN',
    ru.agents.aeo.building === 'Собираем отчёт…' &&
      en.agents.aeo.building === 'Building the report…',
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
