// Квалификация лида вместо отказа: поведение роута /api/widget/chat.
//
// Тест поднимает настоящий POST-хендлер пилотного клиента mono. и подменяет
// только сеть: OpenRouter (ответ модели), Jev (офтоп) и Telegram (уведомление
// менеджеру). Так проверяется именно наша логика — обход фильтра для делового
// намерения, замена ответа «не знаю» на HITL и отсутствие грубого отказа.
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const CHAT_DIR = join(process.cwd(), `tmp-chat-qual-${process.pid}`);
process.env.MONO_CHAT_DIR = CHAT_DIR;
process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
process.env.TYPESAFE_API_KEY = 'test-typesafe-key';
process.env.TYPESAFE_API_URL = 'https://jev.example.test/systemone';
process.env.TELEGRAM_BOT_TOKEN = 'test-telegram-token';
process.env.TELEGRAM_CHAT_ID = '12345';
delete process.env.DEEPSEEK_API_KEY;

const { POST } = await import('../app/api/widget/chat/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

type Call = { url: string; body: string };
let calls: Call[] = [];
let modelReply = '';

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

  // Jev: почти наверняка офтоп. Вызов фиксируем, чтобы доказать обход фильтра.
  if (url.includes('jev.example.test')) {
    return json({ answers: { is_relevant: { type: 'noul', noul: 0.02 } }, model: 'jev-test' });
  }

  // OpenRouter: ровно тот ответ, который в этом сценарии вернула бы модель.
  if (url.includes('openrouter.ai')) {
    return json({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 1,
      model: 'test-model',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: modelReply },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    });
  }

  // Telegram: менеджер «получил» уведомление.
  if (url.includes('api.telegram.org')) {
    return json({ ok: true, result: { message_id: 42, chat: { id: 12345 } } });
  }

  throw new Error(`unexpected fetch: ${url}`);
}) as typeof fetch;

async function chat(
  message: string,
  dialogId: string,
  apiKey = 'sk_live_mono_main',
): Promise<{ status: number; body: any }> {
  const request = new Request('http://localhost:3000/api/widget/chat/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-forwarded-for': '203.0.113.77',
    },
    body: JSON.stringify({
      api_key: apiKey,
      message,
      dialog_id: dialogId,
      history: [],
    }),
  });

  const response = await POST(request);
  return { status: response.status, body: await response.json() };
}

function callsTo(fragment: string): Call[] {
  return calls.filter((call) => call.url.includes(fragment));
}

try {
  // 1. Деловая задача вне базы знаний: Jev не вызывается, модель отвечает
  //    «не знаю» — сервер обязан превратить это в передачу менеджеру с просьбой
  //    оставить телефон/Telegram, а не показать отказ.
  calls = [];
  modelReply = 'Извините, я не могу ответить на этот вопрос: такой услуги нет в базе знаний.';
  const gap = await chat('У меня есть другая задача', 'qual-gap-1');

  check('gap: 200', gap.status === 200);
  check('gap: human_escalation', gap.body?.type === 'human_escalation');
  check('gap: waiting_manager', gap.body?.status === 'waiting_manager');
  check('gap: asks for contact', /телефон|telegram/i.test(String(gap.body?.reply)));
  check('gap: no hard refusal', !/только по нашим услугам|извините, я не могу ответить/i.test(String(gap.body?.reply)));
  check('gap: ui version', gap.body?.ui_version === 1);
  check('gap: handoff block', gap.body?.ui?.[0]?.type === 'handoff');
  check('gap: handoff category', gap.body?.ui?.[0]?.props?.reasonCategory === 'knowledge_gap');
  check('gap: handoff typing false', gap.body?.ui?.[0]?.props?.typing === false);
  check('gap: Jev bypassed for lead intent', callsTo('jev.example.test').length === 0);
  check('gap: model called', callsTo('openrouter.ai').length === 1);
  check(
    'gap: manager notification has reason and question',
    callsTo('api.telegram.org').some(
      (call) => call.body.includes('Бот не нашёл') && call.body.includes('У меня есть другая задача'),
    ),
  );

  // 2. Контакт уже назван: он обязан попасть в уведомление менеджеру, а ответ
  //    не должен снова просить телефон «с нуля».
  calls = [];
  modelReply = 'К сожалению, у меня нет такой информации.';
  const contactGap = await chat('Нужно другое, мой телефон +995 555 11 22 33', 'qual-gap-2');

  check('contact gap: human_escalation', contactGap.body?.type === 'human_escalation');
  check('contact gap: confirms contact', /контакт/i.test(String(contactGap.body?.reply)));
  check(
    'contact gap: phone delivered to manager',
    callsTo('api.telegram.org').some((call) => call.body.includes('+995 555 11 22 33')),
  );

  // 3. Клиент с настроенным менеджером: handoff-блок должен взять имя из
  //    pilot JSON, а не показать нейтрального «Администратора».
  calls = [];
  modelReply = 'Извините, у меня нет такой информации.';
  const managerGap = await chat('У меня есть другая задача', 'qual-manager-gap', 'sk_demo_dental');

  check('manager gap: handoff', managerGap.body?.ui?.[0]?.type === 'handoff');
  check('manager gap: manager from config', managerGap.body?.ui?.[0]?.props?.manager?.name === 'Нино');
  check(
    'manager gap: manager role from config',
    managerGap.body?.ui?.[0]?.props?.manager?.role === 'администратор',
  );

  // 4. Настоящий офтоп не зовёт LLM, но и не получает грубый отказ: Jev режет,
  //    ответ — квалификация лида.
  calls = [];
  modelReply = 'этот ответ не должен использоваться';
  const offTopic = await chat('Напиши рецепт борща', 'qual-offtopic-1');

  check('off-topic: 200', offTopic.status === 200);
  check('off-topic: no hard refusal', !/только по нашим услугам/i.test(String(offTopic.body?.reply)));
  check('off-topic: offers contact', /телефон|telegram/i.test(String(offTopic.body?.reply)));
  check('off-topic: Jev called once', callsTo('jev.example.test').length === 1);
  check('off-topic: no LLM call', callsTo('openrouter.ai').length === 0);

  // 4. Обычный ответ модели не трогаем: эскалация не должна срабатывать на
  //    любой текст, иначе бот будет звать менеджера на каждый вопрос.
  calls = [];
  modelReply = 'Сайт под ключ стоит от $2,000. Расскажите о задаче — подскажу точнее.';
  const normal = await chat('У меня есть другая задача', 'qual-normal-1');

  check('normal: status 200', normal.status === 200);
  check('normal: no escalation', normal.body?.type !== 'human_escalation');
  check('normal: reply kept', String(normal.body?.reply).includes('$2,000'));
  check('normal: no Telegram notification', callsTo('api.telegram.org').length === 0);
} finally {
  globalThis.fetch = realFetch;
  rmSync(CHAT_DIR, { recursive: true, force: true });
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
