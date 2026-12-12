// 402 DeepSeek → OpenAI gpt-4o-mini / локальная модель: интеграционный контракт.
//
// Сеть подменена: DeepSeek отвечает 402, OpenAI-совместимый endpoint — 200.
// Проверяем, что лестница действительно возвращает ответ и правильного
// провайдера, а не просто содержит код фолбэка.
import { callLLM } from '../lib/widget-agent.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const savedEnv = { ...process.env };
const realFetch = globalThis.fetch;

const completion = (model: string) => ({
  id: 'test',
  object: 'chat.completion',
  model,
  choices: [
    {
      index: 0,
      finish_reason: 'stop',
      message: { role: 'assistant', content: 'fallback answer' },
    },
  ],
});

try {
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.VIBECODE_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'test-deepseek';
  process.env.OPENAI_API_KEY = 'test-openai';
  delete process.env.OPENAI_BASE_URL;
  delete process.env.OPENAI_MODEL;
  delete process.env.LOCAL_LLM_BASE_URL;
  delete process.env.LOCAL_LLM_MODEL;

  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('api.deepseek.com')) {
      return new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), {
        status: 402,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('api.openai.com')) {
      return new Response(JSON.stringify(completion('gpt-4o-mini')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const openAiResult = await callLLM([{ role: 'user', content: 'hello' }], false);
  check('DeepSeek 402 falls back to OpenAI', openAiResult.provider === 'openai', openAiResult.provider);
  check(
    'OpenAI fallback returns the model answer',
    openAiResult.completion.choices[0]?.message?.content === 'fallback answer',
  );

  delete process.env.OPENAI_API_KEY;
  process.env.LOCAL_LLM_BASE_URL = 'http://localhost:11434/v1';
  process.env.LOCAL_LLM_MODEL = 'llama3.1';

  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('api.deepseek.com')) {
      return new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), {
        status: 402,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('localhost:11434')) {
      return new Response(JSON.stringify(completion('llama3.1')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const localResult = await callLLM([{ role: 'user', content: 'hello' }], false);
  check('DeepSeek 402 falls back to local model', localResult.provider === 'local', localResult.provider);
  check(
    'local fallback returns the model answer',
    localResult.completion.choices[0]?.message?.content === 'fallback answer',
  );

  /**
   * Бесплатный резерв: платных ключей нет, платный DeepSeek ответил 402 —
   * лёгкий запрос виджета обязан уйти на внешний free-tier, а не упасть.
   * Проверяем Groq, чтобы не зависеть от ключа OpenRouter: приоритет выбора
   * цели живёт в lib/llm/free-fallback.ts и покрыт tests/llm-fallback.test.mts.
   */
  delete process.env.OPENAI_API_KEY;
  delete process.env.LOCAL_LLM_BASE_URL;
  delete process.env.LOCAL_LLM_MODEL;
  process.env.GROQ_API_KEY = 'test-groq';
  process.env.GROQ_BASE_URL = 'https://groq.test/openai/v1';

  globalThis.fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('api.deepseek.com')) {
      return new Response(JSON.stringify({ error: { message: 'Insufficient Balance' } }), {
        status: 402,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('groq.test')) {
      return new Response(JSON.stringify(completion('llama-3.3-70b-versatile')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const freeResult = await callLLM([{ role: 'user', content: 'hello' }], false);
  check('DeepSeek 402 falls back to the free reserve', freeResult.provider === 'free_fallback', freeResult.provider);
  check('the free reserve is marked degraded', freeResult.degraded === true && freeResult.source === 'free_fallback');
  check(
    'the free reserve answer reaches the widget',
    freeResult.completion.choices[0]?.message?.content === 'fallback answer',
  );
} finally {
  globalThis.fetch = realFetch;
  process.env = savedEnv;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
