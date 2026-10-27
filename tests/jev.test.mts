// Фильтр релевантности Jev: контракт запроса, порог и fail-open при сбоях.
import { checkRelevance } from '../lib/jev.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const realFetch = globalThis.fetch;
const realKey = process.env.TYPESAFE_API_KEY;
const realUrl = process.env.TYPESAFE_API_URL;

process.env.TYPESAFE_API_KEY = 'test-key';
process.env.TYPESAFE_API_URL = 'https://example.test/v1/systemone';

type Captured = { url: string; init?: RequestInit };
let captured: Captured | null = null;

function stubFetch(respond: () => Response | Promise<Response>) {
  captured = null;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    captured = { url: String(url), init };
    return respond();
  }) as typeof fetch;
}

function noulResponse(probability: number, status = 200): Response {
  return new Response(
    JSON.stringify({ answers: { is_relevant: { type: 'noul', noul: probability } }, model: 'jev-test' }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

try {
  // 1. Вероятность выше порога — сообщение релевантно.
  stubFetch(() => noulResponse(0.92));
  check('0.92 -> relevant', (await checkRelevance('Сколько стоит отбеливание?')) === true);

  // 2. Проверяем сам контракт запроса, а не только ответ.
  const sent = captured as Captured | null;
  const body = sent?.init?.body ? JSON.parse(String(sent.init.body)) : null;
  check('uses configured endpoint', sent?.url === 'https://example.test/v1/systemone');
  check(
    'sends bearer key',
    (sent?.init?.headers as Record<string, string>)?.['Authorization'] === 'Bearer test-key',
  );
  check('sends model', body?.model === 'jev-latest');
  check('puts message into state', body?.state?.message === 'Сколько стоит отбеливание?');
  check(
    'asks one noul question',
    body?.questions?.is_relevant?.type === 'noul' &&
      typeof body?.questions?.is_relevant?.instructions === 'string',
  );
  // Задача/проект вне базы знаний — лид, а не офтоп: инструкция обязана прямо
  // разрешать такие сообщения, иначе классификатор снова начнёт их резать.
  check(
    'allows business intent outside the knowledge base',
    /task, project or need|business intent/i.test(
      String(body?.questions?.is_relevant?.instructions ?? ''),
    ),
  );

  // 3. Низкая вероятность — офтоп.
  stubFetch(() => noulResponse(0.08));
  check('0.08 -> irrelevant', (await checkRelevance('Напиши рецепт борща')) === false);

  // 4. Ровно 0.5 порог не проходит: сравнение строгое (>).
  stubFetch(() => noulResponse(0.5));
  check('0.5 -> irrelevant', (await checkRelevance('Пограничный вопрос')) === false);

  // 5. Ошибка провайдера не должна блокировать чат (fail-open).
  stubFetch(() => new Response('{"error":"bad key"}', { status: 401 }));
  check('401 -> fail-open', (await checkRelevance('Вопрос про услуги')) === true);

  // 6. Битый JSON — тоже fail-open.
  stubFetch(() => new Response('not json', { status: 200 }));
  check('invalid json -> fail-open', (await checkRelevance('Вопрос про услуги')) === true);

  // 7. Сетевая ошибка / таймаут — fail-open.
  stubFetch(() => Promise.reject(new Error('network down')));
  check('network error -> fail-open', (await checkRelevance('Вопрос про услуги')) === true);

  // 8. Без ключа фильтр отключён и fetch не вызывается.
  delete process.env.TYPESAFE_API_KEY;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return noulResponse(0.1);
  }) as typeof fetch;
  const noKeyResult = await checkRelevance('Напиши рецепт борща');
  check('missing key -> skip filter', noKeyResult === true && called === false);

  // 9. Значение вне диапазона не должно считаться валидной вероятностью.
  process.env.TYPESAFE_API_KEY = 'test-key';
  stubFetch(() => new Response('{"answers":{"is_relevant":{"noul":"0.99"}}}', { status: 200 }));
  check('string probability -> fail-open', (await checkRelevance('Вопрос про услуги')) === true);
} finally {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.TYPESAFE_API_KEY;
  else process.env.TYPESAFE_API_KEY = realKey;
  if (realUrl === undefined) delete process.env.TYPESAFE_API_URL;
  else process.env.TYPESAFE_API_URL = realUrl;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
