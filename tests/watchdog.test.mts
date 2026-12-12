// Watchdog: rules, message, idempotency and the wiring of the daily cron.
//
// Everything here runs offline: `deriveWatchdogStatus` is a pure function of
// explicit facts, and the store falls back to JSON files in a temp directory.
// The Telegram message is built in the same module, so it is asserted here
// instead of in a browser.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-watchdog-agents-'));
process.env.MONO_ADMIN_ACTIONS_STORE = join(
  mkdtempSync(join(tmpdir(), 'mono-watchdog-audit-')),
  'admin-actions.json',
);
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const watchdog = await import('../lib/admin/watchdog.ts');
const croFetcher = await import('../lib/cro/fetcher.ts');
const providerHealth = await import('../lib/admin/watchdog-providers.ts');
const downtimeModule = await import('../lib/admin/watchdog-downtime.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const items = () => [...watchdog.WATCHDOG_CHECK_IDS];

/** Спокойные сутки: все источники пустые. */
function facts(overrides: Partial<import('../lib/admin/watchdog.ts').WatchdogInput> = {}) {
  return {
    now: new Date('2026-11-01T05:00:00.000Z'),
    overdueTasks: [],
    stuckRuns: [],
    queue: { pending: 0, stale: 0, oldestHours: 0, agents: [] },
    hunter: null,
    errors: [],
    errorCount: 0,
    providers: [],
    agentsDowntime: [],
    warnings: [],
    adminUrl: 'https://getmono.site/admin/',
    ...overrides,
  };
}

try {
  /* ------------------------------ thresholds ------------------------------ */

  check('overdue grace is 30 minutes', watchdog.WATCHDOG_OVERDUE_GRACE_MINUTES === 30);
  check(
    'the queue threshold is the CRO one (single source of truth)',
    watchdog.WATCHDOG_STALE_QUEUE_HOURS === croFetcher.CRO_STALE_DRAFT_HOURS,
  );
  check('the queue threshold is 24 hours', watchdog.WATCHDOG_STALE_QUEUE_HOURS === 24);
  check('errors are counted over 24 hours', watchdog.WATCHDOG_ERROR_WINDOW_HOURS === 24);
  check(
    'the module reuses the CRO constant instead of a copy',
    read('lib/admin/watchdog.ts').includes('CRO_STALE_DRAFT_HOURS'),
  );

  /* -------------------------------- clean day ----------------------------- */

  const clean = watchdog.deriveWatchdogStatus(facts());
  check('a clean day is ok', clean.status === 'ok', clean.status);
  check('there are exactly five checks', clean.items.length === 5);
  check(
    'the checks are reported in a fixed order',
    clean.items.map((item) => item.id).join(',') === items().join(','),
  );
  check(
    'every clean check has no hint',
    clean.items.every((item) => item.severity === 'ok' && item.hint === ''),
  );
  check('a clean day still sends a heartbeat', clean.message.includes('Всё спокойно'), clean.message);
  check('the heartbeat links to the admin', clean.message.includes('https://getmono.site/admin/'));
  check('the status carries the admin url', clean.adminUrl === 'https://getmono.site/admin/');
  check('a clean day has no incidents', clean.incidents.length === 0);
  check(
    'the header is Tbilisi time, not UTC',
    clean.message.includes('01.11.2026') && clean.message.includes('09:00'),
    clean.message.split('\n')[0],
  );

  // 21:30 UTC is already the next day in Tbilisi (UTC+4).
  const lateEvening = watchdog.deriveWatchdogStatus(
    facts({ now: new Date('2026-10-31T21:30:00.000Z') }),
  );
  check('the date key rolls over on Tbilisi midnight', lateEvening.dateKey === '2026-11-01', lateEvening.dateKey);

  /* --------------------------- overdue tasks ------------------------------ */

  const oneOverdue = watchdog.deriveWatchdogStatus(
    facts({ overdueTasks: [{ name: 'Ночной разбор', agentName: 'Ночная смена', lateMinutes: 45 }] }),
  );
  check('one overdue task is a warning', oneOverdue.status === 'warn', oneOverdue.status);
  check(
    'the overdue task is named with its lateness',
    oneOverdue.items[0]?.title.includes('1 задача просрочена') &&
      oneOverdue.items[0]?.evidence.includes('Ночной разбор') &&
      oneOverdue.items[0]?.evidence.includes('45 мин'),
    oneOverdue.items[0]?.evidence,
  );
  check('a warning suggests a concrete action', (oneOverdue.items[0]?.hint.length ?? 0) > 20);

  const threeOverdue = watchdog.deriveWatchdogStatus(
    facts({
      overdueTasks: [
        { name: 'A', agentName: 'agent', lateMinutes: 40 },
        { name: 'B', agentName: 'agent', lateMinutes: 50 },
        { name: 'C', agentName: 'agent', lateMinutes: 60 },
      ],
    }),
  );
  check('three overdue tasks are critical', threeOverdue.status === 'red', threeOverdue.status);

  const stuck = watchdog.deriveWatchdogStatus(
    facts({ stuckRuns: [{ taskName: 'Ночной разбор', minutes: 7 }] }),
  );
  check('an orphaned run is critical on its own', stuck.status === 'red', stuck.status);
  check(
    'the orphaned run is named',
    stuck.items[0]?.title.includes('1 запуск завис') && stuck.items[0]?.evidence.includes('завис'),
    stuck.items[0]?.title,
  );

  /* ------------------------------ stale queue ----------------------------- */

  const oneStale = watchdog.deriveWatchdogStatus(
    facts({
      queue: { pending: 1, stale: 1, oldestHours: 30, agents: ['Hunter'] },
    }),
  );
  check('one stale draft is a warning', oneStale.status === 'warn', oneStale.status);
  check(
    'the stale draft names its age and agent',
    oneStale.items[1]?.title.includes('1 черновик ждёт дольше 24 ч') &&
      oneStale.items[1]?.evidence.includes('30 ч') &&
      oneStale.items[1]?.evidence.includes('Hunter'),
    oneStale.items[1]?.evidence,
  );

  const twoStale = watchdog.deriveWatchdogStatus(
    facts({ queue: { pending: 2, stale: 2, oldestHours: 40, agents: [] } }),
  );
  check('two stale drafts are still a warning', twoStale.status === 'warn', twoStale.status);

  const threeStale = watchdog.deriveWatchdogStatus(
    facts({ queue: { pending: 3, stale: 3, oldestHours: 40, agents: [] } }),
  );
  check('three stale drafts are critical', threeStale.status === 'red', threeStale.status);

  const veryOld = watchdog.deriveWatchdogStatus(
    facts({ queue: { pending: 1, stale: 1, oldestHours: 80, agents: [] } }),
  );
  check('a draft older than 72 h is critical alone', veryOld.status === 'red', veryOld.status);

  const pendingOnly = watchdog.deriveWatchdogStatus(
    facts({ queue: { pending: 5, stale: 0, oldestHours: 2, agents: [] } }),
  );
  check('fresh pending drafts are not an alert', pendingOnly.status === 'ok', pendingOnly.status);

  /* -------------------------------- hunter -------------------------------- */

  const hunterFresh = watchdog.deriveWatchdogStatus(
    facts({ hunter: { name: 'Outreach Agent (Hunter)', waitingProspects: 12, lastRunHours: 2 } }),
  );
  check('a hunter that ran recently is fine', hunterFresh.status === 'ok', hunterFresh.status);

  const hunterQuiet = watchdog.deriveWatchdogStatus(
    facts({ hunter: { name: 'Outreach Agent (Hunter)', waitingProspects: 12, lastRunHours: 30 } }),
  );
  check('hunter silence beyond 24 h is a warning', hunterQuiet.status === 'warn', hunterQuiet.status);
  check(
    'the silence names the waiting prospects',
    hunterQuiet.items[1]?.evidence.includes('12 проспектов ждут'),
    hunterQuiet.items[1]?.evidence,
  );

  const hunterSilent = watchdog.deriveWatchdogStatus(
    facts({ hunter: { name: 'Outreach Agent (Hunter)', waitingProspects: 12, lastRunHours: 60 } }),
  );
  check('hunter silence beyond 48 h is critical', hunterSilent.status === 'red', hunterSilent.status);

  // Месяц молчания — уже не авария, а долг: warn с точным возрастом, иначе
  // ежедневный красный (и копия основателю) приучает не читать канал.
  const hunterChronic = watchdog.deriveWatchdogStatus(
    facts({ hunter: { name: 'Outreach Agent (Hunter)', waitingProspects: 4, lastRunHours: 30 * 24 } }),
  );
  check('a month of hunter silence is a debt, not an incident', hunterChronic.status === 'warn', hunterChronic.status);
  check(
    'the chronic silence is still reported with its age',
    hunterChronic.items[1]?.title.includes('30 дн'),
    hunterChronic.items[1]?.title,
  );

  const hunterNever = watchdog.deriveWatchdogStatus(
    facts({ hunter: { name: 'Outreach Agent (Hunter)', waitingProspects: 3, lastRunHours: null } }),
  );
  // Ни разу не запускался — незакрытая настройка, а не регресс: warn, не red.
  // Красный здесь месяцами держал дайджест красным при пустой очереди.
  check('a hunter that never ran is a warning, not a regression', hunterNever.status === 'warn', hunterNever.status);
  check(
    'never having run is said out loud',
    hunterNever.items[1]?.title.includes('ещё не запускался'),
    hunterNever.items[1]?.title,
  );

  /* -------------------------------- errors -------------------------------- */

  const oneError = watchdog.deriveWatchdogStatus(
    facts({
      errors: [{ source: 'LLM', message: 'insufficient credits', at: '2026-11-01T03:00:00.000Z' }],
      errorCount: 1,
    }),
  );
  check('one error is a warning', oneError.status === 'warn', oneError.status);
  check(
    'the error carries its source and text',
    oneError.items[2]?.evidence.includes('LLM') && oneError.items[2]?.evidence.includes('insufficient credits'),
    oneError.items[2]?.evidence,
  );

  const codedError = watchdog.deriveWatchdogStatus(
    facts({
      errors: [
        {
          source: 'OpenRouter',
          message: 'insufficient credits',
          kind: 'credits',
          status: 402,
          at: '2026-11-01T03:00:00.000Z',
        },
      ],
      errorCount: 1,
    }),
  );
  check(
    'the http status is visible in the evidence',
    codedError.items[2]?.evidence.includes('[402]'),
    codedError.items[2]?.evidence,
  );
  const kindOnlyError = watchdog.deriveWatchdogStatus(
    facts({
      errors: [{ source: 'DeepSeek', message: 'slow down', kind: 'rate_limit', at: '2026-11-01T03:00:00.000Z' }],
      errorCount: 1,
    }),
  );
  check(
    'the failure class is visible when there is no status',
    kindOnlyError.items[2]?.evidence.includes('(rate_limit)'),
    kindOnlyError.items[2]?.evidence,
  );

  const manyErrors = watchdog.deriveWatchdogStatus(
    facts({
      errors: [{ source: 'LLM', message: 'x', at: '2026-11-01T03:00:00.000Z' }],
      errorCount: 5,
    }),
  );
  check('five errors are critical', manyErrors.status === 'red', manyErrors.status);
  check(
    'the error count, not just the sample, is reported',
    manyErrors.items[2]?.title.includes('5 ошибок'),
    manyErrors.items[2]?.title,
  );

  /* --------------------------- providers and downtime --------------------- */

  const now = facts().now;
  const providerFacts = (
    overrides: Partial<import('../lib/admin/watchdog-providers.ts').ProviderFacts> = {},
  ): import('../lib/admin/watchdog-providers.ts').ProviderFacts => ({
    provider: 'openrouter',
    configured: true,
    lastOkAt: null,
    lastErrorAt: null,
    lastKind: null,
    consecutiveFailures: 0,
    errors24h: 0,
    ...overrides,
  });

  const downProvider = providerHealth.deriveProviderHealth(
    [
      providerFacts({
        lastErrorAt: '2026-11-01T03:00:00.000Z',
        lastKind: 'credits',
        consecutiveFailures: 2,
        errors24h: 2,
      }),
    ],
    now,
  )[0];
  check('credits without a later success is down', downProvider.state === 'down', downProvider.state);
  check('the billing url is exposed', typeof downProvider.billingUrl === 'string', String(downProvider.billingUrl));

  const downStatus = watchdog.deriveWatchdogStatus(facts({ providers: [downProvider] }));
  check('a downed provider is critical', downStatus.status === 'red', downStatus.status);
  check(
    'the alert names the provider and the reason',
    downStatus.message.includes('OpenRouter: нет баланса (402)'),
    downStatus.message,
  );
  check('the alert carries the action hint', downStatus.message.includes('Пополните баланс'));
  check(
    'an incident is derived for a downed provider',
    downStatus.incidents.some((incident) => incident.key === 'llm:openrouter' && incident.severity === 'red'),
  );

  const markup = watchdog.buildWatchdogReplyMarkup([downProvider], 'https://getmono.site/admin/');
  check(
    'the billing button is built for a downed provider',
    Boolean(markup) && JSON.stringify(markup).includes('openrouter.ai'),
    JSON.stringify(markup),
  );
  check('no buttons when everything is fine', watchdog.buildWatchdogReplyMarkup([], 'https://x/') === undefined);

  const okProvider = providerHealth.deriveProviderHealth(
    [providerFacts({ lastOkAt: '2026-11-01T04:00:00.000Z' })],
    now,
  )[0];
  check('a recent success is ok', okProvider.state === 'ok', okProvider.state);

  const recovered = providerHealth.deriveProviderHealth(
    [
      providerFacts({
        lastErrorAt: '2026-10-30T03:00:00.000Z',
        lastKind: 'credits',
        lastOkAt: '2026-11-01T04:00:00.000Z',
      }),
    ],
    now,
  )[0];
  check('a success after an old error is ok', recovered.state === 'ok', recovered.state);

  const unconfigured = providerHealth.deriveProviderHealth(
    [providerFacts({ provider: 'vibecode', configured: false })],
    now,
  )[0];
  check('an unconfigured provider is not an alert', unconfigured.state === 'unconfigured');
  check(
    'an unconfigured provider cannot break the status',
    watchdog.deriveWatchdogStatus(facts({ providers: [unconfigured] })).status === 'ok',
  );

  /* --- провайдер без вызовов: «неизвестно», а не «всё хорошо» --- */

  const unknownProvider = providerHealth.deriveProviderHealth([providerFacts()], now)[0];
  check('no calls is unknown', unknownProvider.state === 'unknown', unknownProvider.state);
  const unknownStatus = watchdog.deriveWatchdogStatus(facts({ providers: [unknownProvider] }));
  check(
    'a provider without calls is not reported as healthy',
    unknownStatus.status === 'warn',
    unknownStatus.status,
  );
  check(
    'the silent provider is named as silent',
    unknownStatus.message.includes('не вызывался') && !unknownStatus.message.includes('Все провайдеры отвечают'),
    unknownStatus.message,
  );

  /**
   * Бесплатный резерв молчит, пока платные живы: это его норма, а не «провайдер
   * не вызывался». И наоборот, успешный резерв не должен закрывать инцидент
   * платного провайдера — иначе деградация выглядела бы как полное здоровье.
   */
  const idleReserve = providerHealth.deriveProviderHealth(
    [providerFacts({ provider: 'free_fallback' })],
    now,
  )[0];
  check('the idle free reserve is unknown', idleReserve.state === 'unknown', idleReserve.state);
  const idleStatus = watchdog.deriveWatchdogStatus(facts({ providers: [okProvider, idleReserve] }));
  const idleProvidersCheck = idleStatus.items.find((item) => item.id === 'llm-providers');
  check(
    'an idle reserve does not raise a false warning',
    idleStatus.status === 'ok' && idleProvidersCheck?.severity === 'ok',
    `${idleStatus.status}: ${idleProvidersCheck?.title ?? 'no llm-providers item'}`,
  );

  const healthyReserve = providerHealth.deriveProviderHealth(
    [providerFacts({ provider: 'free_fallback', lastOkAt: '2026-11-01T04:30:00.000Z' })],
    now,
  )[0];
  const maskedStatus = watchdog.deriveWatchdogStatus(
    facts({ providers: [downProvider, healthyReserve] }),
  );
  check(
    'a healthy reserve does not mask a downed paid provider',
    maskedStatus.status === 'red' && maskedStatus.message.includes('OpenRouter'),
    `${maskedStatus.status}: ${maskedStatus.message}`,
  );

  const staleAgent = downtimeModule.deriveAgentDowntime(
    [
      {
        slug: 'revenue-scout',
        name: 'Revenue Scout',
        lastSuccessAt: '2026-10-31T03:00:00.000Z',
        failedSinceSuccess: 1,
        lastError: 'OpenRouter 402: credits',
      },
    ],
    now,
  )[0];
  check('26 hours without a result is critical', staleAgent.state === 'red', staleAgent.state);
  check('the downtime carries the error class', staleAgent.lastKind === 'credits', String(staleAgent.lastKind));

  const freshAgent = downtimeModule.deriveAgentDowntime(
    [
      {
        slug: 'cro',
        name: 'CRO',
        lastSuccessAt: '2026-11-01T04:00:00.000Z',
        failedSinceSuccess: 0,
        lastError: null,
      },
    ],
    now,
  )[0];
  check('a fresh result is ok', freshAgent.state === 'ok', freshAgent.state);

  const threeFails = downtimeModule.deriveAgentDowntime(
    [
      {
        slug: 'hunter',
        name: 'Hunter',
        lastSuccessAt: null,
        failedSinceSuccess: 3,
        lastError: 'timeout',
      },
    ],
    now,
  )[0];
  check('three failures without a success are critical', threeFails.state === 'red', threeFails.state);

  const downtimeStatus = watchdog.deriveWatchdogStatus(facts({ agentsDowntime: [staleAgent] }));
  check('agent downtime makes the day critical', downtimeStatus.status === 'red', downtimeStatus.status);
  check(
    'the alert names the idle agent',
    downtimeStatus.message.includes('Revenue Scout') && downtimeStatus.message.includes('Простой агентов'),
    downtimeStatus.message,
  );

  /* ---------------------------- worst status ------------------------------ */

  const mixed = watchdog.deriveWatchdogStatus(
    facts({
      overdueTasks: [{ name: 'A', agentName: 'agent', lateMinutes: 40 }],
      hunter: { name: 'Hunter', waitingProspects: 1, lastRunHours: 60 },
    }),
  );
  check('the worst check wins', mixed.status === 'red', mixed.status);
  check(
    'only the failing checks are listed in the message',
    mixed.message.includes('Задачи') && mixed.message.includes('Очередь') && !mixed.message.includes('Ошибки'),
    mixed.message,
  );
  check('the message names how many checks are clean', mixed.message.includes('✅ Чисто: 3 из 5'));

  /* --------------------- ссылки вместо голых адресов ---------------------- */

  check(
    'the failing item links straight to its admin tab',
    oneOverdue.message.includes('/admin/tasks/'),
    oneOverdue.message,
  );
  check(
    'the admin link is an anchor, not a bare url',
    oneOverdue.message.includes('<a href="https://getmono.site/admin/">Открыть админку</a>'),
    oneOverdue.message,
  );
  check(
    'the message has no bare "Открыть админку:" line',
    !oneOverdue.message.includes('Открыть админку: '),
    oneOverdue.message,
  );

  /* ------------------------------ escaping -------------------------------- */

  const ugly = watchdog.deriveWatchdogStatus(
    facts({
      overdueTasks: [{ name: '<b>взлом</b>', agentName: 'agent', lateMinutes: 40 }],
    }),
  );
  check(
    'task names are escaped for parse_mode HTML',
    ugly.message.includes('&lt;b&gt;взлом&lt;/b&gt;') && !ugly.message.includes('<b>взлом</b>'),
    ugly.message,
  );

  /* ------------------------------ warnings -------------------------------- */

  const partial = watchdog.deriveWatchdogStatus(facts({ warnings: ['Очередь действий не прочитана: timeout'] }));
  check(
    'a failed source is shown in the message',
    partial.message.includes('Данные неполные') && partial.message.includes('timeout'),
    partial.message,
  );
  check('warnings are capped in the payload', partial.warnings.length <= 3);

  /* --------------------------- idempotency -------------------------------- */

  const day = watchdog.deriveWatchdogStatus(facts());
  check('nothing is marked as sent before the first run', !(await watchdog.watchdogAlreadySentToday(day.dateKey)));

  await watchdog.markWatchdogSent(day);
  check('the day is marked as sent', await watchdog.watchdogAlreadySentToday(day.dateKey));
  check('another day is still unsent', !(await watchdog.watchdogAlreadySentToday('2026-11-02')));

  const audit = read('lib/admin/watchdog.ts');
  check('the alert is audited under its own action', audit.includes("WATCHDOG_ALERT_ACTION = 'watchdog_alert'"));

  /* ------------------------------- wiring --------------------------------- */

  const cronRoute = read('app/api/cron/watchdog/route.ts');
  check('the cron route is fail-closed without CRON_SECRET', cronRoute.includes('process.env.CRON_SECRET') && cronRoute.includes('503'));
  check('the cron route checks the secret header', cronRoute.includes("x-cron-secret") && cronRoute.includes('timingSafeEqual'));
  check(
    'the cron route sends the message itself',
    cronRoute.includes('deliver(watchdog.message') && cronRoute.includes('sendTelegram('),
  );
  check(
    'the cron route supports the incident mode',
    cronRoute.includes("mode === 'incidents'") && cronRoute.includes('shouldSendIncident'),
  );
  check(
    'the cron route duplicates critical alerts to the founder',
    cronRoute.includes('TELEGRAM_FOUNDER_CHAT_ID'),
  );
  check(
    'the incident workflow runs every fifteen minutes',
    read('.github/workflows/watchdog-incidents.yml').includes("cron: '*/15 * * * *'"),
  );
  check(
    'a failed digest alerts the chat directly',
    read('.github/workflows/watchdog.yml').includes('if: failure()') &&
      read('.github/workflows/watchdog.yml').includes('TELEGRAM_BOT_TOKEN'),
  );
  check('the cron route is idempotent per day', cronRoute.includes('watchdogAlreadySentToday'));
  check(
    'a failed Telegram call does not mark the day as sent',
    cronRoute.indexOf('if (!sent.ok)') < cronRoute.indexOf('await markWatchdogSent(watchdog)'),
  );

  const adminRoute = read('app/api/admin/watchdog/route.ts');
  check('the admin route requires the admin cookie', adminRoute.includes('isAdminRequest'));
  check('the admin route is not cacheable', adminRoute.includes('no-store'));

  const workflow = read('.github/workflows/watchdog.yml');
  check('the workflow runs at 05:00 UTC (09:00 Tbilisi)', workflow.includes("cron: '0 5 * * *'"));
  check('the workflow calls the watchdog route', workflow.includes('/api/cron/watchdog/'));
  check(
    'the workflow passes the repo secrets',
    workflow.includes('secrets.SITE_URL') && workflow.includes('secrets.CRON_SECRET'),
  );

  check(
    'the admin client exposes the watchdog fetch',
    read('lib/admin/client.ts').includes('fetchAdminWatchdog'),
  );
  check(
    'the overview no longer renders the watchdog banner',
    !read('components/admin/overview-panel.tsx').includes('WatchdogBanner'),
  );
  check(
    'the notifications tab keeps the watchdog status row',
    read('components/admin/notifications-panel.tsx').includes('Watchdog · '),
  );
  check(
    'both locales carry the watchdog labels',
    (read('lib/admin-i18n.ts').match(/watchdog: \{/g) ?? []).length >= 3,
  );
  check('the test is wired into npm test', read('package.json').includes('tests/watchdog.test.mts'));
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
