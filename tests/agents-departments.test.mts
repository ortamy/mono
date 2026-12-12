// Карта отделов для графа «Agent Network».
//
// Тест статический и чистый: DOM не нужен, файловый стор уводится во временную
// папку. Он ловит дрейф, который не видно в диффе:
//   • каждый worker из реестра получил отдел, orchestrator в отдел не попадает;
//   • новые роли из миграций не остаются в `other`;
//   • неизвестный слаг честно падает в `other`, а пустой `other` не рисуется;
//   • факты отдела считают только реальные данные, без composite health score.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-agents-departments-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const {
  AGENT_DEPARTMENTS,
  DEPARTMENT_IDS,
  DEPARTMENT_ORDER,
  departmentFacts,
  departmentFor,
  groupAgentsByDepartment,
} = await import('../lib/agents/departments.ts');
const store = await import('../lib/agents/store.ts');

try {
  const agents = await store.listAgents();
  const workers = agents.filter((agent) => agent.agentType !== 'orchestrator');
  const orchestrators = agents.filter((agent) => agent.agentType === 'orchestrator');

  check('seven departments plus other in order', DEPARTMENT_ORDER.join(',') === 'strategy,growth,content,sales,engineering,security,finance,other');
  check('seven known departments', DEPARTMENT_IDS.length === 7);
  check('roster is seeded', workers.length >= 50, String(workers.length));
  check('orchestrator is not a department', orchestrators.length === 1 && orchestrators[0].slug === 'meta-agent');

  const unmapped = workers.filter((agent) => departmentFor(agent.slug) === 'other');
  check('every worker has a department', unmapped.length === 0, unmapped.map((agent) => agent.slug).join(','));

  const knownIds = new Set(DEPARTMENT_ORDER);
  const badValues = Object.entries(AGENT_DEPARTMENTS).filter(([, id]) => !knownIds.has(id));
  check('every mapped department id is known', badValues.length === 0, badValues.map(([slug]) => slug).join(','));

  // Четыре роли живут только в миграциях и не попадают в файловый `listAgents`,
  // поэтому проверяем их отдельно: именно они легче всего выпадают из карты.
  const migrationOnly = [
    'growth-advisor',
    'legal-doc-analyzer',
    'omnichannel-support',
    'outbound-sales-hunter',
  ];
  check(
    'migration-only roles are mapped',
    migrationOnly.every((slug) => departmentFor(slug) !== 'other'),
    migrationOnly.filter((slug) => departmentFor(slug) === 'other').join(','),
  );

  check('unknown slug falls back to other', departmentFor('brand-new-role') === 'other');

  const groups = groupAgentsByDepartment(workers);
  check('known departments are always present', DEPARTMENT_IDS.every((id) => groups.some((group) => group.id === id)));
  check('empty other is hidden', !groups.some((group) => group.id === 'other' && group.agents.length === 0));
  check('grouping keeps every worker exactly once', groups.reduce((sum, group) => sum + group.agents.length, 0) === workers.length);

  const withUnknown = groupAgentsByDepartment([...workers, { slug: 'brand-new-role' }]);
  check(
    'unknown slug appears in other',
    withUnknown.some((group) => group.id === 'other' && group.agents.some((agent) => agent.slug === 'brand-new-role')),
  );

  const facts = departmentFacts(
    [
      {
        id: 'a',
        priority: 'critical',
        status: 'running',
        lastRunAt: '2026-01-01T00:00:00.000Z',
        runsCount: 3,
        valueCount: 1,
        recentRuns: [{ status: 'success' }],
      },
      {
        id: 'b',
        priority: 'routine',
        status: 'idle',
        lastRunAt: null,
        runsCount: 0,
        valueCount: 0,
        recentRuns: [{ status: 'failed' }],
      },
      {
        id: 'c',
        priority: 'on-demand',
        status: 'idle',
        lastRunAt: null,
        runsCount: 0,
        valueCount: 0,
        recentRuns: [],
      },
    ],
  );
  check(
    'facts count total, critical, running and no-runs',
    facts.total === 3 && facts.critical === 1 && facts.running === 1 && facts.noRuns === 2,
    JSON.stringify(facts),
  );
  check('facts count a failed last run', facts.failed === 1);
  check(
    'local running id is counted without mutating status',
    departmentFacts(
      [
        {
          id: 'local',
          priority: 'routine',
          status: 'idle',
          lastRunAt: null,
          runsCount: 0,
          valueCount: 0,
          recentRuns: [],
        },
      ],
      'local',
    ).running === 1,
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
