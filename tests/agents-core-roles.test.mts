// Роли Phase 2 (миграция 075) и «Prompt Architect» (076): промпты, сид, задачи и
// запуск с моком LLM.
//
// Тест не ходит в сеть: OpenRouter и сайты подменены `globalThis.fetch`. Он
// проверяет три вещи, которые ломаются молча:
//   1. у каждой роли есть контракт ответа, а не общий отчёт совета директоров;
//   2. карточка и задача в файловом сиде совпадают с текстом `lib/agents/prompts`;
//   3. `runAgentReport` действительно доходит до модели и возвращает отчёт,
//      а не падает на фетчере данных или пустой задаче.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-core-roles-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_PROMPTBOOKS_STORE_DIR = dir;
process.env.MONO_ACCOUNT_STORE = join(dir, 'accounts.json');
process.env.MONO_PAYMENTS_STORE = join(dir, 'payments.json');
process.env.MONO_LEADS_STORE = join(dir, 'leads.json');
process.env.MONO_OUTREACH_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;
process.env.OPENROUTER_API_KEY = 'test-key';

// Проспект без email — единственный вход email-hunter. Файл кладём до импорта
// стора: список проспектов читается лениво, но путь вычисляется при импорте.
writeFileSync(
  join(dir, 'outreach-prospects.json'),
  JSON.stringify([
    {
      id: 'p1',
      campaign: 'mvp',
      companyName: 'Клиника Тест',
      city: 'Тбилиси',
      category: 'клиника',
      website: 'https://clinic.example',
      email: '',
      phone: '',
      instagram: '',
      locale: 'ru',
      siteTitle: '',
      siteDescription: '',
      notes: '',
      status: 'new',
      dedupeKey: 'p1',
      createdAt: '2026-01-01T00:00:00.000Z',
      enrichedAt: null,
    },
  ]),
  'utf8',
);

const { ROLE_SEEDS, ROLE_PROMPTS, rolePromptFor } = await import('../lib/agents/prompts/index.ts');
const { STUB_AGENT_SLUGS, isOrchestratableAgent } = await import('../lib/agents/types.ts');
const { buildExecutivePrompt, runAgentReport } = await import('../lib/agents/executive.ts');
const store = await import('../lib/agents/store.ts');
const { formatTenantBlock } = await import('../lib/agents/tenant.ts');

const MIGRATION = readFileSync('supabase/migrations/075_core_agent_roles.sql', 'utf8');
const LEDGER = readFileSync('supabase/migrations/042_migration_guardian.sql', 'utf8');

/* ------------------------------ мок сети ------------------------------- */

const FORM_HEADINGS: Record<string, string> = {
  'video-creator': '## Хук',
  'video-scripter': '## Три хука',
  'email-hunter': '## Найдено',
  'case-study-writer': '## Клиент',
  'invoice-collector': '## Черновики писем',
  'onboarding-specialist': '## Застряли',
  'product-manager': '## Сигналы',
  'client-hr-hunter': '## Цели',
  'client-aeo-auditor': '## Что проверено',
  'prompt-architect': '## PHASE 1 — INVESTIGATION',
  'ax-designer': '## Паспорт задачи',
  'token-optimizer': '## Сводка',
  'ai-financial-analyst': '## Паспорт модели',
};

const HOMEPAGE = `<!doctype html><html><head>
<title>Clinic Test</title>
<meta name="description" content="Стоматология в Тбилиси">
<script type="application/ld+json">{"@type":"Organization","sameAs":["https://t.me/clinic"]}</script>
</head><body><h1>Клиника Тест</h1><h2>Как записаться?</h2>
<a href="https://instagram.com/clinic">Instagram</a>
<a href="mailto:info@clinic.example">info@clinic.example</a></body></html>`;

function response(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
    },
    text: async () => body,
    json: async () => JSON.parse(body),
    body: undefined,
  } as unknown as Response;
}

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (url.includes('openrouter.ai')) {
    return response(
      JSON.stringify({ choices: [{ message: { content: '# Тестовый отчёт\n\n## Сводка\nМок.' } }] }),
    );
  }
  if (url.includes('robots.txt')) return response('User-agent: GPTBot\nSitemap: https://x/sitemap.xml');
  if (url.includes('llms.txt')) return response('# llms.txt');
  if (url.includes('sitemap.xml')) return response('<urlset><url><loc>https://x/</loc></url></urlset>');
  return response(HOMEPAGE);
}) as typeof fetch;

