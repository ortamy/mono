// «Паспорт агента» и печатная версия отчёта: контракт UI.
//
// Тест статический и намеренно не рендерит Radix-модалки: в Node нет DOM, а
// печатную верстку браузеры строят по своим правилам. Проверяем то, от чего
// зависят оба экрана и что легко сломать незаметно: id печатного контейнера,
// классы цепочки предков (их сбрасывает `@media print`), вызов window.print(),
// общий обработчик запуска и строки в обоих словарях.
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
  /* ------------------------- паспорт агента ------------------------------ */

  check(
    'passport modal file exists',
    existsSync(new URL('../components/admin/agents/agent-passport-modal.tsx', import.meta.url)),
  );

  const passport = read('components/admin/agents/agent-passport-modal.tsx');
  check('passport shows the agent name as dialog title', passport.includes('<Dialog.Title'));
  check('passport has an accessible description', passport.includes('<Dialog.Description'));
  check('passport shows the full description', passport.includes('agent.description'));
  check(
    'passport shows role, frequency and priority',
    passport.includes('t.agents.passport.roleNames[agent.agentType]') &&
      passport.includes('agent.frequency') &&
      passport.includes('t.agents.priorityNames[agent.priority]'),
  );
  check('passport runs the shared onRun handler', passport.includes('onRun(agent)'));
  check('passport disables run while another agent runs', passport.includes('runningId !== null'));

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
  ] as const;

  const missingIcons = iconMap.filter(
    ([slug, icon]) => !new RegExp(`'${slug}'\\s*:\\s*${icon}\\b`).test(panel),
  );
  check(
    'every role slug maps to its lucide icon',
    missingIcons.length === 0,
    missingIcons.map(([slug]) => slug).join(','),
  );
  check('fallback icon is Bot', /AGENT_ICONS\[slug\]\s*\?\?\s*Bot/.test(panel));

  const iconAt = panel.indexOf('<AgentIcon');
  const nameAt = panel.indexOf('{agent.name}');
  check(
    'card renders the icon right before the agent name',
    iconAt !== -1 && nameAt !== -1 && iconAt < nameAt,
  );
  const iconSnippet = panel.slice(iconAt, iconAt + 260);
  check(
    'card icon is 16px, muted and decorative',
    iconSnippet.includes('size={16}') &&
      iconSnippet.includes('text-agentos-muted') &&
      iconSnippet.includes('aria-hidden="true"'),
  );
  check(
    'agent name row aligns icon and text vertically',
    /flex items-center gap-1\.5[\s\S]{0,600}<AgentIcon/.test(panel),
  );
  check('card looks the icon up by slug', panel.includes('agentIcon(agent.slug)'));

  const priority = read('components/admin/agents/priority-dot.ts');
  check(
    'priority dot is shared by the card and the passport',
    priority.includes('PRIORITY_DOT') && passport.includes("from './priority-dot'"),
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
      twoWords(en.agents.passport.runButton),
  );

  /* ------------------------- Battle Card в очереди ------------------------ */

  check(
    'RU battle card copy is complete',
    Boolean(
      ru.actionQueue.battleCard.pain &&
        ru.actionQueue.battleCard.angle &&
        ru.actionQueue.battleCard.channel &&
        ru.actionQueue.battleCard.draftLabel &&
        ru.actionQueue.battleCard.channels.phone,
    ),
  );
  check(
    'EN battle card copy is complete',
    Boolean(
      en.actionQueue.battleCard.pain &&
        en.actionQueue.battleCard.angle &&
        en.actionQueue.battleCard.channel &&
        en.actionQueue.battleCard.draftLabel &&
        en.actionQueue.battleCard.channels.phone,
    ),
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
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
