// Инциденты Watchdog: что доставляется вне суточного дайджеста и как не спамить.
//
// Зачем отдельный тест: красный инцидент в 10:01 раньше ждал до 09:00
// следующего дня. Теперь его отправляет тик каждые 15 минут, и цена ошибки —
// либо спам каждые 15 минут, либо тишина при ухудшении. Проверяем правило
// повтора, текст сообщения и отметки в журнале (файловый режим).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-watchdog-incidents-'));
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

const NOW = new Date('2026-11-01T10:07:00.000Z');
const HOUR = 3_600_000;

const providerFacts = (
  overrides: Partial<import('../lib/admin/watchdog-providers.ts').ProviderFacts> = {},
): import('../lib/admin/watchdog-providers.ts').ProviderFacts => ({
  provider: 'openrouter',
  configured: true,
  lastOkAt: null,
  lastErrorAt: new Date(NOW.getTime() - 2 * HOUR).toISOString(),
  lastKind: 'credits',
  consecutiveFailures: 2,
  errors24h: 2,
  ...overrides,
});

const downProvider = providers.deriveProviderHealth([providerFacts()], NOW)[0];
const healthy = providers.deriveProviderHealth(
  [providerFacts({ provider: 'deepseek', lastOkAt: new Date(NOW.getTime() - HOUR).toISOString(), lastErrorAt: null, lastKind: null })],
  NOW,
)[0];

try {
  /* ---------------------------- что считается инцидентом ------------------- */

  const incidents = watchdog.deriveIncidents([downProvider, healthy], []);
  check('a downed provider is an incident', incidents.length === 1 && incidents[0].key === 'llm:openrouter');
  check('the incident is critical', incidents[0].severity === 'red');
  check('a healthy provider is not an incident', !incidents.some((incident) => incident.key === 'llm:deepseek'));

  const degraded = providers.deriveProviderHealth(
    [
      providerFacts({
        provider: 'deepseek',
        lastOkAt: new Date(NOW.getTime() - 2 * HOUR).toISOString(),
        lastErrorAt: new Date(NOW.getTime() - HOUR).toISOString(),
        lastKind: 'unavailable',
        consecutiveFailures: 2,
      }),
    ],
    NOW,
  )[0];
  const degradedIncidents = watchdog.deriveIncidents([degraded], []);
  check(
    'degraded waits for the digest instead of paging',
    degradedIncidents.length === 0,
    JSON.stringify(degradedIncidents),
  );

  /* ------------------------------- повтор ---------------------------------- */

  const incident = incidents[0];
  check('the first incident is sent', watchdog.shouldSendIncident(incident, undefined, NOW));
  check(
    'the same incident within four hours is skipped',
    !watchdog.shouldSendIncident(
      incident,
      { key: incident.key, severity: 'red', sentAt: new Date(NOW.getTime() - HOUR).toISOString() },
      NOW,
    ),
  );
  check(
    'the same incident after four hours is sent again',
    watchdog.shouldSendIncident(
      incident,
      { key: incident.key, severity: 'red', sentAt: new Date(NOW.getTime() - 5 * HOUR).toISOString() },
      NOW,
    ),
  );
  check(
    'a worsening from warn to red is sent immediately',
    watchdog.shouldSendIncident(
      incident,
      { key: incident.key, severity: 'warn', sentAt: new Date(NOW.getTime() - 0.5 * HOUR).toISOString() },
      NOW,
    ),
  );
  check(
    'a fresh mark with a broken timestamp is not a reason to stay silent',
    watchdog.shouldSendIncident(incident, { key: incident.key, severity: 'red', sentAt: 'not-a-date' }, NOW),
  );

  /* ------------------------------- сообщение ------------------------------- */

  const message = watchdog.buildIncidentMessage(incident, NOW, 'https://getmono.site/admin/');
  check('the message names the provider', message.includes('OpenRouter'), message);
  check('the message names the reason', message.includes('нет баланса'), message);
  check('the message carries the action', message.includes('Пополните баланс'), message);
  check('the message links to the admin', message.includes('https://getmono.site/admin/'));
  check('the message is HTML', message.includes('<b>'));
  check(
    'the message escapes untrusted text',
    watchdog
      .buildIncidentMessage(
        { ...incident, title: '<script>alert(1)</script>' },
        NOW,
        'https://x/',
      )
      .includes('&lt;script&gt;'),
  );

  /* ------------------------- отметки в журнале ---------------------------- */

  check('nothing is marked before the first send', (await watchdog.listWatchdogIncidentMarks()).size === 0);
  await watchdog.markWatchdogIncident(incident, '2026-11-01', NOW);
  const marks = await watchdog.listWatchdogIncidentMarks();
  check('the incident is marked', marks.has(incident.key));
  check('the mark keeps the severity', marks.get(incident.key)?.severity === 'red');
  check('the mark keeps the time', marks.get(incident.key)?.sentAt === NOW.toISOString());
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
