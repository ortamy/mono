// M-8: ответ менеджера должен попадать в ту сессию, на уведомление которой он
// ответил, а не в «последнюю ждущую». Проверяем привязку по message_id и коду,
// а также отказ при неоднозначности.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-sessions-'));
process.env.MONO_CHAT_DIR = dir;

const {
  appendManagerMessage,
  attachTelegramMessage,
  getSession,
  markWaitingForManager,
  sessionByCode,
  sessionByTelegramMessage,
  sessionCode,
  singleWaitingSession,
} = await import('../lib/widget-sessions.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const wait = (sessionId: string, clientName: string) =>
  markWaitingForManager({
    sessionId,
    apiKey: `key-${sessionId}`,
    clientName,
    reason: 'нужен человек',
    lastUserMessage: 'Здравствуйте',
  });

// 1. Одна ждущая сессия: старый путь без привязки ещё безопасен.
wait('s-a', 'Клиника А');
const single = appendManagerMessage('Первый ответ', {});
check('single waiting session accepts reply', single?.session.sessionId === 's-a');
check('message stored', getSession('s-a')?.messages.at(-1)?.text === 'Первый ответ');

// 2. Две ждущие: без привязки доставлять нельзя.
wait('s-b', 'Клиника Б');
check('two waiting sessions reject unbound reply', appendManagerMessage('Кому?') === null);
check('singleWaitingSession is null when ambiguous', singleWaitingSession() === null);

// 3. Реплай на уведомление привязывает к конкретной сессии.
attachTelegramMessage('s-a', 101, 'chat-1');
attachTelegramMessage('s-b', 202, 'chat-2');
check('reply id maps to A', sessionByTelegramMessage(101, 'chat-1')?.sessionId === 's-a');
check('reply id maps to B', sessionByTelegramMessage(202, 'chat-2')?.sessionId === 's-b');
check('foreign chat is rejected', sessionByTelegramMessage(101, 'chat-2') === null);
check('unknown reply id is rejected', sessionByTelegramMessage(999, 'chat-1') === null);

const toB = appendManagerMessage('Ответ клинике Б', { sessionId: 's-b', from: 'Менеджер' });
check('targeted reply goes to B', toB?.session.sessionId === 's-b');
check('A did not receive B reply', getSession('s-a')?.messages.some((m) => m.text === 'Ответ клинике Б') === false);

// 4. Код сессии — резервный путь, если реплай недоступен.
const code = sessionCode('s-a');
check('code is 6 hex chars', /^[a-f0-9]{6}$/.test(code), code);
check('code maps back to A', sessionByCode(`#${code.toUpperCase()}`)?.sessionId === 's-a');
check('garbage code is rejected', sessionByCode('#zzzzzz') === null);

// 5. Старые ID не теряются: ответ на первое уведомление всё ещё находит сессию.
attachTelegramMessage('s-a', 102, 'chat-1');
check('first anchor still works', sessionByTelegramMessage(101, 'chat-1')?.sessionId === 's-a');
check('second anchor works', sessionByTelegramMessage(102, 'chat-1')?.sessionId === 's-a');

rmSync(dir, { recursive: true, force: true });

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
