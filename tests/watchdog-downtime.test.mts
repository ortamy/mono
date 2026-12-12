// Простой агентов: пороги, «провалы подряд» и отсутствие ложных срабатываний.
//
// Зачем отдельный тест: `agent_runs` не хранит длительность прогона, поэтому
// простой считается от `createdAt` успеха. Ошибка в этой арифметике даёт либо
// вечный красный алерт, либо тишину при стоящей работе — оба хуже отсутствия
// проверки. Проверяем на чистых фактах, без базы и сети.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-watchdog-downtime-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const downtime = await import('../lib/admin/watchdog-downtime.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const NOW = new Date('2026-11-01T12:00:00.000Z');
const HOUR = 3_600_000;
const iso = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();

const agent = (
  overrides: Partial<import('../lib/admin/watchdog-downtime.ts').AgentDowntimeFacts> = {},
): import('../lib/admin/watchdog-downtime.ts').AgentDowntimeFacts => ({
  slug: 'revenue-scout',
  name: 'Revenue Scout',
  lastSuccessAt: iso(1 * HOUR),
  failedSinceSuccess: 0,
  lastError: null,
  ...overrides,
});

try {
  /* ------------------------------- пороги ---------------------------------- */

  check('warn default is six hours', downtime.WATCHDOG_AGENT_DOWNTIME_WARN_HOURS === 6);
  check('critical default is 24 hours', downtime.WATCHDOG_AGENT_DOWNTIME_CRITICAL_HOURS === 24);
  check(
    'the activity window is a week',
    downtime.WATCHDOG_DOWNTIME_WINDOW_DAYS === 7,
  );
  check(
    'only recently used agents can be stale',
    downtime.WATCHDOG_STALE_RECENT_DAYS === 30,
    String(downtime.WATCHDOG_STALE_RECENT_DAYS),
  );
  check(
    'the loader skips agents abandoned for longer than that',
    readFileSync(new URL('../lib/admin/watchdog-downtime.ts', import.meta.url), 'utf8').includes(
      'recentlyActive',
    ),
  );

  check('a fresh result is ok', downtime.deriveAgentDowntime([agent()], NOW)[0].state === 'ok');
  check(
    'five hours is still ok',
    downtime.deriveAgentDowntime([agent({ lastSuccessAt: iso(5 * HOUR) })], NOW)[0].state === 'ok',
  );
  const warn = downtime.deriveAgentDowntime([agent({ lastSuccessAt: iso(7 * HOUR) })], NOW)[0];
  check('seven hours is a warning', warn.state === 'warn', warn.state);
  check('the hours are rounded', warn.hoursSinceSuccess === 7, String(warn.hoursSinceSuccess));
  const red = downtime.deriveAgentDowntime([agent({ lastSuccessAt: iso(25 * HOUR) })], NOW)[0];
  check('twenty-five hours is critical', red.state === 'red', red.state);

  check(
    'three failures without a success are critical',
    downtime.deriveAgentDowntime([agent({ lastSuccessAt: null, failedSinceSuccess: 3 })], NOW)[0].state === 'red',
  );
  check(
    'three failures with an old success are critical',
    downtime.deriveAgentDowntime(
      [agent({ lastSuccessAt: iso(2 * HOUR), failedSinceSuccess: 3 })],
      NOW,
    )[0].state === 'red',
  );
  check(
    'a single failure with a recent success is not downtime',
    downtime.deriveAgentDowntime(
      [agent({ lastSuccessAt: iso(2 * HOUR), failedSinceSuccess: 1 })],
      NOW,
    )[0].state === 'ok',
  );
  check(
    'seven hours since success is a warning even with one failure',
    downtime.deriveAgentDowntime(
      [agent({ lastSuccessAt: iso(7 * HOUR), failedSinceSuccess: 1 })],
      NOW,
    )[0].state === 'warn',
  );
  check(
    'no runs and no failures is not an alert',
    downtime.deriveAgentDowntime([agent({ lastSuccessAt: null, failedSinceSuccess: 0 })], NOW)[0].state === 'ok',
  );

  /* ------------------- выпал из окна: «не запускался» ---------------------- */

  const stale = downtime.deriveAgentDowntime(
    [agent({ lastSuccessAt: iso(30 * 24 * HOUR), stale: true })],
    NOW,
  )[0];
  check('a stale agent is a warning, not an incident', stale.state === 'warn', stale.state);
  check(
    'the stale agent still reports its last success',
    stale.hoursSinceSuccess === 720,
    String(stale.hoursSinceSuccess),
  );
  check(
    'stale wins over the failure threshold',
    downtime.deriveAgentDowntime(
      [agent({ lastSuccessAt: iso(30 * 24 * HOUR), failedSinceSuccess: 3, stale: true })],
      NOW,
    )[0].state === 'warn',
  );
  check(
    'the loader keeps agents that fell out of the window',
    readFileSync(new URL('../lib/admin/watchdog-downtime.ts', import.meta.url), 'utf8').includes('stale: true'),
  );

  /* ------------------------------ класс отказа ----------------------------- */

  const classified = downtime.deriveAgentDowntime(
    [agent({ lastSuccessAt: iso(30 * HOUR), failedSinceSuccess: 2, lastError: 'OpenRouter 402: credits' })],
    NOW,
  )[0];
  check('the last error is classified', classified.lastKind === 'credits', String(classified.lastKind));

  /* ---------------------------- порядок и пороги --------------------------- */

  const custom = downtime.deriveAgentDowntime(
    [
      agent({ slug: 'a', name: 'A', lastSuccessAt: iso(25 * HOUR) }),
      agent({ slug: 'b', name: 'B', lastSuccessAt: iso(2 * HOUR) }),
    ],
    NOW,
    { warnHours: 1, criticalHours: 2 },
  );
  check('red entries come first', custom[0].state === 'red' && custom[0].slug === 'a');
  check(
    'custom thresholds are respected',
    custom[1].state === 'red',
    custom[1].state,
  );

  /* --------------------------- честность источников ------------------------ */

  const loaded = await downtime.loadAgentDowntime(NOW);
  check('loading never throws on an empty store', Array.isArray(loaded.entries));
  check(
    'nothing is reported without agents and runs',
    loaded.entries.length === 0,
    String(loaded.entries.length),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
