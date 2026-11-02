// Одобрение демо-черновиков: статус меняется, побочных эффектов нет.
//
// Проверяем поведением, а не только строками: `executeAction` — единственная
// точка, где живут побочные эффекты (Telegram, почта, база знаний), поэтому
// тест создаёт черновики с `seed: 'demo'` в файловом сторе и убеждается, что
// статус стал `approved`, канал — `demo`, а без метки исполнение по-прежнему
// пытается отправить сообщение и падает без настроенного Telegram.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-demo-approval-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_ADMIN_ACTIONS_STORE = join(dir, 'admin-actions.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
// Исполнение «как в проде без Telegram»: недемо-ветка обязана упасть, а не
// отправить что-то в чужой чат из тестов.
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;

const store = await import('../lib/agents/store.ts');
const { executeAction } = await import('../lib/agents/tools/action-tools.ts');
const { parseActionPayload } = await import('../lib/agents/action-types.ts');
// Тайминги очереди — чистый модуль: часы приходят параметром, поэтому тест
// проверяет границы 24/36 ч и окно отправки без зависимости от дня запуска.
const timing = await import('../lib/draft-timing.ts');
const { dashboardMessages } = await import('../lib/dashboard-i18n.ts');

const AGENT_ID = '11111111-1111-4111-8111-111111111111';
const read = (file: string): string => readFileSync(join(process.cwd(), file), 'utf8');

function payloadOf(
  actionType: 'send_telegram' | 'send_email' | 'save_knowledge',
  payload: Record<string, unknown>,
) {
  const parsed = parseActionPayload(actionType, payload);
  if (!parsed.ok) throw new Error(`${actionType}: ${parsed.error}`);
  return parsed.payload;
}

