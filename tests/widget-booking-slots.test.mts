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
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { upcomingSlots } from '../lib/booking.ts';

const CHAT_DIR = join(process.cwd(), `tmp-chat-slots-${process.pid}`);
process.env.MONO_CHAT_DIR = CHAT_DIR;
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

const callsTo = (fragment: string): Call[] => calls.filter((call) => call.url.includes(fragment));

try {
  const [day] = upcomingSlots({ count: 10 });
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

  // ── 2. Клиент выбрал время — запись с точным временем ─────────────────────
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
    Boolean(retryCall?.body.includes('занято или вне рабочих часов') && retryCall?.body.includes('10:00')),
  );
} finally {
  globalThis.fetch = realFetch;
  rmSync(CHAT_DIR, { recursive: true, force: true });
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
