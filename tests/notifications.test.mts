// Notifications tab: curation of the audit log, agent-run merge, read-state
// wiring and RU/EN parity.
//
// Everything runs offline: `toNotification` and `mergeNotifications` are pure
// functions of explicit rows, and the dictionaries are plain objects. No reader
// is called, so the test works in file mode and in CI without Supabase.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

process.env.MONO_AGENTS_STORE_DIR = mkdtempSync(join(tmpdir(), 'mono-notifications-agents-'));
process.env.MONO_ADMIN_ACTIONS_STORE = join(
  mkdtempSync(join(tmpdir(), 'mono-notifications-audit-')),
  'admin-actions.json',
);
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const notifications = await import('../lib/admin/notifications.ts');
const { adminMessages } = await import('../lib/admin-i18n.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

type Row = import('../lib/admin/audit.ts').AdminActionRecord;
type RunHeader = import('../lib/agents/store.ts').AgentRunHeader;

function row(overrides: Partial<Row> & { action: string }): Row {
  return {
    id: 'a1',
    actor: 'admin',
    action: overrides.action,
    entityType: null,
    entityId: null,
    details: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  };
}

const lookup = {
  agentsById: new Map([['agent-1', { name: 'Hunter', slug: 'outreach-hunter' }]]),
  tasksById: new Map([['task-1', { name: 'Дайджест', agentId: 'agent-1' }]]),
};

const mapped = (actionRow: Row) => notifications.toNotification(actionRow, lookup);

try {
  /* ------------------------------ отбор ------------------------------ */

  const taskDone = mapped(
    row({
      action: 'task.run',
      entityType: 'task',
      entityId: 'task-1',
      details: { runId: 'r1', type: 'custom', trigger: 'schedule' },
    }),
  );
  check(
    'task.run becomes a successful task notification',
    taskDone?.kind === 'task' && taskDone.severity === 'success' && taskDone.target === 'tasks',
  );
  check(
    'task.run resolves the task name and its agent',
    taskDone?.subject === 'Дайджест' && taskDone.agentSlug === 'outreach-hunter',
  );

  const taskFailed = mapped(
    row({
      action: 'task.run_failed',
      entityType: 'task',
      entityId: 'task-1',
      details: { error: 'x'.repeat(400) },
    }),
  );
  check(
    'failed task is an error with a clipped message',
    taskFailed?.severity === 'error' &&
      (taskFailed.detail?.length ?? 0) <= 200 &&
      taskFailed.detail?.endsWith('…') === true,
  );

  const agentReport = mapped(
    row({
      action: 'agent.run',
      entityType: 'agent',
      entityId: 'agent-1',
      details: { runId: 'r1', valueGenerated: true },
    }),
  );
  check(
    'agent.run resolves the agent from the entity',
    agentReport?.kind === 'report' &&
      agentReport.agentName === 'Hunter' &&
      agentReport.severity === 'success' &&
      agentReport.target === 'agents',
  );

  const draft = mapped(row({ action: 'action.draft', actor: 'agent:agent-1' }));
  check(
    'queue events resolve the agent from the actor prefix',
    draft?.agentSlug === 'outreach-hunter' && draft.kind === 'queue' && draft.target === 'actions',
  );

  const llm = mapped(
    row({
      action: 'llm_error',
      actor: 'system',
      details: { provider: 'openrouter', message: '402 no balance' },
    }),
  );
  check(
    'llm_error is an error pointing at analytics',
    llm?.severity === 'error' &&
      llm.subject === 'openrouter' &&
      llm.detail === '402 no balance' &&
      llm.target === 'analytics',
  );

  const fallback = mapped(
    row({
      action: 'llm_fallback',
      actor: 'system',
      details: { from: 'openrouter', to: 'deepseek', reason: 'credits' },
    }),
  );
  check(
    'llm_fallback is an informational system event',
    fallback?.kind === 'system' &&
      fallback.severity === 'info' &&
      fallback.subject === 'deepseek' &&
      fallback.detail === 'credits',
  );

  const recovered = mapped(
    row({
      action: 'llm_provider_recovered',
      actor: 'system',
      details: { provider: 'deepseek' },
    }),
  );
  check(
    'llm_provider_recovered is a success event',
    recovered?.kind === 'system' &&
      recovered.severity === 'success' &&
      recovered.subject === 'deepseek',
  );

  const hitl = mapped(
    row({
      action: 'hitl_escalation',
      entityType: 'session',
      entityId: 's1',
      details: { client: 'Clinic A', reason: 'asks for a manager' },
    }),
  );
  check(
    'HITL escalation names the client and points at dialogs',
    hitl?.subject === 'Clinic A' && hitl.severity === 'warn' && hitl.target === 'dialogs',
  );

  for (const action of [
    'llm_request',
    'tool_call',
    'parser_scan',
    'demo.seed',
    'agent.feedback_positive',
  ]) {
    check(`${action} is not a notification`, notifications.toNotification(row({ action }), lookup) === null);
  }

  const greenWatchdog = mapped(row({ action: 'watchdog_alert', details: { status: 'ok' } }));
  const redWatchdog = mapped(row({ action: 'watchdog_alert', details: { status: 'red' } }));
  check('green watchdog heartbeat is filtered out', greenWatchdog === null);
  check(
    'red watchdog alert is an error pointing at the overview',
    redWatchdog?.severity === 'error' && redWatchdog.target === 'overview',
  );

  const quietDunning = mapped(row({ action: 'payments_dunning', details: { total: 0 } }));
  const loudDunning = mapped(row({ action: 'payments_dunning', details: { total: 2 } }));
  check('dunning with nothing at risk is a heartbeat', quietDunning === null);
  check('dunning with money at risk is a warning', loudDunning?.severity === 'warn');

  const unknown = mapped(row({ action: 'future.action' }));
  check(
    'unknown actions fall back to system/info instead of disappearing',
    unknown?.kind === 'system' && unknown.severity === 'info' && unknown.action === 'future.action',
  );

  /* ------------------------------ дедуп и сортировка ------------------------------ */

  const deduped = notifications.mergeNotifications({
    actions: [
      row({
        id: 'a2',
        action: 'agent.run',
        entityType: 'agent',
        entityId: 'agent-1',
        details: { runId: 'r1', valueGenerated: true },
        createdAt: '2026-11-01T11:00:00.000Z',
      }),
    ],
    runs: [
      {
        id: 'r1',
        agentId: 'agent-1',
        status: 'success',
        valueGenerated: true,
        error: null,
        createdAt: '2026-11-01T11:00:00.000Z',
      },
    ],
    lookup,
    limit: 50,
  });
  check(
    'a run logged in both sources appears once',
    deduped.length === 1 && deduped[0].id === 'admin_actions:a2',
  );

  const orchestratorRun: RunHeader = {
    id: 'r2',
    agentId: 'agent-1',
    status: 'success',
    valueGenerated: true,
    error: null,
    createdAt: '2026-11-01T12:00:00.000Z',
  };
  const orchestratorFeed = notifications.mergeNotifications({
    actions: [],
    runs: [orchestratorRun],
    lookup,
    limit: 50,
  });
  check(
    'a report created by the orchestrator is still in the feed',
    orchestratorFeed.length === 1 &&
      orchestratorFeed[0].id === 'agent_runs:r2' &&
      orchestratorFeed[0].action === 'agent.run' &&
      orchestratorFeed[0].agentName === 'Hunter' &&
      orchestratorFeed[0].target === 'agents',
  );

  const failedRunFeed = notifications.mergeNotifications({
    actions: [],
    runs: [{ ...orchestratorRun, id: 'r3', status: 'failed', valueGenerated: false, error: 'boom' }],
    lookup,
    limit: 50,
  });
  check(
    'a failed orchestrated run carries the error text',
    failedRunFeed[0]?.action === 'agent.run_failed' &&
      failedRunFeed[0].severity === 'error' &&
      failedRunFeed[0].detail === 'boom',
  );

  const limited = notifications.mergeNotifications({
    actions: [
      row({ id: 'old', action: 'task.run', entityType: 'task', entityId: 'task-1' }),
      row({
        id: 'new',
        action: 'task.run',
        entityType: 'task',
        entityId: 'task-1',
        createdAt: '2026-11-01T12:30:00.000Z',
      }),
    ],
    runs: [],
    lookup,
    limit: 1,
  });
  check(
    'newest first and the limit is respected',
    limited.length === 1 && limited[0].id === 'admin_actions:new',
  );

  check(
    'the feed exposes its own kind and severity vocabularies',
    notifications.NOTIFICATION_KINDS.length === 8 &&
      notifications.NOTIFICATION_SEVERITIES.length === 4,
  );

  /* ------------------------------ словари ------------------------------ */

  const ru = adminMessages('ru');
  const en = adminMessages('en');

  check('RU tab label', ru.shell.tabs.notifications.label === 'Уведомления');
  check('EN tab label', en.shell.tabs.notifications.label === 'Notifications');
  check(
    'tab copy is complete in both languages',
    Boolean(ru.shell.tabs.notifications.description && en.shell.tabs.notifications.description),
  );

  const twoWords = (label: string) => label.trim().split(/\s+/).length <= 2;
  const buttonsRu = [
    ru.notifications.refresh,
    ru.notifications.open,
    ru.notifications.retry,
    ru.notifications.openFeed,
  ];
  const buttonsEn = [
    en.notifications.refresh,
    en.notifications.open,
    en.notifications.retry,
    en.notifications.openFeed,
  ];
  check(
    'RU button labels stay within two words',
    buttonsRu.every(twoWords),
    buttonsRu.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'EN button labels stay within two words',
    buttonsEn.every(twoWords),
    buttonsEn.filter((label) => !twoWords(label)).join(', '),
  );
  check(
    'the unread badge copy takes the count',
    ru.notifications.unread(3).includes('3') && en.notifications.unread(3).includes('3'),
  );
  check(
    'unknown actions keep their raw name in both languages',
    ru.notifications.titles.unknown('x.y').includes('x.y') &&
      en.notifications.titles.unknown('x.y').includes('x.y'),
  );
  check(
    'titles are localized differently in RU and EN',
    ru.notifications.titles.agentReport('Hunter') !== en.notifications.titles.agentReport('Hunter'),
  );

  const tabKeys = new Set(Object.keys(ru.shell.tabs));
  check(
    'every notification target is a real admin tab',
    notifications.NOTIFICATION_TABS.every((tab) => tabKeys.has(tab)),
  );

  /* ------------------------------ гейт ------------------------------ */

  const dashboard = read('components/admin/admin-dashboard.tsx');
  const panel = read('components/admin/notifications-panel.tsx');
  const route = read('app/api/admin/notifications/route.ts');
  const client = read('lib/admin/client.ts');
  const croBanner = read('components/admin/cro-banner.tsx');

  check(
    'the tab is wired into TABS next to overview',
    dashboard.includes("id: 'notifications'") && dashboard.includes('Bell'),
  );
  check(
    'the panel is mounted as a tabpanel',
    dashboard.includes('admin-panel-notifications') &&
      dashboard.includes('<NotificationsPanel'),
  );
  check(
    'the notifications tab surfaces watchdog and CRO state',
    panel.includes('Watchdog · ') && panel.includes('CRO · '),
  );
  check(
    'the overview no longer mounts the banners',
    !read('components/admin/overview-panel.tsx').includes('CroBanner') &&
      !read('components/admin/overview-panel.tsx').includes('WatchdogBanner'),
  );
  check(
    'the sidebar badge is fed by the unread hook',
    dashboard.includes('useNotificationSeen') &&
      dashboard.includes('unreadCount={unreadCount}'),
  );
  check('the read state is a localStorage watermark', read('components/admin/use-notification-seen.ts').includes('mono.admin.notifications.seenAt'));
  check('the route is guarded by the admin cookie', route.includes('isAdminRequest'));
  check(
    'the CRO banner links to the feed',
    croBanner.includes('onOpenNotifications'),
  );
  check(
    'the notifications tab renders provider health',
    panel.includes('providersTitle') && panel.includes('providerStates'),
  );
  check(
    'the client exposes the fetch helper',
    client.includes('export async function fetchAdminNotifications'),
  );
  check(
    'the panel is a client component',
    panel.startsWith("'use client';") && dashboard.includes('notifications-panel'),
  );

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
  check(
    'the notifications test is part of npm test',
    (pkg.scripts?.test ?? '').includes('tests/notifications.test.mts'),
  );
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
