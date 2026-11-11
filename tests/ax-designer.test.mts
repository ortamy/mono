// «AX-дизайнер» (`ax-designer`): сид, бриф, промпт, миграция 078, снимок сайта,
// карта системы и генераторы артефактов с проверкой фактов.
//
// Сеть не нужна: `globalThis.fetch` подменён фикстурой страницы, а `ax-repo`
// читает временное дерево. Тест проверяет ровно то, что ломается молча:
//   1. роль, задача и тексты совпадают с SQL-миграцией (дрейф);
//   2. снимок отличает форму с подписями от безымянных контролов и JS-страницы;
//   3. генераторы отказывают на выдуманном имени, URL и цене — и собирают файл,
//      когда все факты подтверждены.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-ax-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_PROMPTBOOKS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;
process.env.OPENROUTER_API_KEY = 'test-key';

const read = async (rel: string): Promise<string> => {
  const { readFileSync } = await import('node:fs');
  return readFileSync(rel, 'utf8').replace(/\r\n?/g, '\n');
};

const constants = await import('../lib/agents/prompts/ax-designer.ts');
const registry = await import('../lib/agents/prompts/index.ts');
const store = await import('../lib/agents/store.ts');
const { buildExecutivePrompt, runAgentReport } = await import('../lib/agents/executive.ts');
const {
  AX_DESIGNER_SLUG,
  isAxDesignerBrief,
  isOrchestratableAgent,
  NON_ORCHESTRATABLE_AGENT_SLUGS,
} = await import('../lib/agents/types.ts');
const { buildPlanPrompt } = await import('../lib/agents/orchestrator.ts');
const { parseBriefForAgent } = await import('../lib/agents/briefs.ts');
const { stackForAgent } = await import('../lib/agents/tech-stack.ts');
const { fetchAxSiteFacts, formatAxSiteFacts } = await import(
  '../lib/agents/tools/ax-site-fetcher.ts'
);
const { readAxRepoFacts, formatAxRepoFacts } = await import(
  '../lib/agents/tools/ax-repo-fetcher.ts'
);
const { fetchExternalText, safeExternalUrl } = await import(
  '../lib/agents/tools/external-fetch.ts'
);
const { buildJsonLd } = await import('../lib/agents/artifacts/jsonld.ts');
const { buildLlmsTxt, AX_LLMS_TXT_MAX_BYTES } = await import(
  '../lib/agents/artifacts/llms-txt.ts'
);
const { isFactualText, normalizeFactText, utf8Bytes } = await import(
  '../lib/agents/artifacts/facts.ts'
);
const { extractAxArtifacts } = await import('../lib/agents/artifacts/extract.ts');
const { gateArtifactsByTier } = await import('../lib/agents/artifacts/gate.ts');
const { parseActionPayload } = await import('../lib/agents/action-types.ts');
const { draftAction, executeAction, rejectAction } = await import(
  '../lib/agents/tools/action-tools.ts'
);
const { persistAxArtifacts } = await import('../lib/agents/ax-run.ts');
const { gateMarketplaceRun } = await import('../lib/marketplace/run-gate.ts');
const { canProduceArtifact, canUseAgentMode, normalizeLimits } = await import(
  '../lib/marketplace/capabilities.ts'
);

const MIGRATION = await read('supabase/migrations/078_ax_designer.sql');
const MIGRATION_084 = await read('supabase/migrations/084_artifact_publish_action.sql');
const LEDGER = await read('supabase/migrations/042_migration_guardian.sql');

/* ------------------------------ фикстуры --------------------------------- */

const HOMEPAGE = `<!doctype html><html lang="ru"><head>
<title>Клиника Здоровье — стоматология в Тбилиси</title>
<meta name="description" content="Стоматология в Тбилиси: лечение, чистка, импланты">
<link rel="canonical" href="https://clinic.example/">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Клиника Здоровье","sameAs":["https://t.me/clinic"]},{"@type":"FAQPage"}]}</script>
</head><body>
<main role="main"><h1>Стоматология в Тбилиси</h1>
<h2>Как записаться?</h2>
<form action="/book" method="post">
  <label for="name">Ваше имя</label>
  <input id="name" name="name" type="text" required autocomplete="name">
  <input id="phone" name="phone" type="tel" placeholder="Телефон">
  <input type="hidden" name="csrf" value="x">
  <button type="submit">Записаться</button>
</form>
<a href="/book">Записаться</a>
<a href="/book?service=cleaning">Записаться на чистку</a>
<a href="https://t.me/clinic">Telegram</a>
<a href="mailto:info@clinic.example">info@clinic.example</a>
</main></body></html>`;

const SPA = `<!doctype html><html><head><title>App</title></head><body>
<div id="root"></div><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script>
</body></html>`;

const ROUTES: Record<string, string> = {
  'https://clinic.example/': HOMEPAGE,
  'https://clinic.example/?': HOMEPAGE,
  'https://clinic.example/robots.txt': 'User-agent: GPTBot\nAllow: /\nSitemap: https://clinic.example/sitemap.xml',
  'https://clinic.example/llms.txt': '# llms.txt',
  'https://clinic.example/sitemap.xml': '<urlset><url><loc>https://clinic.example/</loc></url></urlset>',
};

