// «Системный доктор»: сиды, промпт, разбор корпуса ошибок и миграция 051.
//
// Supabase в тесте не настроен, поэтому проверяется честная файловая ветка:
// журнал `admin_actions` помечается недоступным, а не выдаётся за «ошибок нет».
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-doctor-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const store = await import('../lib/agents/store.ts');
const { buildSystemDoctorPrompt, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');
const {
  classifyError,
  normalizeErrorMessage,
  groupErrorPatterns,
  formatErrorCorpus,
  fetchErrorCorpus,
} = await import('../lib/agents/tools/error-fetcher.ts');

/** Тип события берём у самого форматтера: отдельный импорт типа не нужен. */
type ErrorEvent = Parameters<typeof formatErrorCorpus>[0][number];

try {
  // --- Сиды ----------------------------------------------------------------
  const agents = await store.listAgents();
  const doctor = agents.find((agent) => agent.slug === 'system-doctor');
  check('system-doctor is seeded', Boolean(doctor));
  check('system-doctor stays a worker', doctor?.agentType === 'worker');
  check('system-doctor is internal', doctor?.category === 'internal');
  check('system-doctor is critical', doctor?.priority === 'critical');
  check(
    'description fits the system block (400 chars)',
    typeof doctor?.description === 'string' && doctor.description.length <= 400,
    String(doctor?.description.length ?? -1),
  );
  check(
    'description names the job',
    Boolean(doctor?.description.includes('ошибк')),
    doctor?.description,
  );

  const tasks = await store.listTasks();
  const task = tasks.find((row) => row.agentSlug === 'system-doctor');
  check('system-doctor has a default task', Boolean(task));
  check('default task is manual', task?.type === 'manual' && task?.schedule === 'manual');

  const instruction = typeof task?.config.instruction === 'string' ? task.config.instruction : '';
  check('instruction fits manualConfigSchema (1000 chars)', instruction.length > 0 && instruction.length <= 1000, String(instruction.length));
  check('instruction asks for a ticket', instruction.includes('## Тикет по главному паттерну'));
  check('instruction forbids side effects', instruction.includes('ничего не отправляй'));

  // --- Классификация --------------------------------------------------------
  check(
    '503 becomes provider_unavailable',
    classifyError('llm_error', '503 Provider returned error') === 'provider_unavailable',
  );
  check(
    '402 insufficient balance becomes provider_balance',
    classifyError(
      'agent.run_failed',
      'DeepSeek 402: {"error":{"message":"Insufficient Balance (request_id: 0c319350)"}}',
    ) === 'provider_balance',
  );
  check(
    '429 becomes provider_rate_limit',
    classifyError('llm_error', '429 Provider returned error') === 'provider_rate_limit',
  );
  check(
    '401 becomes provider_auth',
    classifyError('agent.run_failed', 'OpenRouter 401: invalid api key') === 'provider_auth',
  );
  check(
    'russian timeout is a timeout',
    classifyError('agent.run_failed', 'Скан не завершён: таймаут внешнего сканера.') === 'timeout',
  );
  check(
    'missing column is a schema problem',
    classifyError('task.run_failed', 'column "blocked" does not exist') === 'schema',
  );
  check(
    'failed send is delivery even with 401',
    classifyError('action.execute_failed', 'Telegram 401 Unauthorized') === 'delivery',
  );
  check('unmatched text is unknown', classifyError('llm_error', 'что-то пошло не так') === 'unknown');

  // --- Нормализация ---------------------------------------------------------
  const noisy =
    'DeepSeek 402: {"error":{"message":"Insufficient Balance (request_id: 0c319350-4881-4429-8ea7-a6ce5974274e)"}}';
  const normalized = normalizeErrorMessage(noisy);
  check('uuid is stripped', !normalized.includes('0c319350-4881'), normalized);
  check('request id value is stripped', !normalized.includes('0c319350-4881-4429'), normalized);
  check('message stays single-line', !normalized.includes('\n'));
  check('message is capped', normalizeErrorMessage('x'.repeat(500)).length <= 160);

  // --- Группировка и формат -------------------------------------------------
  const events: ErrorEvent[] = [
    {
      at: '2026-10-30T16:34:15.000Z',
      channel: 'admin_actions',
      action: 'llm_error',
      actor: 'openrouter',
      message: '503 Provider returned error',
      errorClass: 'provider_unavailable',
    },
    {
      at: '2026-10-30T10:41:22.000Z',
      channel: 'admin_actions',
      action: 'llm_error',
      actor: 'openrouter',
      message: '503 Provider returned error',
      errorClass: 'provider_unavailable',
    },
    {
      at: '2026-10-26T23:12:49.000Z',
      channel: 'agent_runs',
      action: 'agent_run.failed',
      actor: 'cto-architect',
      message: 'Insufficient Balance',
      errorClass: 'provider_balance',
    },
  ];

  const patterns = groupErrorPatterns(events);
  check('patterns are grouped by class', patterns.length === 2, String(patterns.length));
  check('biggest pattern comes first', patterns[0]?.errorClass === 'provider_unavailable');
  check('pattern counts events', patterns[0]?.count === 2, String(patterns[0]?.count));
  check('pattern keeps first and last', Boolean(patterns[0]?.firstAt) && Boolean(patterns[0]?.lastAt));
  check('samples are deduplicated', patterns[0]?.samples.length === 1);

  const digest = formatErrorCorpus(events, {
    days: 7,
    fromIso: '2026-10-25T04:00:00.000Z',
    tillIso: '2026-11-01T04:00:00.000Z',
    unavailable: [],
  });
  check('digest counts events', digest.includes('Total events: 3'), digest.split('\n')[1]);
  check('digest lists patterns', digest.includes('provider_unavailable') && digest.includes('provider_balance'));
  check('digest lists failed runs', digest.includes('agent_runs') && digest.includes('cto-architect'));
  check('digest has no unavailable line when all read', digest.includes('Unavailable sources: none.'));

  const emptyDigest = formatErrorCorpus([], {
    days: 7,
    fromIso: '2026-10-25T04:00:00.000Z',
    tillIso: '2026-11-01T04:00:00.000Z',
    unavailable: [],
  });
  check('clean window is stated as clean', emptyDigest.includes('clean window'));

  const blindDigest = formatErrorCorpus([], {
    days: 7,
    fromIso: '2026-10-25T04:00:00.000Z',
    tillIso: '2026-11-01T04:00:00.000Z',
    unavailable: ['admin_actions'],
  });
  check('unavailable source is not a clean window', blindDigest.includes('NOT proof'));
  check('unavailable source is named', blindDigest.includes('admin_actions'));

  // --- Промпт ---------------------------------------------------------------
  if (!doctor || !task) throw new Error('seed is missing');
  const prompt = buildSystemDoctorPrompt(doctor, task, 'ERROR CORPUS — test');
  check('corpus goes in as untrusted data', prompt.user.includes('<<<ERROR_CORPUS_START>>>'));
  check('instruction goes in as untrusted data', prompt.user.includes('<<<TASK_INSTRUCTION_START>>>'));
  check('doctor prompt drops the generic board report', !prompt.system.includes('## Рекомендации'));
  check('doctor prompt forbids inventing errors', prompt.system.includes('Не выдумывай'));
  check('doctor prompt forbids actions', prompt.system.includes('не деплой'));

  const blindPrompt = buildSystemDoctorPrompt(doctor, task, null);
  check('missing corpus is stated explicitly', /недоступен/i.test(blindPrompt.user));

  const livePrompt = await buildPromptWithLiveData(doctor, task);
  check('live prompt carries the corpus block', livePrompt.user.includes('<<<ERROR_CORPUS_START>>>'));
  check('live prompt marks the journal unavailable in file mode', livePrompt.user.includes('admin_actions'));

  const otherAgent = agents.find((agent) => agent.slug === 'competitor-scout');
  if (!otherAgent) throw new Error('competitor-scout is missing from the seed');
  const otherPrompt = await buildPromptWithLiveData(otherAgent, null);
  check('other roles do not get an error corpus', !otherPrompt.user.includes('ERROR_CORPUS'));

  // --- Корпус в файловом режиме --------------------------------------------
  const corpus = await fetchErrorCorpus();
  check('file mode still returns a corpus', corpus.ok === true);
  if (corpus.ok) {
    check('file mode names the unavailable journal', corpus.digest.includes('admin_actions'));
    check('file mode reports no events in readable sources', corpus.digest.includes('No error events'));
    check('file mode lists the unavailable source separately', corpus.unavailable.length === 1, String(corpus.unavailable.length));
    // Поля для триггера skill-гайдов: пустой файловый стор — ноль событий и
    // ноль паттернов, а не «undefined».
    check('file mode exposes the event count', corpus.events === 0, String(corpus.events));
    check('file mode exposes grouped patterns', Array.isArray(corpus.patterns) && corpus.patterns.length === 0);
  }

  // --- Миграция -------------------------------------------------------------
  const migration = readFileSync(
    join(process.cwd(), 'supabase', 'migrations', '051_system_doctor.sql'),
    'utf8',
  );
  check('migration seeds the agent', migration.includes("'system-doctor'"));
  check('migration seeds the task', migration.includes('Разобрать последние ошибки и предложить исправление'));
  check('migration registers itself in the ledger', migration.includes("('051', '051_system_doctor')"));

  // Дрейф сида: текст инструкции должен совпадать в TS и SQL построчно —
  // иначе боевая задача в Supabase разойдётся с файловым сидом.
  const storeSource = readFileSync(join(process.cwd(), 'lib', 'agents', 'store.ts'), 'utf8');
  const tsSeed = /agentSlug: 'system-doctor',[\s\S]*?instruction: `([\s\S]*?)`,/.exec(storeSource);
  const sqlSeed = /\$system_doctor\$([\s\S]*?)\$system_doctor\$/.exec(migration);
  check(
    'seed text is identical in store.ts and 051_system_doctor.sql',
    Boolean(tsSeed) && Boolean(sqlSeed) && tsSeed[1].trim() === sqlSeed[1].trim(),
    tsSeed && sqlSeed ? `${tsSeed[1].trim().length} vs ${sqlSeed[1].trim().length}` : 'not found',
  );

  const ledger = readFileSync(
    join(process.cwd(), 'supabase', 'migrations', '042_migration_guardian.sql'),
    'utf8',
  );
  check('042 ledger backfills 051', ledger.includes("'051_system_doctor'"));

  /* ------------------- ритм проб контура (service-checks) ------------------ */

  const ticker = await import('../lib/cron/service-checks-ticker.ts');
  const probes = await import('../lib/admin/service-checks.ts');

  check('the probe rhythm defaults to fifteen minutes', ticker.SERVICE_CHECKS_DEFAULT_MINUTES === 15);
  check(
    'the ticker is off outside production by default',
    ticker.tickerEnabled({ NODE_ENV: 'development' }) === false,
  );
  check(
    'the ticker is on in production by default',
    ticker.tickerEnabled({ NODE_ENV: 'production' }) === true,
  );
  check(
    'an explicit zero disables the ticker',
    ticker.tickerEnabled({ NODE_ENV: 'production', SERVICE_CHECKS_TICKER: '0' }) === false,
  );
  check(
    'an explicit one enables it anywhere',
    ticker.tickerEnabled({ NODE_ENV: 'development', SERVICE_CHECKS_TICKER: '1' }) === true,
  );
  check(
    'the interval is configurable',
    ticker.tickerIntervalMs({ SERVICE_CHECKS_INTERVAL_MINUTES: '5' }) === 5 * 60_000,
  );
  check(
    'a broken interval falls back to fifteen',
    ticker.tickerIntervalMs({ SERVICE_CHECKS_INTERVAL_MINUTES: '0' }) === 15 * 60_000,
  );
  check(
    'fresh probes raise no warning',
    probes.serviceChecksStaleWarning(0.5) === null,
  );
  check(
    'stale probes are reported with the action',
    (probes.serviceChecksStaleWarning(3) ?? '').includes('service-checks'),
    String(probes.serviceChecksStaleWarning(3)),
  );
  check('no probe history is not a stale warning', probes.serviceChecksStaleWarning(null) === null);
  check(
    'instrumentation starts the ticker at server boot',
    readFileSync(join(process.cwd(), 'instrumentation.ts'), 'utf8').includes('startServiceChecksTicker'),
  );
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