/* ----------------------------- контракты ------------------------------- */

try {
  check('thirteen roles are registered', ROLE_SEEDS.length === 13, String(ROLE_SEEDS.length));
  check(
    'every role has a prompt spec',
    ROLE_SEEDS.every((seed) => Boolean(rolePromptFor(seed.slug))),
  );

  const tooLong = ROLE_SEEDS.filter(
    (seed) => seed.description.length > 400 || seed.instruction.length > 1000,
  );
  check('descriptions fit 400 and instructions fit 1000 chars', tooLong.length === 0, tooLong.map((r) => r.slug).join(','));

  const agents = await store.listAgents();
  const tasks = await store.listTasks();

  for (const seed of ROLE_SEEDS) {
    const agent = agents.find((row) => row.slug === seed.slug);
    const task = tasks.find((row) => row.agentId === agent?.id);
    check(`${seed.slug}: seeded card and task`, Boolean(agent) && Boolean(task));
    if (!agent || !task) continue;

    const prompt = buildExecutivePrompt(agent, task);
    check(
      `${seed.slug}: prompt uses the role contract`,
      prompt.system.includes('Формат ответа') &&
        prompt.system.includes(FORM_HEADINGS[seed.slug]) &&
        prompt.user.includes(seed.instruction),
    );
    check(
      `${seed.slug}: not the generic board report`,
      !prompt.system.includes('## Рекомендации') ||
        prompt.system.includes(FORM_HEADINGS[seed.slug]),
    );
  }

  /*
   * Заглушки — это роли, у которых нет рантайма. Список — контракт трёх мест:
   * карточка в админке (бейдж «В разработке» + выключенная кнопка), паспорт и
   * граф (`disabledSlugs`), роут запуска (409). Поэтому проверяем точный набор,
   * а не «хотя бы одну»: забытый слаг вернул бы роль в планировщик.
   *
   * Три слага вертикалей (`legal-doc-analyzer`, `omnichannel-support`,
   * `outbound-sales-hunter`) добавлены как анонсы витрины: карточек ролей в
   * админке у них пока нет, но список — единственный гейт, который делает их
   * публичные карточки непродаваемыми.
   *
   * `pet-project-validator` — Phase 9 бэклога (миграция 124): карточка-анонс в
   * админке без товара витрины. Слаг здесь потому, что рантайма нет: без него
   * кнопка «Запустить» позвала бы общий промпт совета директоров на выдуманный
   * отчёт о спросе.
   */
  check(
    'only the announced roles remain stubs',
    STUB_AGENT_SLUGS.join(',') ===
      'client-concierge,customer-insights,eval-agent,legal-doc-analyzer,omnichannel-support,outbound-sales-hunter,pet-project-validator',

    STUB_AGENT_SLUGS.join(','),
  );
  const announced = agents.find((row) => row.slug === 'customer-insights');
  check(
    'customer-insights card is seeded as an internal on-demand worker',
    announced?.category === 'internal' &&
      announced?.priority === 'on-demand' &&
      announced?.status === 'idle',
    JSON.stringify(announced),
  );
  check(
    'customer-insights stays out of orchestrator plans',
    announced ? !isOrchestratableAgent(announced) : false,
  );
  /*
   * Eval Agent — второй анонс того же контракта: карточка есть, запуска нет.
   * Проверяем сид и блокировку планировщика, иначе роль вернулась бы в шаги
   * оркестратора и сожгла бюджет на выдуманную оценку качества.
   */
  const evalAgent = agents.find((row) => row.slug === 'eval-agent');
  check(
    'eval-agent card is seeded as an internal on-demand worker',
    evalAgent?.category === 'internal' &&
      evalAgent?.priority === 'on-demand' &&
      evalAgent?.status === 'idle' &&
      evalAgent?.name === 'Eval Agent',
    JSON.stringify(evalAgent),
  );
  check(
    'eval-agent stays out of orchestrator plans',
    evalAgent ? !isOrchestratableAgent(evalAgent) : false,
  );
  check(
    'the registry exposes a budget for every role',
    ROLE_SEEDS.every((seed) => (ROLE_PROMPTS[seed.slug]?.maxTokens ?? 0) >= 1400),
  );

  /* --------------------------- клиентский тенант -------------------------- */

  const fallbackTenant = {
    accountId: null,
    businessName: '',
    websiteUrl: 'https://getmono.site',
    knowledge: '',
    source: 'fallback' as const,
  };
  const aeoAgent = agents.find((row) => row.slug === 'client-aeo-auditor');
  const aeoTask = tasks.find((row) => row.agentId === aeoAgent?.id);
  if (aeoAgent && aeoTask) {
    const prompt = buildExecutivePrompt(aeoAgent, aeoTask, fallbackTenant);
    check(
      'client fallback is announced in the prompt',
      prompt.user.includes('клиент не выбран') && prompt.user.includes('fallback'),
    );
  } else {
    check('client fallback is announced in the prompt', false);
  }

  const tenantBlock = formatTenantBlock({
    accountId: 'acc-1',
    businessName: 'Клиника Тест',
    websiteUrl: 'https://clinic.example',
    knowledge: 'Стоматология, Тбилиси',
    source: 'account',
  });
  check('tenant block is used for a real client', tenantBlock.includes('Клиника Тест'));

  /* ------------------------------ миграция ------------------------------- */

  /**
   * «Prompt Architect», «AX-дизайнер», «Token Cost Optimizer» и «AI Financial
   * Analyst» живут в том же реестре ролей, но засеваются миграциями 076, 078,
   * 094 и 098, а не 075. Сверку их констант с SQL держат отдельные тесты; здесь
   * эти роли исключены, иначе проверка дрейфа 075 отвечала бы за чужие миграции.
   */
  const PHASE2_ROLE_SEEDS = ROLE_SEEDS.filter(
    (seed) =>
      seed.slug !== 'prompt-architect' &&
      seed.slug !== 'ax-designer' &&
      seed.slug !== 'token-optimizer' &&
      seed.slug !== 'ai-financial-analyst',
  );
  const missingSql = PHASE2_ROLE_SEEDS.filter(
    (seed) => !MIGRATION.includes(seed.slug) || !MIGRATION.includes(seed.instruction),
  );
  check('migration 075 repeats every card and task instruction', missingSql.length === 0, missingSql.map((r) => r.slug).join(','));
  check('migration 075 removes work-in-progress descriptions', !MIGRATION.includes('В разработке (Phase'));
  check(
    'migration 075 self-records and is in the guardian ledger',
    MIGRATION.includes("'075', '075_core_agent_roles'") &&
      LEDGER.includes("('075', '075_core_agent_roles')"),
  );

  /*
   * Заглушка Eval Agent живёт в отдельной миграции 113. Сверяем то, что не
   * видно из сида: статус товара `draft`, категорию роли `internal` и
   * самозапись в журнал (иначе прод объявит миграцию отсутствующей).
   */
  const EVAL_MIGRATION = readFileSync('supabase/migrations/113_eval_agent_stub.sql', 'utf8');
  check(
    'migration 113 seeds eval-agent as an internal draft',
    EVAL_MIGRATION.includes("'eval-agent'") &&
      EVAL_MIGRATION.includes("'internal'") &&
      EVAL_MIGRATION.includes("'draft'") &&
      EVAL_MIGRATION.includes("'113', '113_eval_agent_stub'"),
  );
  check(
    'migration 113 ships no sellable tiers for the internal stub',
    !/insert\s+into\s+public\.marketplace_tiers/i.test(EVAL_MIGRATION),
  );

  /* -------------------------------- запуск ------------------------------- */

  for (const seed of ROLE_SEEDS) {
    const agent = agents.find((row) => row.slug === seed.slug);
    const task = tasks.find((row) => row.agentId === agent?.id);
    if (!agent || !task) continue;
    const report = await runAgentReport(agent, task, { accountId: null });
    check(
      `${seed.slug}: mocked run returns an OpenRouter report`,
      report.provider === 'openrouter' && report.text.includes('Тестовый отчёт') && report.text.length > 10,
      `${report.provider}/${report.text.length}`,
    );
  }
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
