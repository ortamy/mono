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
} catch (error) {
  fail += 1;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
