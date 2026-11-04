// Заявки из виджета: сценарий «оставить заявку» на главной mono.
//
// Проверяем настоящий app/api/widget/lead/route.ts и подменяем глобальный fetch,
// поэтому Telegram не трогается: важно, что заявка с целью уходит тем же каналом,
// что и запись на приём, и что формат уведомления не разъехался.
process.env.TELEGRAM_BOT_TOKEN = 'test123:FAKE';
process.env.TELEGRAM_CHAT_ID = '8490795583';
// Личный чат основателя для демо-заявок. Подменяем, чтобы тест проверял
// маршрутизацию, а не литерал из lib/pilot-clients.ts.
process.env.TELEGRAM_FOUNDER_CHAT_ID = '8490000000';

type TelegramBody = { chat_id: string; text: string; parse_mode: string };
const captured: TelegramBody[] = [];

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.includes('api.telegram.org')) {
    captured.push(JSON.parse(init?.body as string));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  }
  return realFetch(input, init);
};

const { POST } = await import('../app/api/widget/lead/route.ts');

const KEY = 'sk_live_mono_main';
const ORIGIN = 'http://localhost:3000';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function req(body: unknown, headers: Record<string, string> = {}, ip = '10.10.0.1') {
  return new Request('http://localhost/api/widget/lead/', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      'x-forwarded-for': ip,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

// 1. Заявка с целью: имя, телефон и цель — ровно то, что просит форма на главной.
let res = await POST(
  req({ api_key: KEY, name: 'Иван', phone: '+995 555 12 34 56', goal: 'Хочу заказать сайт' }),
);
let json = await res.json();
check('lead with goal -> 200 ok', res.status === 200 && json.ok === true, `status=${res.status}`);
check('lead with goal -> delivered to telegram', json.delivered === 'telegram', String(json.delivered));

const goalMessage = captured[captured.length - 1];
check('telegram chat is TELEGRAM_CHAT_ID', goalMessage.chat_id === '8490795583', goalMessage.chat_id);
check('telegram message is a request', goalMessage.text.includes('Новая заявка'), goalMessage.text);
check('telegram message keeps client', goalMessage.text.includes('Клиент: mono.'), goalMessage.text);
check(
  'telegram message keeps name and phone',
  goalMessage.text.includes('Иван') && goalMessage.text.includes('+995 555 12 34 56'),
);
check('telegram message keeps goal', goalMessage.text.includes('Цель: Хочу заказать сайт'), goalMessage.text);
check('lead with goal has no empty date line', !goalMessage.text.includes('Дата:'), goalMessage.text);

// 2. Прежний формат для клиник: услуга и дата, без строки «Цель» — демо не сломали.
await POST(
  req(
    { api_key: KEY, name: 'Анна', phone: '+995 555 00 11 22', service: 'чистка зубов', date: '2026-10-25' },
    {},
    '10.10.0.2',
  ),
);
const bookingMessage = captured[captured.length - 1];
check('legacy lead keeps service', bookingMessage.text.includes('Услуга: чистка зубов'), bookingMessage.text);
check('legacy lead keeps date', bookingMessage.text.includes('Дата: 2026-10-25'), bookingMessage.text);
check('legacy lead has no goal line', !bookingMessage.text.includes('Цель:'), bookingMessage.text);

// 3. HTML экранируется: имя и цель — данные пользователя, parse_mode = HTML.
await POST(
  req(
    { api_key: KEY, name: '<b>Иван</b>', phone: '+995 555 33 44 55', goal: '<i>сайт</i>' },
    {},
    '10.10.0.3',
  ),
);
const escaped = captured[captured.length - 1].text;
check(
  'html escaped in telegram',
  escaped.includes('&lt;b&gt;Иван&lt;/b&gt;') && escaped.includes('&lt;i&gt;сайт&lt;/i&gt;'),
  escaped,
);

// 4. Домен: чужой сайт с нашим ключом заявку не отправит.
res = await POST(
  req(
    { api_key: KEY, name: 'Злой', phone: '+995 555 66 77 88', goal: 'сайт' },
    { origin: 'https://evil.com' },
    '10.10.0.4',
  ),
);
check('foreign origin -> 403', res.status === 403, `status=${res.status}`);

// 5. Валидация не ослабла.
res = await POST(req({ api_key: KEY, name: 'A', phone: '+995 555 66 77 88', goal: 'сайт' }, {}, '10.10.0.5'));
check('short name -> 400', res.status === 400, `status=${res.status}`);

// 6. Демо-ключ Dental House: заявка уходит в личный чат основателя, а не в
//    общий TELEGRAM_CHAT_ID. Иначе на Render она могла бы попасть в групповой
//    чат студии, где на живой показ никто не отреагирует.
res = await POST(
  req(
    { api_key: 'sk_demo_dental', name: 'Гиорги', phone: '+995 555 99 88 77', service: 'чистка', date: '2026-11-05' },
    {},
    '10.10.0.6',
  ),
);
json = await res.json();
check('demo lead -> 200 ok', res.status === 200 && json.ok === true, `status=${res.status}`);
check('demo lead is flagged demo', json.demo === true, String(json.demo));

const demoMessage = captured[captured.length - 1];
check('demo lead goes to founder chat', demoMessage.chat_id === '8490000000', demoMessage.chat_id);
check('demo lead is marked demo', demoMessage.text.includes('(демо)'), demoMessage.text);
check(
  'demo lead keeps name, phone and booking date',
  demoMessage.text.includes('Гиорги') &&
    demoMessage.text.includes('+995 555 99 88 77') &&
    demoMessage.text.includes('Дата: 2026-11-05'),
  demoMessage.text,
);

console.log(`\npass=${pass} fail=${fail}`);
if (fail > 0) process.exitCode = 1;
