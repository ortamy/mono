// Сквозная проверка Уровня 1: «хочу записаться» → слоты → запись со временем.
//
// Тест поднимает настоящий POST-хендлер демо-клиники Dental House и подменяет
// только сеть: OpenRouter (ответ модели) и Telegram (уведомление). Так видно,
// что происходит на самом деле:
//   1. намерение записаться без времени не доходит до модели — сервер отдаёт
//      свободные окна сам (ответ дешёвый и не зависит от провайдера);
//   2. когда клиент назвал время, модель получает ту же сетку в промпте и
//      вызывает инструмент, а сервер проверяет слот;
//   3. заявка уходит в Telegram с точным временем;
//   4. выдуманное время сервер отвергает и возвращает модели список свободного,
//      а не создаёт запись «на 03:00».
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { upcomingSlots } from '../lib/booking.ts';
import { getPilotClient } from '../lib/pilot-clients.ts';

const CHAT_DIR = join(process.cwd(), `tmp-chat-slots-${process.pid}`);
const LEADS_STORE = join(process.cwd(), `tmp-leads-slots-${process.pid}.json`);
const BOOKINGS_STORE = join(process.cwd(), `tmp-bookings-slots-${process.pid}.json`);
const BOOKINGS_ICS_DIR = join(process.cwd(), `tmp-bookings-ics-${process.pid}`);
process.env.MONO_CHAT_DIR = CHAT_DIR;
process.env.MONO_LEADS_STORE = LEADS_STORE;
process.env.MONO_BOOKINGS_STORE = BOOKINGS_STORE;
process.env.MONO_BOOKINGS_ICS_DIR = BOOKINGS_ICS_DIR;
process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
process.env.TELEGRAM_BOT_TOKEN = 'test-telegram-token';
process.env.TELEGRAM_CHAT_ID = '12345';
delete process.env.TYPESAFE_API_KEY; // Jev выключен → fail-open, лишних вызовов нет
delete process.env.DEEPSEEK_API_KEY;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const { POST } = await import('../app/api/widget/chat/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

type Call = { url: string; body: string };
type Step = { tool?: { name: string; args: Record<string, unknown> }; text?: string };

let calls: Call[] = [];
let script: Step[] = [];
let step = 0;

const realFetch = globalThis.fetch;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const body = typeof init?.body === 'string' ? init.body : '';
  calls.push({ url, body });

  if (url.includes('openrouter.ai')) {
    const current = script[Math.min(step, script.length - 1)] ?? { text: 'Хорошо.' };
    step += 1;

    const message = current.tool
      ? {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: `call_${step}`,
              type: 'function',
              function: { name: current.tool.name, arguments: JSON.stringify(current.tool.args) },
            },
          ],
        }
      : { role: 'assistant', content: current.text ?? '' };

    return json({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 1,
      model: 'test-model',
      choices: [
        {
          index: 0,
          message,
          finish_reason: current.tool ? 'tool_calls' : 'stop',
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    });
  }

  if (url.includes('api.telegram.org')) {
    return json({ ok: true, result: { message_id: 42, chat: { id: 12345 } } });
  }

  throw new Error(`unexpected fetch: ${url}`);
}) as typeof fetch;

async function chat(message: string, dialogId: string): Promise<{ status: number; body: any }> {
  const request = new Request('http://localhost:3000/api/widget/chat/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-forwarded-for': '203.0.113.91',
    },
    body: JSON.stringify({
      api_key: 'sk_demo_dental',
      message,
      dialog_id: dialogId,
      history: [],
    }),
  });

  const response = await POST(request);
  return { status: response.status, body: await response.json() };
}

async function chatAction(action: Record<string, unknown>, dialogId: string): Promise<{ status: number; body: any }> {
  const request = new Request('http://localhost:3000/api/widget/chat/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-forwarded-for': '203.0.113.91',
    },
    body: JSON.stringify({
      api_key: 'sk_demo_dental',
      action,
      dialog_id: dialogId,
    }),
  });

  const response = await POST(request);
  return { status: response.status, body: await response.json() };
}

const callsTo = (fragment: string): Call[] => calls.filter((call) => call.url.includes(fragment));

