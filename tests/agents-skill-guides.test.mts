// Skill-гайды: каталог, селектор, вставка в промпт и границы.
//
// Сеть и Supabase не нужны: стор в файловом режиме, доказательство для
// systematic-debugging — два упавших прогона в data/agent-runs.json.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-skill-guides-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const store = await import('../lib/agents/store.ts');
const catalog = await import('../lib/agents/skill-guides/catalog.ts');
const select = await import('../lib/agents/skill-guides/select.ts');
const guides = await import('../lib/agents/skill-guides/index.ts');
const {
  buildExecutivePrompt,
  buildLifecyclePrompt,
  buildPromptWithLiveData,
  buildVisualAuditPrompt,
} = await import('../lib/agents/executive.ts');
const orchestrator = await import('../lib/agents/orchestrator.ts');

const occurrences = (text: string, needle: string): number => {
  let count = 0;
  let index = text.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = text.indexOf(needle, index + needle.length);
  }
  return count;
};

try {
  // --- Каталог -------------------------------------------------------------
  const guideIds = catalog.SKILL_GUIDES.map((guide) => guide.id).join(',');
  check('three guides in the catalog', catalog.SKILL_GUIDES.length === 3, guideIds);
  check(
    'guide ids are stable',
    guideIds === 'systematic-debugging,verification-before-completion,writing-plans',
    guideIds,
  );
  check(
    'two agent guides plus one planner guide',
    catalog.SKILL_GUIDES.filter((guide) => guide.kind === 'agent').length === 2 &&
      catalog.SKILL_GUIDES.filter((guide) => guide.kind === 'planner').length === 1,
  );
  check('license is MIT', catalog.SKILL_GUIDES_LICENSE === 'MIT');
  check(
    'attribution names the upstream repo',
    catalog.SKILL_GUIDES_ATTRIBUTION.includes('obra/superpowers') &&
      catalog.SKILL_GUIDES_ATTRIBUTION.includes('MIT'),
  );

  const agentGuides = catalog.SKILL_GUIDES.filter((guide) => guide.kind === 'agent');
  const plannerGuide = catalog.SKILL_GUIDES.find((guide) => guide.kind === 'planner');
  const agentTextChars = agentGuides.reduce((sum, guide) => sum + guide.text.length, 0);
  check(
    'agent guides are bounded',
    agentGuides.every((guide) => guide.text.length <= 700),
    String(Math.max(...agentGuides.map((guide) => guide.text.length))),
  );
  check(
    'agent guides fit the shared budget',
    agentTextChars <= guides.SKILL_GUIDE_MAX_CHARS,
    `${agentTextChars}/${guides.SKILL_GUIDE_MAX_CHARS}`,
  );
  check(
    'planner guide is bounded',
    Boolean(plannerGuide) && (plannerGuide?.text.length ?? 0) <= 600,
    String(plannerGuide?.text.length ?? -1),
  );

  const banned = ['npm test', 'git ', 'subagent', 'child_process', 'bash', 'shell'];
  check(
    'guides do not promise tools the agents lack',
    catalog.SKILL_GUIDES.every((guide) =>
      banned.every((word) => !guide.text.toLowerCase().includes(word)),
    ),
  );

  // --- Селектор ------------------------------------------------------------
  const agents = await store.listAgents();
  const tasks = await store.listTasks();
  const doctor = agents.find((agent) => agent.slug === 'system-doctor');
  const doctorTask = tasks.find((task) => task.agentSlug === 'system-doctor') ?? null;
  const qa = agents.find((agent) => agent.slug === 'qa-inspector');
  const ceo = agents.find((agent) => agent.slug === 'ceo-strategist');
  if (!doctor || !qa || !ceo) throw new Error('seed agents are missing');

  const cleanEvidence = { errorEvents: 0, repeatedErrorClass: null };
  const repeatedEvidence = { errorEvents: 3, repeatedErrorClass: 'provider_unavailable' };
  const client = { slug: 'client-reception', category: 'client' as const };

  const cleanSelection = select.selectSkills({
    agent: doctor,
    task: doctorTask,
    evidence: cleanEvidence,
  });
  check(
    'clean corpus keeps verification only',
    cleanSelection.map((item) => item.id).join(',') === 'verification-before-completion',
    cleanSelection.map((item) => item.id).join(','),
  );
  check(
    'clean corpus never adds debugging',
    !cleanSelection.some((item) => item.id === 'systematic-debugging'),
  );

  const repeatedSelection = select.selectSkills({
    agent: doctor,
    task: doctorTask,
    evidence: repeatedEvidence,
  });
  check(
    'repeated error class adds debugging first',
    repeatedSelection.map((item) => item.id).join(',') ===
      'systematic-debugging,verification-before-completion',
    repeatedSelection.map((item) => item.id).join(','),
  );
  check(
    'reason names the repeated class',
    (repeatedSelection[0]?.reason ?? '').includes('provider_unavailable'),
    repeatedSelection[0]?.reason,
  );

  check(
    'qa-inspector always gets verification',
    select
      .selectSkills({ agent: qa, task: null, evidence: cleanEvidence })
      .map((item) => item.id)
      .join(',') === 'verification-before-completion',
  );
  check(
    'ceo-strategist gets no guides',
    select.selectSkills({ agent: ceo, task: null, evidence: cleanEvidence }).length === 0,
  );
  check(
    'client-tenant agents get no guides',
    select.selectSkills({ agent: client, task: null, evidence: repeatedEvidence }).length === 0,
  );
  check(
    'selection is capped',
    repeatedSelection.length <= guides.SKILL_GUIDE_MAX_ACTIVE,
    String(repeatedSelection.length),
  );

  check(
    'one-off error class is not a loop',
    select.evidenceFromErrorPatterns([{ errorClass: 'timeout', count: 1 }], 1)
      .repeatedErrorClass === null,
  );
  check(
    'repeated class wins the evidence',
    select.evidenceFromErrorPatterns(
      [
        { errorClass: 'timeout', count: 1 },
        { errorClass: 'provider_unavailable', count: 2 },
      ],
      3,
    ).repeatedErrorClass === 'provider_unavailable',
  );

  // --- Сборка блока --------------------------------------------------------
  const block = select.buildSkillsBlock(repeatedSelection);
  check('block has the attribution header', block.includes('obra/superpowers'));
  check('block lists both guides', block.includes('### systematic-debugging') && block.includes('### verification-before-completion'));
  check('block stays bounded', block.length <= guides.SKILL_GUIDE_MAX_CHARS + 600, String(block.length));
  check('block is detectable', select.hasSkillsBlock(block));

  const emptyApplied = guides.withSkills({ system: 'BASE', user: 'U' }, []);
  check('empty selection leaves the request untouched', emptyApplied.system === 'BASE' && emptyApplied.user === 'U');
  check('empty selection records nothing', emptyApplied.skills === undefined);

  const applied = guides.withSkills({ system: 'BASE', user: 'U' }, repeatedSelection);
  const appliedTwice = guides.withSkills(applied, repeatedSelection);
  check('skills are appended to system', applied.system.startsWith('BASE') && applied.system.includes('ACTIVE SKILLS'));
  check('skills are recorded for audit', JSON.stringify(applied.skills) === JSON.stringify(['systematic-debugging', 'verification-before-completion']));
  check('injection is idempotent', appliedTwice.system === applied.system);
  check('header is inserted once', occurrences(applied.system, 'ACTIVE SKILLS') === 1);

  // --- Промпт системного доктора ------------------------------------------
  const cleanPrompt = await buildPromptWithLiveData(doctor, doctorTask);
  check('doctor clean prompt has verification', cleanPrompt.system.includes('verification-before-completion'));
  check('doctor clean prompt has no debugging', !cleanPrompt.system.includes('systematic-debugging'));
  check(
    'doctor clean prompt records skills',
    (cleanPrompt.skills ?? []).join(',') === 'verification-before-completion',
    (cleanPrompt.skills ?? []).join(','),
  );

  const now = Date.now();
  writeFileSync(
    join(dir, 'agent-runs.json'),
    JSON.stringify(
      [
        {
          id: 'skill-guide-run-1',
          agentId: doctor.id,
          status: 'failed',
          outputText: '',
          valueGenerated: false,
          error: '503 Provider returned error',
          feedbackRating: null,
          feedbackText: null,
          createdAt: new Date(now - 60 * 60 * 1000).toISOString(),
        },
        {
          id: 'skill-guide-run-2',
          agentId: doctor.id,
          status: 'failed',
          outputText: '',
          valueGenerated: false,
          error: '502 bad gateway',
          feedbackRating: null,
          feedbackText: null,
          createdAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
        },
      ],
      null,
      2,
    ),
  );

  const dirtyPrompt = await buildPromptWithLiveData(doctor, doctorTask);
  check('repeated error class triggers debugging', dirtyPrompt.system.includes('systematic-debugging'));
  check('trigger reason names the class', dirtyPrompt.system.includes('provider_unavailable'));
  check(
    'both guides fit the prompt',
    (dirtyPrompt.skills ?? []).join(',') ===
      'systematic-debugging,verification-before-completion',
    (dirtyPrompt.skills ?? []).join(','),
  );
  check('guidance goes to system, corpus stays in user', dirtyPrompt.user.includes('<<<ERROR_CORPUS_START>>>') && !dirtyPrompt.user.includes('ACTIVE SKILLS'));
  check('doctor prompt inserts the header once', occurrences(dirtyPrompt.system, 'ACTIVE SKILLS') === 1);

  // --- Остальные пути ------------------------------------------------------
  const scout = agents.find((agent) => agent.slug === 'competitor-scout');
  if (!scout) throw new Error('competitor-scout is missing from the seed');
  const base = buildExecutivePrompt(scout, null);
  const live = await buildPromptWithLiveData(scout, null);
  check('untriggered system is byte-identical', live.system === base.system);
  check('untriggered user is byte-identical', live.user === base.user);
  check('untriggered run records no skills', live.skills === undefined);

  const qaPrompt = await buildPromptWithLiveData(qa, null);
  check('qa prompt gets verification', qaPrompt.system.includes('verification-before-completion'));
  check(
    'qa prompt records the guide',
    (qaPrompt.skills ?? []).join(',') === 'verification-before-completion',
  );

  const ui = agents.find((agent) => agent.slug === 'ui-auditor');
  if (!ui) throw new Error('ui-auditor is missing from the seed');
  check('visual audit prompt has no guides', !buildVisualAuditPrompt(ui, null, null).system.includes('ACTIVE SKILLS'));

  const support = agents.find((agent) => agent.slug === 'support-concierge');
  if (!support) throw new Error('support-concierge is missing from the seed');
  const lifecycle = buildLifecyclePrompt(support, null, {
    accountId: null,
    accountName: 'Test Clinic',
    reason: 'test',
    context: 'facts',
  });
  check('lifecycle prompt has no guides', !lifecycle.system.includes('ACTIVE SKILLS'));

  // --- Планировщик ---------------------------------------------------------
  const planPrompt = orchestrator.buildPlanPrompt('Поднять конверсию лендинга', agents);
  check('planner gets the writing-plans guide', planPrompt.system.includes('PLANNING DISCIPLINE'));
  check('planner keeps the JSON contract', planPrompt.system.includes('Return ONLY one JSON object'));
  check(
    'JSON contract stays before the guide',
    planPrompt.system.indexOf('Return ONLY one JSON object') <
      planPrompt.system.indexOf('PLANNING DISCIPLINE'),
  );
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
