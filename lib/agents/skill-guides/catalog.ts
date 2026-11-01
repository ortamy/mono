import type { SkillDefinition } from './types';

/**
 * Каталог skill-гайдов.
 *
 * Источник методик — `obra/superpowers` (MIT,
 * https://github.com/obra/superpowers). Тексты **адаптированы**, а не скопированы:
 * у ролевых агентов Agent OS нет shell, git, тест-раннера и субагентов, поэтому
 * из оригинала взята только дисциплина («сначала причина», «сначала
 * доказательство», «самый маленький план»), а шаги с инструментами убраны.
 * Оригинальные SKILL.md учат другому исполнителю; дословный копипаст заставил бы
 * модель обещать действия, которых она не может совершить.
 *
 * Триггеры намеренно точные, без regex по инструкции: инструкции задач —
 * админский текст, в котором «проверь» и «check» есть почти всегда, поэтому
 * регулярка давала бы срабатывание на каждом запуске.
 */

export const SKILL_GUIDES_SOURCE = 'https://github.com/obra/superpowers';
export const SKILL_GUIDES_LICENSE = 'MIT';
export const SKILL_GUIDES_ATTRIBUTION =
  'Adapted from obra/superpowers (MIT): https://github.com/obra/superpowers. Method only; no tooling assumptions.';

/** Роль, которая разбирает инциденты: единственная получает debugging-гайд. */
export const SYSTEM_DOCTOR_SLUG = 'system-doctor';

/**
 * Роли, которые в отчёте говорят «исправлено / синхронизировано / всё чисто».
 * Именно им нужен гейт доказательства: остальные роли отчёт не завершают.
 */
export const VERIFICATION_SKILL_SLUGS: ReadonlySet<string> = new Set([
  'system-doctor',
  'qa-inspector',
  'cto-architect',
  'migration-guardian',
]);

/**
 * «Застрял в отладке» для доктора.
 *
 * Его собственные прогоны почти всегда успешны — он разбирает чужие ошибки.
 * Поэтому сигнал не «мои запуски падают», а «в системе повторяется один класс
 * ошибки»: два и больше события в окне корпуса. Чистое окно гайд не включает:
 * отлаживать нечего.
 */
const SYSTEMATIC_DEBUGGING_TEXT = [
  'IRON LAW: no fix without a root cause; a symptom fix is a failure.',
  '1. Root cause. Read errors in full; reproduce from the data: agent, class, first/last',
  'occurrence, count. Name the failing component, not the reporter.',
  '2. Pattern. Find a working run or path; list what differs.',
  '3. Hypothesis. ONE cause + its evidence + the smallest falsifying check. If it fails,',
  'form a NEW hypothesis — never stack fixes.',
  '4. Fix. One change at the source, the check that proves the bug, the proof it fixes it.',
  'After three failed fixes, call the architecture wrong, not a fourth.',
  'If the data cannot establish a root cause, name the missing evidence.',
].join('\n');

/**
 * Гейт доказательства для ролей, которые объявляют результат.
 *
 * Повторяет правило системного доктора «недоступный журнал — не чистое окно»,
 * но для всех «последних шагов»: починки, миграций, QA и CTO-аудита.
 */
const VERIFICATION_BEFORE_COMPLETION_TEXT = [
  'NO COMPLETION CLAIM WITHOUT FRESH EVIDENCE.',
  '1. Name the data fact that proves it: source, date, count.',
  '2. Re-read that source for THIS run. A previous report is not evidence.',
  '3. Missing or unreadable source: write "not verified" and name it. "Probably" and',
  '"looks correct" are banned as conclusions.',
  '4. Claim + evidence together: "0 failures in agent_runs, 2026-10-25..11-01", never "works".',
  'A clean window and an unreadable source are different states — never report the second',
  'as the first.',
].join('\n');

/**
 * Дисциплина плана для Meta-Orchestrator.
 *
 * Планировщик — не отчёт: его ответ — JSON с шагами. Гайд усиливает уже
 * существующий контракт (`expectedOutcome` измерим, шагов не больше восьми), а не
 * вводит новый формат.
 */
const WRITING_PLANS_TEXT = [
  'PLANNING DISCIPLINE.',
  '- Restate the goal and its constraints in one sentence before choosing agents; if it is',
  'ambiguous, state the assumption — do not invent intent.',
  '- Build the smallest plan that moves the goal: no filler agents, no step whose outcome no',
  'later step needs.',
  '- Each step: one task, one catalog owner, one measurable expectedOutcome that owner can',
  'verify from its own data. "Improve conversion" is not measurable.',
  '- Say how each expectedOutcome is verified; if no agent can measure it, say so.',
  '- YAGNI: no step exists only to "also check" something the goal does not need.',
].join('\n');

export const SKILL_GUIDES: readonly SkillDefinition[] = [
  {
    id: 'systematic-debugging',
    title: 'Systematic debugging',
    kind: 'agent',
    priority: 30,
    when: (context) =>
      context.agent.slug === SYSTEM_DOCTOR_SLUG &&
      context.evidence.repeatedErrorClass !== null,
    reason: (context) =>
      context.evidence.repeatedErrorClass
        ? `repeated ${context.evidence.repeatedErrorClass} in the error window`
        : 'repeated error class',
    text: SYSTEMATIC_DEBUGGING_TEXT,
  },
  {
    id: 'verification-before-completion',
    title: 'Verification before completion',
    kind: 'agent',
    priority: 20,
    when: (context) => VERIFICATION_SKILL_SLUGS.has(context.agent.slug),
    reason: (context) => `role ${context.agent.slug} can claim completion`,
    text: VERIFICATION_BEFORE_COMPLETION_TEXT,
  },
  {
    id: 'writing-plans',
    title: 'Writing plans',
    kind: 'planner',
    priority: 10,
    when: () => true,
    reason: () => 'planner path',
    text: WRITING_PLANS_TEXT,
  },
];
