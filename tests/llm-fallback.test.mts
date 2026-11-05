// OpenAI-совместимый резерв: цели, определение 402 и транспорт.
//
// Модели не вызываем: проверяем, что при живом ключе появляется gpt-4o-mini,
// локальная модель идёт второй, а 402 распознаётся как «кончился баланс», а не
// как поломка. Транспорт проверяем подменённым fetch.
import {
  isBalanceFailure,
  openAiCompatibleTargets,
  postOpenAiCompatible,
} from '../lib/llm/openai-compatible.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const saved = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_BASE_URL: process.env.OPENAI_BASE_URL,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
  LOCAL_LLM_BASE_URL: process.env.LOCAL_LLM_BASE_URL,
  LOCAL_LLM_MODEL: process.env.LOCAL_LLM_MODEL,
  LOCAL_LLM_API_KEY: process.env.LOCAL_LLM_API_KEY,
};
const restore = () => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
};

try {
  delete process.env.OPENAI_API_KEY;
  delete process.env.LOCAL_LLM_BASE_URL;
  delete process.env.LOCAL_LLM_MODEL;
  check('no keys -> no targets', openAiCompatibleTargets().length === 0);

  process.env.OPENAI_API_KEY = 'sk-test';
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_BASE_URL;
  process.env.LOCAL_LLM_BASE_URL = 'http://localhost:11434/v1/';
  process.env.LOCAL_LLM_MODEL = 'llama3.1';
  delete process.env.LOCAL_LLM_API_KEY;

  const targets = openAiCompatibleTargets();
  check('OpenAI is first', targets[0]?.provider === 'openai', targets[0]?.provider);
  check('OpenAI defaults to gpt-4o-mini', targets[0]?.model === 'gpt-4o-mini', targets[0]?.model);
  check(
    'OpenAI default base URL is api.openai.com',
    targets[0]?.baseUrl === 'https://api.openai.com/v1',
    targets[0]?.baseUrl,
  );
  check('local model is second', targets[1]?.provider === 'local', targets[1]?.provider);
  check('local base URL is trimmed', targets[1]?.baseUrl === 'http://localhost:11434/v1', targets[1]?.baseUrl);
  check('local key is optional', targets[1]?.apiKey === '');

  process.env.OPENAI_MODEL = 'gpt-4.1-mini';
  process.env.OPENAI_BASE_URL = 'https://proxy.example/v1/';
  const custom = openAiCompatibleTargets()[0];
  check('OPENAI_MODEL overrides the default', custom?.model === 'gpt-4.1-mini', custom?.model);
  check('OPENAI_BASE_URL is trimmed', custom?.baseUrl === 'https://proxy.example/v1', custom?.baseUrl);

  check('402 is a balance failure', isBalanceFailure(new Error('DeepSeek 402: Insufficient Balance')));
  check('402 status is a balance failure', isBalanceFailure(Object.assign(new Error('x'), { status: 402 })));
  check('payment required text is a balance failure', isBalanceFailure(new Error('Payment Required')));
  check('500 is not a balance failure', !isBalanceFailure(new Error('DeepSeek 500: upstream')));
  check('429 is not a balance failure', !isBalanceFailure(new Error('OpenRouter 429: rate limit')));

  const realFetch = globalThis.fetch;
  let captured: { url: string; init: RequestInit } | null = null;
  globalThis.fetch = async (input, init) => {
    captured = { url: typeof input === 'string' ? input : input.toString(), init: init ?? {} };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const payload = (await postOpenAiCompatible(custom, { model: custom.model, messages: [] }, 5_000)) as {
    choices?: unknown[];
  };
  check('transport posts to /chat/completions', captured?.url === 'https://proxy.example/v1/chat/completions', captured?.url);
  check('transport sends Bearer auth', (captured?.init.headers as Record<string, string>)?.authorization === 'Bearer sk-test');
  check('transport returns parsed JSON', Array.isArray(payload.choices));

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), { status: 402 });
  let message = '';
  try {
    await postOpenAiCompatible(custom, { model: custom.model, messages: [] }, 5_000);
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  check('transport prefixes provider and status', message.startsWith('OpenAI 402:'), message.slice(0, 40));
  check('402 from transport is a balance failure', isBalanceFailure(new Error(message)));

  globalThis.fetch = realFetch;
} finally {
  restore();
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