function response(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'location'
          ? null
          : name.toLowerCase() === 'content-type'
            ? 'text/html; charset=utf-8'
            : null,
    },
    text: async () => body,
    json: async () => JSON.parse(body),
  } as unknown as Response;
}

let lastFetched: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  lastFetched.push(url);
  if (url.includes('openrouter.ai')) {
    return response(JSON.stringify({ choices: [{ message: { content: '# Тестовый контракт\n\n## Паспорт задачи\nМок.' } }] }));
  }
  if (url.startsWith('https://spa.example')) {
    return url.endsWith('/') ? response(SPA) : response('not found', 404);
  }
  const body = ROUTES[url];
  if (body) return response(body);
  return response('not found', 404);
}) as typeof fetch;

/* -------------------------------- константы ------------------------------ */

try {
  check('slug is ax-designer', AX_DESIGNER_SLUG === 'ax-designer');
  check('name is the requested one', constants.AX_DESIGNER_NAME === 'AX-дизайнер');
  check(
    'description fits the role block',
    constants.AX_DESIGNER_DESCRIPTION.length > 0 && constants.AX_DESIGNER_DESCRIPTION.length <= 400,
    String(constants.AX_DESIGNER_DESCRIPTION.length),
  );
  check(
    'instruction fits manualConfigSchema',
    constants.AX_DESIGNER_INSTRUCTION.length > 0 && constants.AX_DESIGNER_INSTRUCTION.length <= 1000,
    String(constants.AX_DESIGNER_INSTRUCTION.length),
  );
  check('budget is the contract one', constants.AX_DESIGNER_MAX_TOKENS === 4800);
  check('temperature is low', constants.AX_DESIGNER_TEMPERATURE <= 0.3);
  check('role is not orchestratable', !isOrchestratableAgent({ slug: AX_DESIGNER_SLUG }));
  check(
    'role is in the non-orchestratable list',
    (NON_ORCHESTRATABLE_AGENT_SLUGS as readonly string[]).includes(AX_DESIGNER_SLUG),
  );

  /* ---------------------------------- сид --------------------------------- */

  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === AX_DESIGNER_SLUG);
  check('ax-designer is seeded', Boolean(agent));
  check('ax-designer is an internal worker', agent?.category === 'internal' && agent?.agentType === 'worker');
  check('ax-designer is routine after deploy', agent?.priority === 'routine' && agent?.frequency === 'After deploy');
  check('ax-designer card repeats the constants', agent?.name === constants.AX_DESIGNER_NAME && agent?.description === constants.AX_DESIGNER_DESCRIPTION);

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === AX_DESIGNER_SLUG);
  check('ax-designer has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');
  check('task name matches the seed', task?.name === constants.AX_DESIGNER_TASK_NAME);
  const taskInstruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check('task instruction matches the constant', taskInstruction === constants.AX_DESIGNER_INSTRUCTION);

  check('registry exposes the role', registry.rolePromptFor(AX_DESIGNER_SLUG) !== null);
  check('stack says text with both readers', stackForAgent(AX_DESIGNER_SLUG).model === 'text' && stackForAgent(AX_DESIGNER_SLUG).tools.includes('ax-site') && stackForAgent(AX_DESIGNER_SLUG).tools.includes('ax-repo'));

  /* ------------------------------ миграция 078 ---------------------------- */

  check('migration repeats the slug and name', MIGRATION.includes("'ax-designer'") && MIGRATION.includes('AX-дизайнер'));
  check('migration repeats the description', MIGRATION.includes(constants.AX_DESIGNER_DESCRIPTION));
  check('migration repeats the task instruction', MIGRATION.includes(constants.AX_DESIGNER_INSTRUCTION));
  check('migration renames the UX role', MIGRATION.includes("'ux-architect'") && MIGRATION.includes("'ux-auditor'"));
  check('migration creates the artifact store', MIGRATION.includes('create table if not exists public.agent_artifacts'));
  check(
    'artifact store is versioned and deny-all',
    MIGRATION.includes('unique (artifact_key, version)') &&
      MIGRATION.includes('enable row level security') &&
      MIGRATION.includes('revoke all on public.agent_artifacts from anon, authenticated') &&
      MIGRATION.includes('grant all on public.agent_artifacts to service_role'),
  );
  check(
    'migration self-records and is backfilled',
    MIGRATION.includes("values ('078', '078_ax_designer')") &&
      LEDGER.includes("('078', '078_ax_designer')"),
  );
  check('migration does not reuse the taken 077 number', !MIGRATION.includes("values ('077'"));

  /* --------------------------------- бриф --------------------------------- */

  const validContract = parseBriefForAgent(AX_DESIGNER_SLUG, {
    target: 'https://clinic.example',
    mode: 'contract',
  });
  check('contract brief is valid', validContract.ok === true);
  if (validContract.ok) {
    check('brief keeps the target', (validContract.brief as { target: string }).target === 'https://clinic.example');
  }

  const badAcceptance = parseBriefForAgent(AX_DESIGNER_SLUG, {
    target: 'https://clinic.example',
    mode: 'acceptance',
  });
  check('acceptance without a task is rejected', badAcceptance.ok === false, badAcceptance.ok ? '' : badAcceptance.error);

  const badUrl = parseBriefForAgent(AX_DESIGNER_SLUG, { target: 'клиника', mode: 'contract' });
  check('contract without http(s) target is rejected', badUrl.ok === false);

  const orchestration = parseBriefForAgent(AX_DESIGNER_SLUG, {
    target: 'Agent OS',
    mode: 'orchestration',
  });
  check('orchestration accepts a system name', orchestration.ok === true);
  check(
    'type-guard mirrors the schema',
    isAxDesignerBrief({ target: 'https://clinic.example', mode: 'contract' }) &&
      !isAxDesignerBrief({ target: 'https://clinic.example', mode: 'acceptance' }),
  );

  /* ------------------------------ промпт роли ----------------------------- */

  const axAgent = agent!;
  const axTask = task ?? null;
  const prompt = buildExecutivePrompt(axAgent, axTask, null, {
    target: 'https://clinic.example',
    mode: 'contract',
  }, null);
  check('ax prompt uses its own contract', prompt.system.includes('Формат ответа') && prompt.system.includes('## Паспорт задачи'));
  check('ax prompt names the mode', prompt.user.includes('contract'));
  check('ax prompt says the snapshot is missing', prompt.user.includes('Снимок не собран'));

  for (const section of constants.AX_DESIGNER_REQUIRED_SECTIONS) {
    check(`ax format contains ${section}`, prompt.system.includes(section));
  }

  const guarded = constants.ensureAxDesignerSections('Короткий ответ без разделов');
  check('incomplete contract is marked', guarded.startsWith('> ⚠️ Контракт неполный'));
  const complete = constants.AX_DESIGNER_REQUIRED_SECTIONS.map((section) => `${section}\nтекст`).join('\n');
  check('complete contract is untouched', constants.ensureAxDesignerSections(complete) === complete);

  /* ------------------------- снимок сайта (слой A) ------------------------ */

  const facts = await fetchAxSiteFacts('https://clinic.example');
  check('snapshot is ok', facts.ok === true, facts.error ?? '');
  check('snapshot reads the title', facts.title.includes('Клиника Здоровье'));
  check('snapshot finds one form', facts.forms.length === 1);
  check('snapshot keeps form action and method', facts.forms[0]?.action === '/book' && facts.forms[0]?.method === 'post');
  check(
    'snapshot reads labels and skips csrf',
    facts.forms[0]?.fields.length === 2 &&
      facts.forms[0]?.fields[0]?.label === 'Ваше имя' &&
      facts.forms[0]?.fields[1]?.label === 'Телефон' &&
      facts.forms[0]?.labelledFields === 2,
  );
  check('snapshot reads required fields', facts.forms[0]?.fields[0]?.required === true);
  check('snapshot finds the submit label', facts.forms[0]?.submitLabel === 'Записаться');
  check(
    'snapshot classifies links',
    facts.links.some((link) => link.kind === 'action' && link.href.startsWith('/book')) &&
      facts.links.some((link) => link.kind === 'social') &&
      facts.links.some((link) => link.kind === 'contact'),
  );
  check('snapshot reads ARIA landmarks', facts.aria.landmarks.includes('main'));
  check(
    'snapshot reads JSON-LD',
    facts.jsonLd.types.includes('Organization') && facts.jsonLd.hasFaqPage && facts.jsonLd.hasSameAs,
  );
  check('snapshot reads robots and AI bots', facts.robotsTxt.ok && facts.robotsTxt.aiBots.includes('GPTBot'));
  check('snapshot reads llms.txt', facts.llmsTxt.ok);
  check('snapshot counts sitemap urls', facts.sitemap.urls === 1);
  check('snapshot is not JS-rendered', facts.jsRendered === false);

  const formatted = formatAxSiteFacts(facts);
  check('snapshot block has sections', formatted.includes('## Формы') && formatted.includes('## JSON-LD'));
  check('snapshot block names the limitation', formatted.includes('Ограничение снимка'));

  const spaFacts = await fetchAxSiteFacts('https://spa.example');
  check('JS-only page is marked as rendered', spaFacts.jsRendered === true);

  const denied = await fetchAxSiteFacts('http://127.0.0.1:3000');
  check('private host is refused', denied.ok === false && Boolean(denied.error));
  check('failed snapshot format says so', formatAxSiteFacts(denied).includes('не получен'));

  let blocked = false;
  try {
    safeExternalUrl('http://localhost:3000');
  } catch {
    blocked = true;
  }
  check('external fetch guard refuses localhost', blocked);

  lastFetched = [];
  await fetchExternalText('https://clinic.example/');
  check('external fetch records one request', lastFetched.length === 1);

  /* --------------------------- карта системы (A) -------------------------- */

  const repoRoot = mkdtempSync(join(tmpdir(), 'mono-ax-repo-'));
  mkdirSync(join(repoRoot, 'app', 'api', 'admin', 'agents', 'run'), { recursive: true });
  mkdirSync(join(repoRoot, 'app', 'api', 'widget', '[id]'), { recursive: true });
  writeFileSync(join(repoRoot, 'app', 'api', 'admin', 'agents', 'run', 'route.ts'), 'export {}');
  writeFileSync(join(repoRoot, 'app', 'api', 'widget', '[id]', 'route.ts'), 'export {}');
  writeFileSync(join(repoRoot, 'app', 'api', 'widget', '[id]', 'route.js'), 'export {}');

  const repoFacts = readAxRepoFacts(repoRoot);
  check('repo map finds routes', repoFacts.apiRoutes.includes('/api/admin/agents/run'));
  check('repo map keeps dynamic segments', repoFacts.apiRoutes.includes('/api/widget/[id]'));
  check('repo map reads action types', repoFacts.actionTypes.includes('send_telegram'));
  check('repo map reads widget tools', repoFacts.widgetTools.includes('book_appointment'));
  check('repo map formats as a block', formatAxRepoFacts(repoFacts).includes('## API-роуты'));

  const emptyRepo = readAxRepoFacts(mkdtempSync(join(tmpdir(), 'mono-ax-empty-')));
  check('missing app/api is an honest error', emptyRepo.error !== null);

  /* -------------------------- генераторы (слой B) ------------------------- */

  const corpus = (await import('../lib/agents/artifacts/facts.ts')).axSiteCorpus(facts);
  check('normalization folds case and punctuation', normalizeFactText('  Клиника, Здоровье! ') === 'клиника здоровье');
  check('fact check finds the brand', isFactualText('Клиника Здоровье', corpus));
  check('fact check rejects a stranger', !isFactualText('Клиника Красота', corpus));

  const jsonld = buildJsonLd(
    {
      organization: { name: 'Клиника Здоровье', sameAs: ['https://t.me/clinic'] },
      services: [{ name: 'Стоматология в Тбилиси' }],
      faq: [{ question: 'Как записаться?', answer: 'Оставьте имя и телефон в форме записи.' }],
    },
    facts,
  );
  check('jsonld is built from facts', jsonld.ok === true, jsonld.ok ? '' : JSON.stringify(jsonld.issues));
  if (jsonld.ok) {
    check(
      'jsonld graph has the three entities',
      jsonld.value['@context'] === 'https://schema.org' &&
        jsonld.value['@graph'].some((node) => node['@type'] === 'Organization') &&
        jsonld.value['@graph'].some((node) => node['@type'] === 'Service') &&
        jsonld.value['@graph'].some((node) => node['@type'] === 'FAQPage'),
    );
    check('jsonld reports used facts', jsonld.usedFacts.length >= 3);
  }

  const inventedService = buildJsonLd({ services: [{ name: 'Имплантация под ключ' }] }, facts);
  check('jsonld rejects an invented service', inventedService.ok === false);
  if (!inventedService.ok) {
    check('jsonld names the service issue', inventedService.issues.some((issue) => issue.field === 'services.name'));
  }

  const inventedUrl = buildJsonLd({ organization: { name: 'Клиника Здоровье', url: 'https://evil.example' } }, facts);
  check('jsonld rejects an unknown url', inventedUrl.ok === false);

  const inventedFaq = buildJsonLd({ faq: [{ question: 'Сколько стоит имплант?', answer: 'От 1000 лари.' }] }, facts);
  check('jsonld rejects an invented question', inventedFaq.ok === false);

  const money = buildJsonLd(
    { organization: { name: 'Клиника Здоровье', description: 'Чистка от 150 GEL' } },
    facts,
  );
  check('jsonld rejects an undeclared price', money.ok === false);

  const llms = buildLlmsTxt(
    {
      name: 'Клиника Здоровье',
      summary: 'Стоматология в Тбилиси: лечение, чистка, импланты.',
      sections: [
        { title: 'Главная', url: 'https://clinic.example/' },
        { title: 'Записаться', url: '/book' },
      ],
    },
    facts,
  );
  check('llms.txt is built from facts', llms.ok === true, llms.ok ? '' : JSON.stringify(llms.issues));
  if (llms.ok) {
    check('llms.txt starts with the draft marker', llms.value.text.startsWith('<!-- Черновик AX-дизайнера mono.'));
    check('llms.txt has the h1 and pages', llms.value.text.includes('# Клиника Здоровье') && llms.value.text.includes('## Pages'));
    check('llms.txt resolves relative urls', llms.value.text.includes('(https://clinic.example/book)'));
    check('llms.txt counts bytes', llms.value.bytes === utf8Bytes(llms.value.text) && llms.value.bytes > 0);
  }

  const llmsBadUrl = buildLlmsTxt(
    { name: 'Клиника Здоровье', summary: 'Стоматология в Тбилиси.', sections: [{ title: 'Блог', url: 'https://clinic.example/blog' }] },
    facts,
  );
  check('llms.txt rejects an unknown url', llmsBadUrl.ok === false);

  const llmsBadMoney = buildLlmsTxt(
    {
      name: 'Клиника Здоровье',
      summary: 'Стоматология в Тбилиси.',
      sections: [{ title: 'Главная', url: 'https://clinic.example/', note: 'Чистка за 99 GEL' }],
    },
    facts,
  );
  check('llms.txt rejects an undeclared price', llmsBadMoney.ok === false);

  const emptyLlms = buildLlmsTxt(
    { name: 'Клиника Здоровье', summary: 'Стоматология в Тбилиси.', sections: [] },
    facts,
  );
  check('llms.txt requires at least one section', emptyLlms.ok === false);
  check('llms.txt limit is the documented one', AX_LLMS_TXT_MAX_BYTES === 8000);

  /* --------------------------- запуск с моком LLM ------------------------- */

  lastFetched = [];
  const report = await runAgentReport(axAgent, axTask, {
    brief: { target: 'https://clinic.example', mode: 'contract' },
  });
  check('run reaches the model through OpenRouter', report.provider === 'openrouter');
  check('run returns the contract text', report.text.includes('Тестовый контракт'));
  check(
    'run snapshots the target before the call',
    lastFetched.some((url) => url.startsWith('https://clinic.example/')),
  );

  const noBrief = await runAgentReport(axAgent, axTask, {});
  check('run without a brief still answers honestly', noBrief.text.includes('Тестовый контракт'));

  /* --------------------------- оркестратор не берёт ----------------------- */

  const planner = buildPlanPrompt('сделай сайт удобным для агентов', agents);
  check('planner catalog excludes ax-designer', !planner.user.includes('ax-designer'));

  /* ------------------------------ ux rename ------------------------------- */

  check(
    'ux role is renamed in the seed',
    agents.some((row) => row.slug === 'ux-architect' && row.name === 'UX-Архитектор') &&
      !agents.some((row) => row.slug === 'ux-auditor'),
  );

  /* ------------------------- извлечение артефактов ------------------------ */

  const REPORT_WITH_ARTIFACTS = [
    '## Артефакты',
    '',
    '```jsonld',
    JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@graph': [{ '@type': 'Organization', name: 'Клиника Здоровье' }],
      },
      null,
      2,
    ),
    '```',
    '',
    '```llms',
    '<!-- Черновик AX-дизайнера mono. Не опубликовано. -->',
    '# Клиника Здоровье',
    '> Стоматология в Тбилиси.',
    '## Pages',
    '- [Главная](https://clinic.example/)',
    '```',
    '',
    '```capability',
    JSON.stringify({ actions: [{ name: 'book', path: '/book' }] }, null, 2),
    '```',
  ].join('\n');

  const extracted = extractAxArtifacts(REPORT_WITH_ARTIFACTS);
  check('extracts three artifacts', extracted.ok && extracted.artifacts.length === 3);
  check(
    'maps fences to artifact kinds',
    extracted.artifacts.map((row) => row.kind).join(',') ===
      'jsonld,llms_txt,capability_manifest',
  );
  check(
    'maps llms fence to a file name',
    extracted.artifacts.find((row) => row.kind === 'llms_txt')?.path === 'llms.txt',
  );

  const brokenJson = extractAxArtifacts('```jsonld\n{ broken\n```');
  check(
    'rejects broken jsonld',
    brokenJson.ok === false && brokenJson.issues.some((issue) => issue.startsWith('jsonld:')),
  );
  const noArtifacts = extractAxArtifacts('## Артефакты\nнет блоков');
  check('reports missing artifacts', noArtifacts.ok === false && noArtifacts.issues.length > 0);
  const duplicateFence = extractAxArtifacts('```llms\n# A\n```\n```llms\n# B\n```');
  check(
    'keeps the first duplicate fence',
    duplicateFence.ok && duplicateFence.artifacts.length === 1 && duplicateFence.issues.length === 1,
  );

  /* --------------------------- пакет и версии ----------------------------- */

  const artifactKey = 'clinic.example:contract';
  const [artifact] = await store.createAgentArtifacts([
    {
      agentSlug: 'ax-designer',
      artifactKey,
      kind: 'llms_txt',
      path: 'llms.txt',
      content: '<!-- draft -->\n# Клиника Здоровье\n',
      sourceRunId: null,
    },
  ]);
  check(
    'artifact is saved as draft version 1',
    artifact.version === 1 && artifact.status === 'draft' && artifact.sha256.length === 64,
  );
  const [sameArtifact] = await store.createAgentArtifacts([
    {
      agentSlug: 'ax-designer',
      artifactKey,
      kind: 'llms_txt',
      path: 'llms.txt',
      content: '<!-- draft -->\n# Клиника Здоровье\n',
    },
  ]);
  check('same content is idempotent', sameArtifact.id === artifact.id);
  const [nextVersion] = await store.createAgentArtifacts([
    {
      agentSlug: 'ax-designer',
      artifactKey,
      kind: 'llms_txt',
      path: 'llms.txt',
      content: '<!-- draft -->\n# Клиника Здоровье v2\n',
    },
  ]);
  check(
    'changed content bumps the version',
    nextVersion.version === 2 && nextVersion.id !== artifact.id,
  );
  const listedArtifacts = await store.listAgentArtifacts({ artifactKey });
  check(
    'lists the package versions newest first',
    listedArtifacts.length === 2 && listedArtifacts[0]?.version === 2,
  );

  /* ------------------------- очередь публикации --------------------------- */

  const artifactPayload = {
    kind: 'publish_artifact' as const,
    artifactId: artifact.id,
    artifactKind: artifact.kind,
    artifactKey: artifact.artifactKey,
    path: artifact.path,
    sha256: artifact.sha256,
    bytes: artifact.bytes,
    preview: '<!-- draft -->',
  };
  const parsedArtifact = parseActionPayload('publish_artifact', artifactPayload);
  check('artifact payload is valid', parsedArtifact.ok === true);
  check(
    'artifact payload rejects a bad hash',
    parseActionPayload('publish_artifact', { ...artifactPayload, sha256: 'nope' }).ok === false,
  );
  check(
    'artifact payload rejects path traversal',
    parseActionPayload('publish_artifact', { ...artifactPayload, path: '../etc/passwd' }).ok ===
      false,
  );

  const publishDraft = await draftAction(axAgent.id, null, 'publish_artifact', artifactPayload, {
    dedupeKey: `ax-artifact:${artifact.id}`,
  });
  check(
    'publish draft is pending',
    publishDraft.actionType === 'publish_artifact' && publishDraft.status === 'pending',
  );
  const repeatDraft = await draftAction(axAgent.id, null, 'publish_artifact', artifactPayload, {
    dedupeKey: `ax-artifact:${artifact.id}`,
  });
  check('publish draft is idempotent', repeatDraft.id === publishDraft.id);

  const executed = await executeAction(publishDraft.id, 'test');
  check('approval executes the publish action', executed.ok === true);
  check(
    'approval marks the artifact approved',
    (await store.getAgentArtifact(artifact.id))?.status === 'approved',
  );

  const [rejectable] = await store.createAgentArtifacts([
    {
      agentSlug: 'ax-designer',
      artifactKey,
      kind: 'llms_txt',
      path: 'llms.txt',
      content: '<!-- draft -->\n# Клиника Здоровье v3\n',
    },
  ]);
  const rejectDraft = await draftAction(
    axAgent.id,
    null,
    'publish_artifact',
    {
      ...artifactPayload,
      artifactId: rejectable.id,
      sha256: rejectable.sha256,
      bytes: rejectable.bytes,
      preview: '<!-- draft --> v3',
    },
    { dedupeKey: `ax-artifact:${rejectable.id}` },
  );
  const rejected = await rejectAction(rejectDraft.id, 'test', 'не публикуем');
  check('rejection is recorded', rejected.ok === true);
  check(
    'rejection marks the artifact rejected',
    (await store.getAgentArtifact(rejectable.id))?.status === 'rejected',
  );

  /* ------------------------------ миграция 084 ---------------------------- */

  check(
    '084 extends the action type constraint',
    MIGRATION_084.includes("'publish_artifact'") &&
      MIGRATION_084.includes('action_queue_action_type_check'),
  );
  check(
    '084 self-records and is backfilled',
    MIGRATION_084.includes("values ('084', '084_artifact_publish_action')") &&
      LEDGER.includes("('084', '084_artifact_publish_action')"),
  );

  /* ------------------------------- UI-контракт ---------------------------- */

  const preflightSource = await read('lib/agents/preflight.ts');
  check(
    'preflight registry covers all three AX modes',
    preflightSource.includes('options: AX_DESIGNER_MODES') &&
      preflightSource.includes("defaultValue: 'contract'"),
  );
  check(
    'preflight asks for the task only in acceptance',
    preflightSource.includes("visibleWhen: { field: 'mode', equals: 'acceptance' }") &&
      preflightSource.includes("requiredWhen: { field: 'mode', equals: 'acceptance' }"),
  );
  const panelSource = await read('components/admin/agents-panel.tsx');
  check(
    'panel routes every AX launch through Pre-Flight',
    panelSource.includes('PreFlightDialog') && panelSource.includes('setPreflightAgent(agent)'),
  );
  const runRouteSource = await read('app/api/admin/agents/run/route.ts');
  const pipelineSource = await read('lib/agents/ax-run.ts');
  check(
    'admin run delegates the package pipeline',
    runRouteSource.includes('persistAxArtifacts') && pipelineSource.includes('export async function persistAxArtifacts'),
  );
  check(
    'pipeline extracts, gates and queues publication',
    pipelineSource.includes('extractAxArtifacts') &&
      pipelineSource.includes('gateArtifactsByTier') &&
      pipelineSource.includes('createAgentArtifacts') &&
      pipelineSource.includes("'publish_artifact'"),
  );

  /* --------------------------- гейтинг по тарифу -------------------------- */

  check('standard can produce jsonld', canProduceArtifact('standard', 'jsonld'));
  check('standard cannot produce llms.txt', !canProduceArtifact('standard', 'llms_txt'));
  check('mindful can produce llms.txt', canProduceArtifact('mindful', 'llms_txt'));
  check('mindful cannot produce jsonld', !canProduceArtifact('mindful', 'jsonld'));
  check(
    'super-smart can produce the whole pack',
    canProduceArtifact('super-smart', 'jsonld') &&
      canProduceArtifact('super-smart', 'llms_txt') &&
      canProduceArtifact('super-smart', 'capability_manifest'),
  );
  check(
    'modes follow the tier',
    canUseAgentMode('standard', 'contract') &&
      !canUseAgentMode('standard', 'acceptance') &&
      canUseAgentMode('mindful', 'acceptance') &&
      !canUseAgentMode('mindful', 'orchestration') &&
      canUseAgentMode('super-smart', 'orchestration'),
  );

  const standardGated = gateArtifactsByTier(extracted.artifacts, 'standard');
  check(
    'standard gets jsonld and two reasons',
    standardGated.allowed.length === 1 &&
      standardGated.allowed[0]?.kind === 'jsonld' &&
      standardGated.dropped.length === 2,
  );
  const mindfulGated = gateArtifactsByTier(extracted.artifacts, 'mindful');
  check(
    'mindful gets only llms.txt',
    mindfulGated.allowed.length === 1 &&
      mindfulGated.allowed[0]?.kind === 'llms_txt' &&
      mindfulGated.dropped.length === 2,
  );
  const superGated = gateArtifactsByTier(extracted.artifacts, 'super-smart');
  check('super-smart gets the whole pack', superGated.allowed.length === 3 && superGated.dropped.length === 0);
  const internalGated = gateArtifactsByTier(extracted.artifacts, null);
  check(
    'internal studio run is unlimited',
    internalGated.allowed.length === 3 && internalGated.dropped.length === 0,
  );

  /* --------------------------- гейт запуска ------------------------------- */

  const tierLimits: Record<'standard' | 'mindful' | 'super-smart', ReturnType<typeof normalizeLimits>> = {
    standard: normalizeLimits({
      runsPerMonth: 5,
      safetyRunsPerDay: 20,
      maxPagesPerRun: 1,
      artifacts: ['jsonld'],
      modes: ['contract'],
      maxOutputTokens: 1600,
    }),
    mindful: normalizeLimits({
      runsPerMonth: null,
      safetyRunsPerDay: 100,
      maxPagesPerRun: 2,
      artifacts: ['llms_txt'],
      modes: ['contract', 'acceptance'],
      maxOutputTokens: 3200,
    }),
    'super-smart': normalizeLimits({
      runsPerMonth: null,
      safetyRunsPerDay: 200,
      maxPagesPerRun: 3,
      artifacts: ['llms_txt', 'jsonld', 'capability_manifest'],
      modes: ['contract', 'acceptance', 'orchestration'],
      maxOutputTokens: 4800,
    }),
  };

  /** Минимальный entitlement: гейту нужны только тариф и лимиты. */
  function entitlementFor(tier: 'standard' | 'mindful' | 'super-smart') {
    return {
      product: { id: 'product-1', slug: 'ax-designer' },
      tier: { tier },
      install: { status: 'active' as const, expiresAt: null },
      limits: tierLimits[tier],
    } as unknown as import('../lib/marketplace/types.ts').MarketplaceEntitlement;
  }

  const noEntitlement = gateMarketplaceRun({ entitlement: null, usedRuns: 0, mode: 'contract' });
  check(
    'run without an active entitlement is 403',
    noEntitlement.ok === false &&
      noEntitlement.status === 403 &&
      noEntitlement.code === 'no-entitlement',
  );

  const quotaHit = gateMarketplaceRun({
    entitlement: entitlementFor('standard'),
    usedRuns: 5,
    mode: 'contract',
  });
  check(
    'exhausted runsPerMonth is 429',
    quotaHit.ok === false && quotaHit.status === 429 && quotaHit.code === 'quota-exceeded',
  );
  const quotaLeft = gateMarketplaceRun({
    entitlement: entitlementFor('standard'),
    usedRuns: 4,
    mode: 'contract',
  });
  check('runs left keep the gate open', quotaLeft.ok === true);

  const standardAcceptance = gateMarketplaceRun({
    entitlement: entitlementFor('standard'),
    usedRuns: 0,
    mode: 'acceptance',
  });
  check(
    'standard cannot use acceptance mode',
    standardAcceptance.ok === false && standardAcceptance.code === 'mode-not-allowed',
  );
  check(
    'mindful can use acceptance mode',
    gateMarketplaceRun({ entitlement: entitlementFor('mindful'), usedRuns: 0, mode: 'acceptance' }).ok ===
      true,
  );
  check(
    'count unavailable closes the gate',
    (() => {
      const result = gateMarketplaceRun({
        entitlement: entitlementFor('mindful'),
        usedRuns: null,
        mode: 'contract',
      });
      return result.ok === false && result.status === 503 && result.code === 'count-unavailable';
    })(),
  );

  /* ------------------------- атрибуция прогонов --------------------------- */

  const attributedRun = await store.createAgentRun({
    agentId: axAgent.id,
    status: 'success',
    outputText: 'атрибуцированный прогон',
    valueGenerated: true,
    accountId: 'acc-1',
    productId: 'product-1',
    tier: 'mindful',
    source: 'marketplace',
  });
  check(
    'run stores account, product, tier and source',
    attributedRun.accountId === 'acc-1' &&
      attributedRun.productId === 'product-1' &&
      attributedRun.tier === 'mindful' &&
      attributedRun.source === 'marketplace',
  );
  const adminRun = await store.createAgentRun({
    agentId: axAgent.id,
    status: 'success',
    outputText: 'внутренний прогон',
    valueGenerated: true,
  });
  check(
    'admin run stays unattributed',
    adminRun.accountId === null && adminRun.tier === null && adminRun.source === 'admin',
  );
  check(
    'marketplace quota counts only marketplace runs',
    (await store.countMarketplaceRuns({
      accountId: 'acc-1',
      sinceISO: '2000-01-01T00:00:00.000Z',
    })) === 1,
  );
  check(
    'other account is not counted',
    (await store.countMarketplaceRuns({
      accountId: 'acc-2',
      sinceISO: '2000-01-01T00:00:00.000Z',
    })) === 0,
  );

  const [clientArtifact] = await store.createAgentArtifacts([
    {
      agentSlug: 'ax-designer',
      artifactKey: 'client.example:contract',
      kind: 'llms_txt',
      path: 'llms.txt',
      content: '<!-- draft -->\n# Клиент\n',
      accountId: 'acc-1',
      productId: 'product-1',
    },
  ]);
  check(
    'artifact stores its tenant and product',
    clientArtifact?.accountId === 'acc-1' && clientArtifact?.productId === 'product-1',
  );
  check(
    'artifacts are listed per tenant',
    (await store.listAgentArtifacts({ accountId: 'acc-1' })).every((row) => row.accountId === 'acc-1'),
  );

  /* ----------------------- кабинет: запуск и пакет ------------------------ */

  const mindfulPersist = await persistAxArtifacts({
    agent: axAgent,
    runId: 'run-mindful',
    reportText: REPORT_WITH_ARTIFACTS,
    brief: { target: 'https://clinic.example', mode: 'contract' },
    accountId: 'acc-run',
    productId: 'product-1',
    tier: 'mindful',
  });
  check(
    'pipeline keeps only the allowed file for the tier',
    mindfulPersist.artifacts.length === 1 &&
      mindfulPersist.artifacts[0]?.kind === 'llms_txt' &&
      mindfulPersist.dropped.length === 2,
  );
  check(
    'pipeline queues exactly the allowed file',
    mindfulPersist.draftIds.length === 1 && mindfulPersist.error === null,
  );
  check(
    'pipeline saves the run tenant on the artifact',
    (await store.listAgentArtifacts({ accountId: 'acc-run' })).every(
      (row) => row.accountId === 'acc-run' && row.productId === 'product-1',
    ),
  );

  const clientRunSource = await read('app/api/dashboard/marketplace/agents/run/route.ts');
  check(
    'client run route takes the account from the session',
    clientRunSource.includes('accountByToken') &&
      clientRunSource.includes('accountTokenFromRequest') &&
      clientRunSource.includes('normalizeDomain'),
  );
  check(
    'client run route reuses the marketplace gate',
    clientRunSource.includes('requireRunAccess') &&
      clientRunSource.includes('countMarketplaceRuns') &&
      clientRunSource.includes('gateMarketplaceRun') &&
      clientRunSource.includes('runAttribution') &&
      clientRunSource.includes('persistAxArtifacts'),
  );
  check(
    'client run route keeps failed attempts attributed',
    // Статус стал timeout-aware (088: таймаут отличается от ошибки), но
    // атрибуция неудачи обязательна в обеих ветках.
    clientRunSource.includes("'failed'") &&
      clientRunSource.includes("'timeout'") &&
      clientRunSource.includes('...runAttribution'),
  );

  const artifactsRouteSource = await read('app/api/dashboard/marketplace/artifacts/route.ts');
  check(
    'artifacts api is scoped to the session account',
    artifactsRouteSource.includes('accountByToken') &&
      artifactsRouteSource.includes('accountId: account.id') &&
      artifactsRouteSource.includes('listAgentArtifacts'),
  );
  check(
    'artifacts api requires a live Agent OS',
    artifactsRouteSource.includes('getAccessSnapshot') &&
      artifactsRouteSource.includes("'os-required'") &&
      artifactsRouteSource.includes('snapshot.blocked') &&
      artifactsRouteSource.includes("'access-unavailable'"),
  );
  check(
    'artifacts api keeps the one-time AEO report PDF-only',
    artifactsRouteSource.includes('isOneTimeProduct') &&
      artifactsRouteSource.includes("'artifacts-not-included'"),
  );

  const myAgentsSource = await read('components/marketplace/my-agents.tsx');
  check(
    'cabinet card renders run and package actions',
    myAgentsSource.includes('AxRunDialog') &&
      myAgentsSource.includes('AxPackageDialog') &&
      myAgentsSource.includes('onOpenPackage'),
  );

  const clientRunDialog = await read('components/marketplace/ax-run-dialog.tsx');
  check(
    'run dialog is a glass layer with modes and progress',
    clientRunDialog.includes('GlassPanel') &&
      clientRunDialog.includes('<Dialog.Title') &&
      clientRunDialog.includes('acceptance-mode') &&
      clientRunDialog.includes('progressStages'),
  );
  check(
    'run dialog posts to the cabinet route',
    clientRunDialog.includes('/api/dashboard/marketplace/agents/run'),
  );

  const packageDialog = await read('components/marketplace/ax-package-dialog.tsx');
  check(
    'package dialog shows locked tiers and offers download',
    packageDialog.includes('GlassPanel') &&
      packageDialog.includes('packageLocked') &&
      packageDialog.includes('handleDownload') &&
      packageDialog.includes('packageUpgrade'),
  );

  check(
    'admin run route wires the marketplace gate',
    runRouteSource.includes('resolveEntitlementBySlug') &&
      runRouteSource.includes('gateMarketplaceRun') &&
      runRouteSource.includes('countMarketplaceRuns') &&
      runRouteSource.includes('persistAxArtifacts') &&
      runRouteSource.includes('artifactsDropped'),
  );
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
