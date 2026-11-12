// Админка: заглушки идут первыми в списке агентов.
//
// Тест статический и чистый: DOM и Supabase не нужны, файловый стор уводится во
// временную папку. Он ловит четыре вещи, которые не видно в диффе:
//   • порядок: заглушки в начале, рабочий ростер не перетасован, входной массив
//     не мутируется;
//   • стык с панелью: `agents-panel` действительно применяет
//     `sortAgentsForAdmin` к `visibleAgents`, а не держит его «на будущее»;
//   • карточку Phase 9: сид, слаг в `STUB_AGENT_SLUGS`, блокировка планировщика;
//   • миграцию 124: роль, самозапись в журнал, отсутствие товара витрины и текст,
//     который не разъехался с сидом.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const dir = mkdtempSync(join(tmpdir(), 'mono-agents-order-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { isOrchestratableAgent, isStubAgent, PET_PROJECT_VALIDATOR_SLUG } = await import(
  '../lib/agents/types.ts'
);
const { sortAgentsForAdmin } = await import('../lib/agents/order.ts');
const store = await import('../lib/agents/store.ts');

try {
  /* -------------------------------- порядок -------------------------------- */

  const agents = await store.listAgents();
  const sourceSlugs = agents.map((agent) => agent.slug).join(',');
  const ordered = sortAgentsForAdmin(agents);

  const stubIndexes = ordered.map((agent, index) => (isStubAgent(agent.slug) ? index : -1)).filter((index) => index >= 0);
  const workingIndexes = ordered
    .map((agent, index) => (isStubAgent(agent.slug) ? -1 : index))
    .filter((index) => index >= 0);

  check(
    'every stub comes before every working agent',
    stubIndexes.length > 0 &&
      workingIndexes.length > 0 &&
      Math.max(...stubIndexes) < Math.min(...workingIndexes),
    `${stubIndexes.length} stubs / ${workingIndexes.length} working`,
  );
  check(
    'the roster keeps every agent',
    ordered.length === agents.length &&
      new Set(ordered.map((agent) => agent.slug)).size === new Set(agents.map((agent) => agent.slug)).size,
  );

  const workingBefore = agents.filter((agent) => !isStubAgent(agent.slug)).map((agent) => agent.slug);
  const workingAfter = ordered.filter((agent) => !isStubAgent(agent.slug)).map((agent) => agent.slug);
  check(
    'working agents keep the source order',
    workingBefore.join(',') === workingAfter.join(','),
  );

  const stubsBefore = agents.filter((agent) => isStubAgent(agent.slug)).map((agent) => agent.slug);
  const stubsAfter = ordered.filter((agent) => isStubAgent(agent.slug)).map((agent) => agent.slug);
  check('stubs keep their relative order too', stubsBefore.join(',') === stubsAfter.join(','));

  check(
    'the source array is not mutated',
    agents.map((agent) => agent.slug).join(',') === sourceSlugs,
  );

  /* --------------------------- чистая функция ------------------------------ */

  const mixed = [{ slug: 'night-shift' }, { slug: 'eval-agent' }, { slug: 'crawler' }, { slug: 'pet-project-validator' }];
  check(
    'stubs are hoisted, everything else stays put',
    sortAgentsForAdmin(mixed)
      .map((agent) => agent.slug)
      .join(',') === 'eval-agent,pet-project-validator,night-shift,crawler',
    sortAgentsForAdmin(mixed).map((agent) => agent.slug).join(','),
  );
  check('no stubs means no reorder', sortAgentsForAdmin([{ slug: 'a' }, { slug: 'b' }]).map((x) => x.slug).join(',') === 'a,b');
  check('all stubs means no reorder', sortAgentsForAdmin([{ slug: 'eval-agent' }, { slug: 'client-concierge' }]).map((x) => x.slug).join(',') === 'eval-agent,client-concierge');
  check('empty list stays empty', sortAgentsForAdmin([]).length === 0);
  check('the input is not mutated by the helper', mixed.map((agent) => agent.slug).join(',') === 'night-shift,eval-agent,crawler,pet-project-validator');

  /* ------------------------------ панель ----------------------------------- */

  const panel = read('components/admin/agents-panel.tsx');
  check(
    'the panel imports the shared ordering',
    panel.includes("import { sortAgentsForAdmin } from '@/lib/agents/order'"),
  );
  check(
    'the panel wraps visibleAgents in the ordering',
    panel.includes('const visibleAgents = sortAgentsForAdmin(') &&
      panel.includes("(priorityFilter === 'all' || agent.priority === priorityFilter)"),
  );
  // Сетка и граф читают один и тот же `visibleAgents`: отдельной сортировки для
  // графа быть не должно, иначе две визуализации покажут разные порядки.
  check(
    'the network view reuses the same ordered list',
    panel.includes('const networkWorkers = visibleAgents.filter('),
  );

  /* --------------------------- карточка Phase 9 ---------------------------- */

  const card = agents.find((agent) => agent.slug === PET_PROJECT_VALIDATOR_SLUG);
  check('the validator card is seeded', Boolean(card), JSON.stringify(card));
  check(
    'the card is an internal on-demand worker, idle',
    card?.name === 'Pet Project Idea Validator' &&
      card?.category === 'internal' &&
      card?.priority === 'on-demand' &&
      card?.frequency === 'As needed' &&
      card?.status === 'idle' &&
      card?.agentType === 'worker',
    JSON.stringify(card),
  );
  check('the card is a stub, so runs stay blocked', isStubAgent(PET_PROJECT_VALIDATOR_SLUG));
  check(
    'the card stays out of orchestrator plans',
    card ? !isOrchestratableAgent(card) : false,
  );
  check(
    'the card describes the validator, not a generic report',
    Boolean(card?.description.includes('Product Hunt')) &&
      Boolean(card?.description.includes('Reddit')) &&
      Boolean(card?.description.includes('стоит ли это кодить')),
    card?.description ?? '',
  );

  /* ----------------------------- миграция 124 ------------------------------ */

  const migration = read('supabase/migrations/124_pet_project_validator_stub.sql');
  check(
    'migration 124 seeds the same slug and card fields',
    migration.includes(`'${PET_PROJECT_VALIDATOR_SLUG}'`) &&
      migration.includes("'Pet Project Idea Validator'") &&
      migration.includes("'internal'") &&
      migration.includes("'on-demand'") &&
      migration.includes("'worker'"),
  );
  check(
    'migration 124 self-records in the ledger',
    migration.includes("values ('124', '124_pet_project_validator_stub')") &&
      /insert\s+into\s+public\.applied_migrations[\s\S]{0,120}?'124'/.test(migration),
  );
  check(
    'migration 124 ships no marketplace product or tier',
    !/insert\s+into\s+public\.marketplace_products/i.test(migration) &&
      !/insert\s+into\s+public\.marketplace_tiers/i.test(migration),
  );
  check(
    'migration 124 keeps the description in sync with the seed',
    Boolean(card) && migration.includes(card ? card.description : 'missing'),
  );
  check(
    'migration 124 does not reset the runtime status',
    !/set[\s\S]{0,200}?status\s*=\s*excluded\.status/i.test(migration),
  );

  /* --------------------------- документ бэклога ---------------------------- */

  const backlog = read('docs/01-product/BACKLOG.md');
  check('the backlog keeps Phase 9', backlog.includes('## Phase 9: Pet Project Idea Validator'));
  check(
    'the backlog names the stub slug and the lock',
    backlog.includes(PET_PROJECT_VALIDATOR_SLUG) &&
      backlog.includes('Requires $5,000 MRR and paid APIs (Reddit, Product Hunt, Trend data)'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
