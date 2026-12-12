// Восстановление: «снова отвечает» — новость, а не отсутствие новостей.
//
// Зачем отдельный тест: восстановление нельзя вывести из «ошибок нет» —
// провайдер мог просто не вызываться. Поэтому инцидент закрывается ровно один
// раз по отметке в журнале, а не на каждом тике. Проверяем правило и проводку.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-watchdog-recovery-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const watchdog = await import('../lib/admin/watchdog.ts');
const providers = await import('../lib/admin/watchdog-providers.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const NOW = new Date('2026-11-01T12:00:00.000Z');
const HOUR = 3_600_000;
const iso = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();

const providerFacts = (
  overrides: Partial<import('../lib/admin/watchdog-providers.ts').ProviderFacts> = {},
): import('../lib/admin/watchdog-providers.ts').ProviderFacts => ({
  provider: 'openrouter',
  configured: true,
  lastOkAt: iso(1 * HOUR),
  lastErrorAt: null,
  lastKind: null,
  consecutiveFailures: 0,
  errors24h: 0,
  ...overrides,
});

const healthyProvider = providers.deriveProviderHealth([providerFacts()], NOW)[0];
const unhealthyProvider = providers.deriveProviderHealth(
  [providerFacts({ lastOkAt: null, lastErrorAt: iso(2 * HOUR), lastKind: 'credits', consecutiveFailures: 1, errors24h: 1 })],
  NOW,
)[0];

const downtimeEntry = (
  overrides: Partial<import('../lib/admin/watchdog-downtime.ts').AgentDowntimeEntry> = {},
): import('../lib/admin/watchdog-downtime.ts').AgentDowntimeEntry => ({
  slug: 'revenue-scout',
  name: 'Revenue Scout',
  lastSuccessAt: iso(1 * HOUR),
  failedSinceSuccess: 0,
  lastError: null,
  state: 'ok',
  hoursSinceSuccess: 1,
  lastKind: null,
  ...overrides,
});

const mark = (key: string, msAgo = 2 * HOUR, severity: 'red' | 'warn' = 'red') => ({
  key,
  severity,
  sentAt: iso(msAgo),
});

const status = (overrides: {
  providers?: Array<typeof healthyProvider>;
  downtime?: Array<ReturnType<typeof downtimeEntry>>;
  incidents?: Array<import('../lib/admin/watchdog.ts').WatchdogIncident>;
} = {}) => ({
  providers: overrides.providers ?? [healthyProvider],
  downtime: overrides.downtime ?? [downtimeEntry()],
  incidents: overrides.incidents ?? [],
});

try {
  /* ------------------------------ правила --------------------------------- */

  const providerRecovery = watchdog.deriveRecoveries(
    new Map([['llm:openrouter', mark('llm:openrouter')]]),
    status(),
    NOW,
  );
  check('a recovered provider is reported', providerRecovery.length === 1);
  check('the recovery carries the label', providerRecovery[0]?.label === 'OpenRouter', providerRecovery[0]?.label);

  check(
    'a provider that is still down is not recovered',
    watchdog.deriveRecoveries(
      new Map([['llm:openrouter', mark('llm:openrouter')]]),
      status({
        providers: [unhealthyProvider],
        incidents: [
          { key: 'llm:openrouter', checkId: 'llm-providers', severity: 'red', title: 'x', hint: 'y' },
        ],
      }),
      NOW,
    ).length === 0,
  );

  check(
    'an unconfigured provider is not a recovery',
    watchdog.deriveRecoveries(
      new Map([['llm:vibecode', mark('llm:vibecode')]]),
      status(),
      NOW,
    ).length === 0,
  );

  const agentRecovery = watchdog.deriveRecoveries(
    new Map([['agent:revenue-scout', mark('agent:revenue-scout')]]),
    status(),
    NOW,
  );
  check('a recovered agent is reported', agentRecovery.length === 1);
  check('the agent name is used', agentRecovery[0]?.label === 'Revenue Scout');

  check(
    'an agent that is still idle is not recovered',
    watchdog.deriveRecoveries(
      new Map([['agent:revenue-scout', mark('agent:revenue-scout')]]),
      status({ downtime: [downtimeEntry({ state: 'red', hoursSinceSuccess: 30 })] }),
      NOW,
    ).length === 0,
  );

  // Агент выпал из снимка (нет прогонов за окно) — это «перестали смотреть», а
  // не «снова отвечает». Иначе Watchdog рапортует восстановление ровно тогда,
  // когда перестал видеть проблему.
  check(
    'an agent that fell out of the window is not a recovery',
    watchdog.deriveRecoveries(
      new Map([['agent:revenue-scout', mark('agent:revenue-scout')]]),
      status({ downtime: [] }),
      NOW,
    ).length === 0,
  );

  check(
    'an old incident is not announced again',
    watchdog.deriveRecoveries(
      new Map([['llm:openrouter', mark('llm:openrouter', 30 * HOUR)]]),
      status(),
      NOW,
    ).length === 0,
  );

  /* ------------------------------- сообщение ------------------------------ */

  const message = watchdog.buildRecoveryMessage(providerRecovery[0], NOW, 'https://getmono.site/admin/');
  check('the message says it recovered', message.includes('Восстановлено'), message);
  check('the message names the provider', message.includes('OpenRouter'));
  check('the message links to the admin', message.includes('https://getmono.site/admin/'));
  check('the message is HTML', message.includes('<b>'));
  check(
    'the message escapes the label',
    watchdog
      .buildRecoveryMessage({ key: 'llm:x', label: '<b>x</b>' }, NOW, 'https://x/')
      .includes('&lt;b&gt;'),
  );

  /* -------------------------- отметки в журнале --------------------------- */

  await watchdog.markWatchdogIncident(
    { key: 'llm:openrouter', checkId: 'llm-providers', severity: 'red', title: 'x', hint: 'y' },
    '2026-11-01',
    NOW,
  );
  check('the incident is marked open', (await watchdog.listWatchdogIncidentMarks()).has('llm:openrouter'));

  await watchdog.markWatchdogRecovered(providerRecovery[0], new Date(NOW.getTime() + 60_000));
  check(
    'a recovered mark closes the incident',
    !(await watchdog.listWatchdogIncidentMarks()).has('llm:openrouter'),
  );

  // Повторный отказ после восстановления — новый инцидент, его снова видно.
  await watchdog.markWatchdogIncident(
    { key: 'llm:openrouter', checkId: 'llm-providers', severity: 'red', title: 'x', hint: 'y' },
    '2026-11-02',
    new Date(NOW.getTime() + 2 * HOUR),
  );
  check(
    'a new incident after recovery is visible again',
    (await watchdog.listWatchdogIncidentMarks()).has('llm:openrouter'),
  );

  /* ------------------------------- проводка ------------------------------- */

  const route = (await import('node:fs')).readFileSync(
    new URL('../app/api/cron/watchdog/route.ts', import.meta.url),
    'utf8',
  );
  check('the cron route sends recoveries', route.includes('deriveRecoveries'));
  check('the cron route marks recoveries', route.includes('markWatchdogRecovered'));
  check('the cron route suppresses consequence alerts', route.includes('suppressed'));
  check('the cron route alarms about a missing digest', route.includes('buildDigestGapMessage'));
  check('planned digests can go to their own chat', route.includes('TELEGRAM_DIGEST_CHAT_ID'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