try {
  const days = upcomingSlots({ count: 10 });
const day = days.find((candidate) => candidate.slots.length > 0) ?? days[0];
  const time = day.slots[1] ?? day.slots[0];

  check('сетка на ближайший день не пуста', Boolean(day?.date && time), `${day?.date} ${time}`);

  // ── 1. «Хочу записаться» — слоты без модели ───────────────────────────────
  calls = [];
  script = [{ text: 'не должно использоваться' }];
  step = 0;

  const intent = await chat('Хочу записаться на чистку', 'slots-1');

  check('слоты: 200', intent.status === 200);
  check('слоты: это обычный текст', intent.body?.type === undefined || intent.body?.type === 'reply', String(intent.body?.type));
  check('слоты: спрашивает время', /На какое время/.test(String(intent.body?.reply)), String(intent.body?.reply));
  check('слоты: называет окно', String(intent.body?.reply).includes(day.slots[0]), String(intent.body?.reply));
  check('слоты: модель не вызывалась', callsTo('openrouter.ai').length === 0);
  check('слоты: заявка не ушла', callsTo('api.telegram.org').length === 0);
  check('слоты: ui_version', intent.body?.ui_version === 1);
  const canvas = intent.body?.ui?.[0];
  check('слоты: canvas block', canvas?.type === 'booking_canvas', String(canvas?.type));
  check('слоты: canvas days', Array.isArray(canvas?.props?.days) && canvas.props.days.length > 0);
  check('слоты: canvas policy', canvas?.props?.policy === 'confirmed', String(canvas?.props?.policy));

  // ── 2. Canvas confirm: без LLM, с idempotency и pass ──────────────────────
  calls = [];
  const action = {
    type: 'booking_confirm',
    service: 'профессиональная чистка',
    date: day.date,
    time,
    name: 'Анна',
    phone: '+995 555 44 55 66',
    idempotency_key: 'idem-canvas-12345678',
    lang: 'ru',
  };

  const confirmed = await chatAction(action, 'slots-canvas-1');
  check('canvas confirm: 200', confirmed.status === 200, String(confirmed.status));
  check('canvas confirm: booking_card', confirmed.body?.type === 'booking_card', String(confirmed.body?.type));
  check('canvas confirm: reference', /^[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}$/.test(String(confirmed.body?.reference)));
  check('canvas confirm: pass block', confirmed.body?.ui?.[0]?.type === 'appointment_pass', String(confirmed.body?.ui?.[0]?.type));
  check('canvas confirm: pass confirmed', confirmed.body?.ui?.[0]?.props?.status === 'confirmed');
  check('canvas confirm: no LLM', callsTo('openrouter.ai').length === 0);
  check('canvas confirm: telegram sent', callsTo('api.telegram.org').length === 1, String(callsTo('api.telegram.org').length));

  // Демо-заявка уходит в личный чат основателя (см. lib/pilot-clients.ts):
  // администратора у демо нет, а на живом показе по заявке перезванивает он.
  const demoTelegram = JSON.parse(callsTo('api.telegram.org')[0]?.body ?? '{}') as {
    chat_id?: string;
    text?: string;
  };
  check(
    'canvas confirm: demo lead goes to founder chat',
    demoTelegram.chat_id === getPilotClient('sk_demo_dental')?.telegram_chat_id,
    String(demoTelegram.chat_id),
  );
  check(
    'canvas confirm: telegram is marked demo',
    /\(демо\)/.test(demoTelegram.text ?? ''),
    String(demoTelegram.text),
  );
  check(
    'canvas confirm: telegram keeps name, phone and time',
    (demoTelegram.text ?? '').includes('Анна') &&
      (demoTelegram.text ?? '').includes('+995 555 44 55 66') &&
      (demoTelegram.text ?? '').includes(time),
    String(demoTelegram.text),
  );

  const duplicate = await chatAction(action, 'slots-canvas-1');
  check('canvas duplicate: 200', duplicate.status === 200, String(duplicate.status));
  check('canvas duplicate: same reference', duplicate.body?.reference === confirmed.body?.reference);
  const stored = JSON.parse(readFileSync(LEADS_STORE, 'utf8')) as unknown[];
  check('canvas duplicate: one lead', stored.length === 1, String(stored.length));

  const conflict = await chatAction(
    { ...action, time: '03:00', idempotency_key: 'idem-canvas-conflict' },
    'slots-canvas-2',
  );
  check('canvas conflict: 409', conflict.status === 409, String(conflict.status));
  check('canvas conflict: refreshed canvas', conflict.body?.ui?.[0]?.type === 'booking_canvas', String(conflict.body?.ui?.[0]?.type));
  check(
    'canvas conflict: error message',
    /занято|вне рабочих|недоступ|свободного времени нет/i.test(String(conflict.body?.reply)),
    String(conflict.body?.reply),
  );
  const afterConflict = JSON.parse(readFileSync(LEADS_STORE, 'utf8')) as unknown[];
  check('canvas conflict: no extra lead', afterConflict.length === 1, String(afterConflict.length));

  // Аварийный выключатель: uiV2=false оставляет текстовый fallback без canvas.
  const dental = getPilotClient('sk_demo_dental');
  if (dental) dental.uiV2 = false;
  const noUi = await chat('Хочу записаться на чистку', 'slots-noui');
  check('uiV2 false: no ui', noUi.body?.ui === undefined, JSON.stringify(noUi.body?.ui));
  check('uiV2 false: text fallback', /На какое время/.test(String(noUi.body?.reply)));
  if (dental) delete dental.uiV2;

  // ── 3. Клиент выбрал время — запись с точным временем ─────────────────────
  // Слот уже занят canvas-записью выше; для tool-сценария начинаем новый
  // календарный день (файловая бронь), иначе сервер честно вернёт slot_taken.
  rmSync(BOOKINGS_STORE, { force: true });
  calls = [];
  script = [
    {
      tool: {
        name: 'book_appointment',
        args: {
          name: 'Нино',
          phone: '+995 555 11 22 33',
          date: day.date,
          time,
          service: 'профессиональная чистка',
        },
      },
    },
    { text: 'Готово.' },
  ];
  step = 0;

  const booked = await chat(`давайте в ${time}, меня зовут Нино, телефон +995 555 11 22 33`, 'slots-2');

  check('запись: 200', booked.status === 200);
  check('запись: карточка', booked.body?.type === 'booking_card', String(booked.body?.type));
  check('запись: время в карточке', booked.body?.appointment?.time === time, String(booked.body?.appointment?.time));
  check(
    'запись: reference',
    /^[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}$/.test(String(booked.body?.reference)),
    String(booked.body?.reference),
  );
  const passBlock = booked.body?.ui?.[0];
  check('запись: ui_version', booked.body?.ui_version === 1);
  check('запись: pass block', passBlock?.type === 'appointment_pass', String(passBlock?.type));
  check('запись: pass status', passBlock?.props?.status === 'confirmed', String(passBlock?.props?.status));
  check('запись: pass reference', passBlock?.props?.reference === booked.body?.reference);
  check(
    'запись: pass qr png',
    /^data:image\/png;base64,/.test(String(passBlock?.props?.qr?.dataUrl)),
  );
  check(
    'запись: pass actions',
    Array.isArray(passBlock?.props?.actions) &&
      passBlock.props.actions.some((action: { id?: string }) => action.id === 'ics'),
  );
  check(
    'запись: дата и время одной строкой',
    booked.body?.appointment?.date === `${day.date}, ${time}`,
    String(booked.body?.appointment?.date),
  );

  const promptCall = callsTo('openrouter.ai')[0];
  check('промпт: блок доступности передан модели', Boolean(promptCall?.body.includes('AVAILABILITY_START')));
  check('промпт: в блоке есть дата', Boolean(promptCall?.body.includes(day.date)));

  const bookingMessage = callsTo('api.telegram.org')[0];
  check('telegram: уведомление отправлено', Boolean(bookingMessage));
  check('telegram: есть точное время', Boolean(bookingMessage?.body.includes(time)), time);
  check('telegram: есть имя пациента', Boolean(bookingMessage?.body.includes('Нино')));
  check('telegram: подпись «Дата и время»', Boolean(bookingMessage?.body.includes('Дата и время')));
  check('telegram: reference напечатан', Boolean(bookingMessage?.body.includes('Заявка: ')));

  // ── 3. Выдуманное время не создаёт запись ─────────────────────────────────
  calls = [];
  script = [
    {
      tool: {
        name: 'book_appointment',
        args: {
          name: 'Нино',
          phone: '+995 555 11 22 33',
          date: day.date,
          time: '03:00',
          service: 'чистка',
        },
      },
    },
    { text: 'В 03:00 мы закрыты. Свободно в 10:00 — подойдёт?' },
  ];
  step = 0;

  const rejected = await chat('запишите меня на 03:00', 'slots-3');

  check('чужое время: 200', rejected.status === 200);
  check('чужое время: без карточки', rejected.body?.type !== 'booking_card', String(rejected.body?.type));
  check('чужое время: ответ модели доставлен', /Свободно в 10:00/.test(String(rejected.body?.reply)), String(rejected.body?.reply));
  check('чужое время: модель вызвана дважды', callsTo('openrouter.ai').length === 2, String(callsTo('openrouter.ai').length));
  check('чужое время: заявка не ушла', callsTo('api.telegram.org').length === 0);

  const retryCall = callsTo('openrouter.ai')[1];
  check(
    'чужое время: модель получила список свободного',
    Boolean(
      retryCall?.body.includes('занято или вне рабочих часов') ||
        retryCall?.body.includes('свободного времени нет'),
    ),
    String(retryCall?.body.slice(0, 200)),
  );
} finally {
  globalThis.fetch = realFetch;
  rmSync(CHAT_DIR, { recursive: true, force: true });
  rmSync(LEADS_STORE, { force: true });
  rmSync(BOOKINGS_STORE, { force: true });
  rmSync(BOOKINGS_ICS_DIR, { recursive: true, force: true });
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