try {
  /* ------------------------- схема сохраняет метку ----------------------- */

  const demoTelegram = payloadOf('send_telegram', {
    kind: 'send_telegram',
    text: 'Здравствуйте! Демо-сообщение для витрины.',
    seed: 'demo',
  });
  check('schema keeps the demo marker', demoTelegram.seed === 'demo');

  const unknownSeed = parseActionPayload('send_telegram', {
    kind: 'send_telegram',
    text: 'Текст',
    seed: 'live',
  });
  check('schema rejects an unknown demo marker', !unknownSeed.ok);

  const plainTelegram = payloadOf('send_telegram', {
    kind: 'send_telegram',
    text: 'Обычный черновик без метки.',
  });
  check('marker stays optional', plainTelegram.seed === undefined);

  /* ---------------------- Telegram: демо не отправляет ------------------ */

  const demoDraft = await store.createActionDraft({
    agentId: AGENT_ID,
    accountId: null,
    actionType: 'send_telegram',
    payload: demoTelegram,
    dedupeKey: 'demo-approval:telegram',
  });

  const demoResult = await executeAction(demoDraft.id, 'test:demo');
  check('demo telegram draft approves', demoResult.ok, demoResult.ok ? '' : demoResult.error);
  check(
    'demo telegram reports channel demo',
    demoResult.ok && demoResult.channel === 'demo',
    demoResult.ok ? String(demoResult.channel) : '',
  );
  check(
    'demo telegram draft becomes approved',
    demoResult.ok && demoResult.action.status === 'approved',
    demoResult.ok ? demoResult.action.status : '',
  );
  check(
    'demo approval records executedAt',
    demoResult.ok && typeof demoResult.action.executedAt === 'string',
  );
  check('demo approval leaves no error', demoResult.ok && !demoResult.action.error);

  /* ------------------------- Email: демо не пишет ------------------------ */

  const demoEmailDraft = await store.createActionDraft({
    agentId: AGENT_ID,
    accountId: null,
    actionType: 'send_email',
    payload: payloadOf('send_email', {
      kind: 'send_email',
      to: 'client@example.com',
      subject: 'Демо-письмо',
      text: 'Письмо для витрины: настоящему адресату не уходит.',
      seed: 'demo',
    }),
  });

  const demoEmailResult = await executeAction(demoEmailDraft.id, 'test:demo');
  check('demo email draft approves', demoEmailResult.ok, demoEmailResult.ok ? '' : demoEmailResult.error);
  check(
    'demo email reports channel demo',
    demoEmailResult.ok && demoEmailResult.channel === 'demo',
  );
  check(
    'demo email avoids CHANNEL_NOT_CONFIGURED',
    demoEmailResult.ok && demoEmailResult.action.status === 'approved',
  );

  /* --------------------- База знаний: демо не пишет --------------------- */

  const demoKnowledgeDraft = await store.createActionDraft({
    agentId: AGENT_ID,
    accountId: null,
    actionType: 'save_knowledge',
    payload: payloadOf('save_knowledge', {
      kind: 'save_knowledge',
      text: 'Демо-база знаний: не должна перезаписать настоящую.',
      seed: 'demo',
    }),
  });

  const demoKnowledgeResult = await executeAction(demoKnowledgeDraft.id, 'test:demo');
  check(
    'demo knowledge draft approves without writing',
    demoKnowledgeResult.ok &&
      demoKnowledgeResult.channel === 'demo' &&
      demoKnowledgeResult.action.status === 'approved',
  );

  /* ------------------- Контроль: без метки отправляет ------------------- */

  const plainDraft = await store.createActionDraft({
    agentId: AGENT_ID,
    accountId: null,
    actionType: 'send_telegram',
    payload: plainTelegram,
    dedupeKey: 'demo-approval:telegram-plain',
  });

  const plainResult = await executeAction(plainDraft.id, 'test:demo');
  check(
    'a draft without the marker still tries to send',
    !plainResult.ok && plainResult.code === 'EXECUTION_FAILED',
    plainResult.ok ? 'unexpected ok' : plainResult.code,
  );

  const plainAfter = await store.getActionDraft(plainDraft.id);
  check('failed send leaves the draft pending', plainAfter?.status === 'pending');
  check('failed send records the reason', Boolean(plainAfter?.error));

  /* ----------------------------- размещение ----------------------------- */

  const tools = read('lib/agents/tools/action-tools.ts');
  const guardAt = tools.indexOf("parsed.payload.seed === 'demo'");
  const telegramAt = tools.indexOf('await sendTelegram(');
  check(
    'the demo guard runs before any channel side effect',
    guardAt !== -1 && telegramAt !== -1 && guardAt < telegramAt,
  );
  check('the demo guard marks the execution channel', tools.includes("'demo'"));

  /* ------------------------------ UI-ответы ----------------------------- */

  check(
    'dashboard approvals show an approved label',
    read('components/dashboard/midmarket-approvals-panel.tsx').includes('copy.approved'),
  );
  check(
    'admin queue shows the approve success notice',
    read('components/admin/action-queue.tsx').includes('t.actionQueue.approveSuccess'),
  );
  const adminCopy = read('lib/admin-i18n.ts');
  check(
    'admin approve notice does not promise a delivery',
    !adminCopy.includes("'Одобрено и отправлено.'") &&
      !adminCopy.includes("'Approved and sent.'") &&
      adminCopy.includes("approveSuccess: 'Одобрено.'") &&
      adminCopy.includes("approveSuccess: 'Approved.'"),
  );

  /* ------------------- тайминги: свежесть и окно отправки ---------------- */

  // Тбилиси — UTC+4 круглый год, поэтому фиксированные моменты не зависят от
  // часов машины: 02.11.2026 — понедельник, 07.11 — суббота, 08.11 — воскресенье.
  const tbilisi = (day: number, hour: number, minute = 0): number =>
    Date.UTC(2026, 10, day, hour - 4, minute);

  const mondayMorning = timing.nextSendWindow(tbilisi(2, 8));
  check(
    'Monday 08:00 waits for the same day window',
    mondayMorning !== null &&
      mondayMorning.state === 'upcoming' &&
      mondayMorning.dayOffset === 0 &&
      mondayMorning.hour === 9 &&
      mondayMorning.minute === 0,
  );

  const mondayOpen = timing.nextSendWindow(tbilisi(2, 9, 30));
  check('Monday 09:30 is inside the window', mondayOpen !== null && mondayOpen.state === 'open');

  const mondayNoon = timing.nextSendWindow(tbilisi(2, 12));
  check(
    'Monday noon moves to Tuesday',
    mondayNoon !== null && mondayNoon.state === 'upcoming' && mondayNoon.dayOffset === 1,
  );

  const saturdayNoon = timing.nextSendWindow(tbilisi(7, 12));
  check(
    'Saturday noon skips Sunday',
    saturdayNoon !== null && saturdayNoon.state === 'upcoming' && saturdayNoon.dayOffset === 2,
  );

  const sunday = timing.nextSendWindow(tbilisi(8, 10));
  check(
    'Sunday moves to Monday',
    sunday !== null && sunday.state === 'upcoming' && sunday.dayOffset === 1,
  );

  const utcMorning = timing.nextSendWindow(Date.UTC(2026, 10, 2, 7, 30), 'UTC');
  const utcOpen = timing.nextSendWindow(Date.UTC(2026, 10, 2, 9, 30), 'UTC');
  check(
    'the window follows an explicit time zone',
    utcMorning !== null &&
      utcMorning.dayOffset === 0 &&
      utcOpen !== null &&
      utcOpen.state === 'open',
  );
  check('unparsable now has no window', timing.nextSendWindow(Number.NaN) === null);

  const nowMs = Date.parse('2026-11-02T12:00:00Z');
  const hoursAgo = (hours: number): string => new Date(nowMs - hours * 3_600_000).toISOString();

  const fresh = timing.draftFreshness(hoursAgo(2), nowMs);
  check(
    'a two-hour draft is fresh and keeps 34 hours',
    fresh !== null && fresh.state === 'fresh' && fresh.leftMs === 34 * 3_600_000,
  );

  const ending = timing.draftFreshness(hoursAgo(25), nowMs);
  check('a 25-hour draft is ending', ending !== null && ending.state === 'ending');

  const exactly = timing.draftFreshness(hoursAgo(36), nowMs);
  check(
    '36 hours is the expiry line',
    exactly !== null && exactly.state === 'expired' && exactly.leftMs === 0,
  );

  const stale = timing.draftFreshness(hoursAgo(40), nowMs);
  check(
    'a 40-hour draft is expired',
    stale !== null && stale.state === 'expired' && stale.leftMs < 0 && stale.ageMs === 40 * 3_600_000,
  );

  check('a broken timestamp hides the indicator', timing.draftFreshness('not-a-date', nowMs) === null);
  check(
    'clock skew is not a negative age',
    timing.draftFreshness(hoursAgo(-1), nowMs)?.ageMs === 0,
  );

  const longLeft = timing.durationParts(35 * 3_600_000 + 12 * 60_000);
  check('duration splits hours and minutes', longLeft.hours === 35 && longLeft.minutes === 12);
  const overdue = timing.durationParts(-(2 * 3_600_000 + 5 * 60_000));
  check('duration ignores the sign', overdue.hours === 2 && overdue.minutes === 5);
  check('clock label pads the hour', timing.clockLabel(9, 0) === '09:00');

  /* ---------------------- UI: индикаторы и их токены --------------------- */

  const panel = read('components/dashboard/midmarket-approvals-panel.tsx');
  check(
    'freshness uses the up token',
    panel.includes('bg-agentos-up') && panel.includes('text-agentos-upText'),
  );
  check(
    'expiry uses the down token',
    panel.includes('bg-agentos-down') && panel.includes('text-agentos-down'),
  );
  check('the panel renders the timing line', panel.includes('<DraftTiming'));
  check('the panel owns no timer of its own', !panel.includes('setInterval'));

  const clock = read('components/dashboard/minute-clock.ts');
  check(
    'one clock serves the whole cabinet',
    clock.includes('useSyncExternalStore') &&
      clock.includes('listeners.size === 1') &&
      clock.includes('clearInterval'),
  );
  check('the clock pauses in a hidden tab', clock.includes("visibilityState === 'hidden'"));

  for (const lang of ['ru', 'en'] as const) {
    const copy = dashboardMessages(lang).midmarket.approvals;
    check(
      `${lang} freshness copy exists`,
      typeof copy.freshness.left === 'function' && typeof copy.freshness.expired === 'function',
    );
    check(`${lang} freshness pads minutes`, copy.freshness.left(3, 5).includes('05'));
    check(
      `${lang} send-window copy exists`,
      typeof copy.sendWindow.at === 'function' &&
        copy.sendWindow.hint.includes('09:00') &&
        copy.sendWindow.tomorrow.length > 0,
    );
  }
} catch (error) {
  fail += 1;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
