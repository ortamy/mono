// Стейт-машина контроля Developer Mode: переходы, gate и «примирение».
//
// Тестируем настоящий модуль (не строки): он пишет JSON в отдельный temp-файл,
// поэтому репозиторий не трогается, а поведение паузы проверяется как есть —
// с реальным ожиданием промиса и остановкой.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.MONO_DEV_SESSION_STORE = join(tmpdir(), `mono-dev-session-${process.pid}.json`);

const {
  beginDevSession,
  devSessionGate,
  finishDevSession,
  getDevSessionControl,
  noteDevSessionProgress,
  reconcileDevSession,
  requestDevSessionPause,
  requestDevSessionResume,
  requestDevSessionStop,
  resetDevSessionControl,
} = await import('../lib/admin/dev-mode-session.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const never = Symbol('never');

async function raceGate(promise: Promise<'continue' | 'stop'>): Promise<'continue' | 'stop' | typeof never> {
  return Promise.race([promise, sleep(40).then(() => never)]);
}

resetDevSessionControl();
check('старт: IDLE без сессии', getDevSessionControl().state === 'IDLE' && getDevSessionControl().sessionId === null);

check('pause из IDLE отклоняется', requestDevSessionPause().ok === false);
check('resume из IDLE отклоняется', requestDevSessionResume().ok === false);
check('stop из IDLE отклоняется', requestDevSessionStop().ok === false);

beginDevSession('session-1', 8);
check('begin → RUNNING', getDevSessionControl().state === 'RUNNING' && getDevSessionControl().sessionId === 'session-1');
check('totalSteps обрезан до восьми', getDevSessionControl().totalSteps === 8);

const paused = requestDevSessionPause();
check('pause → PAUSING', paused.ok && paused.control.state === 'PAUSING');
check('повторный pause идемпотентен', requestDevSessionPause().ok && getDevSessionControl().state === 'PAUSING');

const gate = devSessionGate('session-1');
check('gate не бросает паузу сразу', (await raceGate(gate)) === never);
check('gate перевёл контроль в PAUSED', getDevSessionControl().state === 'PAUSED');

const resumed = requestDevSessionResume();
check('resume → RUNNING и будит gate', resumed.ok && resumed.control.state === 'RUNNING' && resumed.waiting === true);
check('gate после resume продолжает', (await raceGate(gate)) === 'continue');

noteDevSessionProgress('session-1', 3, 8);
check('прогресс обновляет счётчик', getDevSessionControl().currentStep === 3);
noteDevSessionProgress('other-session', 1, 8);
check('прогресс чужой сессии игнорируется', getDevSessionControl().currentStep === 3);

resetDevSessionControl();
beginDevSession('session-2', 8);
requestDevSessionPause();
const gate2 = devSessionGate('session-2');
await raceGate(gate2);
const stopped = requestDevSessionStop();
check('stop → STOPPED и будит gate', stopped.ok && stopped.control.state === 'STOPPED' && stopped.waiting === true);
check('gate после stop возвращает stop', (await raceGate(gate2)) === 'stop');
check('resume после STOPPED запрещён', requestDevSessionResume().ok === false);
check('повторный stop идемпотентен', requestDevSessionStop().ok && getDevSessionControl().state === 'STOPPED');

resetDevSessionControl();
beginDevSession('session-3', 8);
check('gate чужой сессии останавливает исполнение', (await devSessionGate('session-9')) === 'stop');

resetDevSessionControl();
check('пустой контроль: IDLE', getDevSessionControl().state === 'IDLE');
const reconciled = reconcileDevSession('session-4', 2, 8);
check('примирение: пусто + executing → RUNNING', reconciled.state === 'RUNNING' && reconciled.sessionId === 'session-4');
check('примирение не дублирует счётчик', reconciled.currentStep === 2 && reconciled.totalSteps === 8);

finishDevSession('IDLE');
check('finish → IDLE без сессии', getDevSessionControl().state === 'IDLE' && getDevSessionControl().sessionId === null);

beginDevSession('session-5', 8);
finishDevSession('ERROR');
check('finish → ERROR', getDevSessionControl().state === 'ERROR');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
