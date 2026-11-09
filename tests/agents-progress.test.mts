// Прогресс запуска агента: контракт таймлайна, модалки и связки с панелью.
//
// Тест статический (как tests/agents-ui.test.mts): в Node нет DOM, Radix-модалку
// не отрендерить, а печатную верстку браузеры строят по своим правилам.
// Проверяем то, что легко сломать незаметно: порядок пяти стадий, потолок 90%
// без самовольного «100%», доступность полосы, изоляцию от печатной цепочки
// отчёта (PDF-модалка не должна зависеть от прогресса) и строки в двух словарях.
import { existsSync, readFileSync } from 'node:fs';

import { adminMessages } from '../lib/admin-i18n.ts';
import {
  CAP_PERCENT,
  RUN_STAGE_COUNT,
  RUN_STAGE_IDS,
  progressAt,
} from '../components/admin/agents/run-progress-timeline.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const noEmoji = (text: string) => !/\p{Extended_Pictographic}/u.test(text);

try {
  /* --------------------------- таймлайн стадий --------------------------- */

  check(
    'timeline has the five contract stages in order',
    RUN_STAGE_IDS.join(',') === 'preflight,gather,reasoning,drafting,done',
    RUN_STAGE_IDS.join(','),
  );
  check('stage count matches the dictionary tuple', RUN_STAGE_COUNT === 5, String(RUN_STAGE_COUNT));
  check('automatic cap is 90%', CAP_PERCENT === 90, String(CAP_PERCENT));

  const at0 = progressAt(0);
  check('start: pre-flight, single-digit percent', at0.stage === 0 && at0.percent > 0 && at0.percent < 10, JSON.stringify(at0));

  const negative = progressAt(-500);
  check('negative elapsed is clamped to the start', negative.stage === 0 && negative.percent === at0.percent);

  check('1.2 s: data gathering', progressAt(1_200).stage === 1, String(progressAt(1_200).stage));
  check('4 s: LLM reasoning', progressAt(4_000).stage === 2, String(progressAt(4_000).stage));
  check('12 s: drafting action', progressAt(12_000).stage === 3, String(progressAt(12_000).stage));
  check(
    'long run holds on drafting, never on done',
    progressAt(600_000).stage === RUN_STAGE_COUNT - 2,
    String(progressAt(600_000).stage),
  );

  const minutes = progressAt(240_000).percent;
  check('after 4 minutes the bar is close to the cap', minutes > 88 && minutes <= CAP_PERCENT, String(minutes));
  check('percent never crosses the cap', progressAt(10_000_000).percent <= CAP_PERCENT);

  // Полоса не разворачивается назад: каждая следующая точка не ниже предыдущей.
  const samples = [0, 900, 1_200, 3_000, 4_000, 9_000, 12_000, 30_000, 120_000].map(
    (ms) => progressAt(ms).percent,
  );
  check(
    'percent is monotonic',
    samples.every((value, index) => index === 0 || value >= samples[index - 1]),
  );

  /* ------------------------------ модалка -------------------------------- */

  const modalPath = 'components/admin/agents/agent-run-progress-modal.tsx';
  check('progress modal file exists', existsSync(new URL(`../${modalPath}`, import.meta.url)));

  const modal = read(modalPath);
  check('modal is a client component', modal.includes("'use client'"));
  check('modal has an accessible title', modal.includes('<Dialog.Title'));
  check('modal has an accessible description', modal.includes('<Dialog.Description'));
  check('modal exposes a real progressbar role', modal.includes('role="progressbar"'));
  check(
    'progressbar reports its value and value text',
    ['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].every((attr) =>
      modal.includes(attr),
    ),
  );
  check('stage status is announced politely', modal.includes('aria-live="polite"'));
  check(
    'stage icons use ThinkingOrb and lucide-react',
    ['ThinkingOrb', 'CheckCircle2', 'Clock', 'X'].every((icon) => modal.includes(icon)) &&
      modal.includes("from 'lucide-react'"),
  );
  check('stage labels come from the dictionary', modal.includes('copy.stages.map'));
  check('modal drives stages through the timeline', modal.includes('progressAt(') && modal.includes('useRunProgress'));
  check('close button has a dictionary aria-label', modal.includes('aria-label={copy.hide}'));
  check('modal is free of emoji', noEmoji(modal));
  check('modal uses tokens, not hex colors', !/#[0-9a-fA-F]{3,8}\b/.test(modal));

  // Изоляция от печати: прогресс не должен попадать в цепочку print-стилей
  // отчёта, иначе PDF-модалка поедет.
  const printChain = ['agent-result-overlay', 'agent-result-dialog', 'printable-agent-report'];
  check(
    'modal stays outside the report print chain',
    printChain.every((cls) => !modal.includes(cls)),
    printChain.filter((cls) => modal.includes(cls)).join(','),
  );

  /* ------------------------- связка с панелью ---------------------------- */

  const panel = read('components/admin/agents-panel.tsx');
  check(
    'panel imports the progress modal',
    panel.includes("from './agents/agent-run-progress-modal'") &&
      panel.includes('<AgentRunProgressModal'),
  );

  const openAt = panel.indexOf("phase: 'running'");
  // Вызов принимает бриф вторым аргументом (`runAdminAgent(agent.id, brief)`),
  // поэтому ищем имя функции без закрывающей скобки: тест про порядок
  // «прогресс → запрос», а не про точную сигнатуру клиента.
  const requestAt = panel.indexOf('await runAdminAgent(agent.id');
  check(
    'progress opens before the request',
    openAt !== -1 && requestAt !== -1 && openAt < requestAt,
  );
  check(
    'the brief reaches the client call',
    panel.includes('runAdminAgent(agent.id, brief)'),
  );

  const errorAt = panel.indexOf('if (!response.ok) {');
  const errorBody = errorAt === -1 ? '' : panel.slice(errorAt, errorAt + 400);
  check(
    'error path closes the progress instead of faking done',
    errorBody.includes('setRunProgress(null)') && errorBody.includes('setError(response.error)'),
  );

  const doneAt = panel.indexOf("phase: 'done'");
  check(
    'done phase is set only after the response arrived',
    doneAt !== -1 && doneAt > requestAt,
  );
  check(
    'result modal still receives the run (PDF contract preserved)',
    panel.includes('setResult({ agentName: agent.name, run })') &&
      panel.includes('<AgentResultModal'),
  );
  check(
    'dismissed progress is not reopened',
    panel.includes('progressDismissed.current'),
  );
  check(
    'one paid run at a time is still enforced',
    panel.includes('disabled={runningId !== null}') && panel.includes('if (runningId) return;'),
  );

  /* --------------------------- словари RU + EN --------------------------- */

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  const ruStages = ru.agents.runProgress.stages;
  const enStages = en.agents.runProgress.stages;
  check('RU has five stages', ruStages.length === 5, String(ruStages.length));
  check('EN has five stages', enStages.length === 5, String(enStages.length));
  check(
    'EN stage names match the requested contract',
    enStages.join(' -> ') ===
      'Pre-flight Check -> Data Gathering -> LLM Reasoning -> Drafting Action -> Done',
    enStages.join(' -> '),
  );
  check(
    'RU stage names are translated, not copied',
    ruStages.every((label, index) => label.length > 0 && label !== enStages[index]),
    ruStages.join(' -> '),
  );
  check('stages are emoji-free in both languages', [...ruStages, ...enStages].every(noEmoji));
  check(
    'step counter reads naturally in both languages',
    ru.agents.runProgress.stepCounter(2, 5).includes('2') &&
      ru.agents.runProgress.stepCounter(2, 5).includes('5') &&
      en.agents.runProgress.stepCounter(2, 5).includes('2') &&
      en.agents.runProgress.stepCounter(2, 5).includes('5'),
  );
  check(
    'modal copy is complete in both languages',
    [ru, en].every(
      ({ agents }) =>
        Boolean(agents.runProgress.title) &&
        Boolean(agents.runProgress.subtitle) &&
        Boolean(agents.runProgress.waiting) &&
        Boolean(agents.runProgress.hide) &&
        Boolean(agents.runProgress.progressAria('x')),
    ),
  );

  // Правило UI: подпись кнопки — не длиннее двух слов (RU и EN).
  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  check(
    'hide label stays within two words',
    twoWords(ru.agents.runProgress.hide) && twoWords(en.agents.runProgress.hide),
    `${ru.agents.runProgress.hide} / ${en.agents.runProgress.hide}`,
  );

  /* ------------------------------ npm test ------------------------------- */

  const pkg = JSON.parse(read('package.json')) as { scripts: { test: string } };
  check(
    'progress test is wired into npm test',
    pkg.scripts.test.includes('tests/agents-progress.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
