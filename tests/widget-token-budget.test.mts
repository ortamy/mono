// Бюджет контекста и отказоустойчивость виджета.
//
// Сторожит три решения, которые легко откатить незаметно:
//  1. история — только 10 последних реплик, каждая не длиннее 300 символов;
//  2. база знаний не уходит целиком: RAG выбирает релевантные фрагменты;
//  3. оценка промпта ≤ 5000 токенов по консервативному счёту (3 символа/токен).
//
// Плюс fallback: 402/429 DeepSeek → OpenRouter gpt-4o-mini, а при полном отказе
// виджет отдаёт вежливую заглушку, а не 500.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { readFileSync } = await import('node:fs');
const {
  HISTORY_TEXT_LIMIT,
  HISTORY_WINDOW,
  MAX_KNOWLEDGE_CHARS,
  estimateMessagesTokens,
  estimatePromptTokens,
  selectRelevantKnowledge,
  splitKnowledgeChunks,
  windowHistory,
} = await import('../lib/widget-context.ts');
const {
  isProviderOutage,
  outageReply,
  runWidgetAgent,
  systemPromptFor,
} = await import('../lib/widget-agent.ts');
const { callLLM } = await import('../lib/widget-agent.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* ------------------------------- История ---------------------------------- */

const history = Array.from({ length: 15 }, (_, index) => ({
  role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
  text: `Реплика ${index} ` + 'x'.repeat(900),
}));
const windowed = windowHistory(history);

check('history keeps the last 10 messages', windowed.length === HISTORY_WINDOW);
check('history keeps the newest, not the oldest', windowed[0].text.includes('Реплика 5'));
check('history keeps the last one', windowed[9].text.includes('Реплика 14'));
check(
  'each history message is capped',
  windowed.every((item) => item.text.length <= HISTORY_TEXT_LIMIT),
);

/* ----------------------------- База знаний (RAG) --------------------------- */

const filler = (index: number) =>
  `## Раздел ${index}\nУслуга номер ${index}. Описание без ключевых слов, просто текст для объёма. `.repeat(16);
const knowledge = [
  '## О клинике\nСтоматология и косметология в Тбилиси. Работаем с 2012 года.',
  ...Array.from({ length: 40 }, (_, index) => filler(index)),
  '## Лазерная эпиляция\nСеанс лазерной эпиляции стоит 300 лари. Нужна консультация врача.',
  '## Парковка\nБесплатная парковка во дворе, въезд с улицы Чавчавадзе.',
].join('\n\n');

check('knowledge is large enough for RAG', knowledge.length > 20_000);

const selected = selectRelevantKnowledge(
  knowledge,
  'Сколько стоит лазерная эпиляция?',
  windowed,
  MAX_KNOWLEDGE_CHARS,
);
check('selected knowledge is capped', selected.chars <= MAX_KNOWLEDGE_CHARS);
check('RAG keeps the relevant section', selected.text.toLowerCase().includes('лазерная эпиляция'));
check('RAG keeps the price of the relevant section', selected.text.includes('300 лари'));
check('RAG drops unrelated deep sections', !selected.text.includes('Услуга номер 39'));
check('RAG reports chunks', selected.totalChunks > selected.usedChunks && selected.usedChunks > 0);
check('RAG keeps the company intro', selected.text.includes('О клинике'));

const chunks = splitKnowledgeChunks('a'.repeat(5000));
check('a giant line is split into chunks', chunks.length >= 4);
check('chunks respect the size limit', chunks.every((chunk) => chunk.length <= 1200));

/* ------------------------------- Бюджет промпта ---------------------------- */

const prompt = systemPromptFor(
  'Клиника',
  selected.text,
  undefined,
  'русский',
  'booking',
  undefined,
  'ru',
);
const budgetMessages = [
  { content: prompt },
  ...windowed.map((item) => ({ content: item.text })),
  { content: 'Сколько стоит лазерная эпиляция?' },
];
const estimatedTokens = estimateMessagesTokens(budgetMessages);

check('prompt budget is under 5000 tokens', estimatedTokens <= 5000, String(estimatedTokens));
check('prompt still contains the selected price', prompt.includes('300 лари'));
check(
  'prompt no longer contains the whole knowledge base',
  prompt.length < knowledge.length / 4,
  `${prompt.length} vs ${knowledge.length}`,
);
check('estimator counts all messages', estimateMessagesTokens([{ content: 'abc' }, { content: 'def' }]) === 2);
check('estimator is conservative', estimatePromptTokens('abcdef') === 2);

const agentSource = read('lib/widget-agent.ts');
check('widget output is capped at 1000 tokens', agentSource.includes('const MAX_OUTPUT_TOKENS = 1000'));
check(
  'every provider clamps max_tokens',
  agentSource.includes('max_tokens: Math.min(maxTokens, MAX_OUTPUT_TOKENS)'),
);
check(
  'internal agents use the 1000-token default',
  read('lib/agents/llm.ts').includes('const DEFAULT_MAX_TOKENS = 1000'),
);
check(
  'widget logs the prompt budget before the call',
  agentSource.includes("console.info('[widget/agent] prompt budget'"),
);

/* --------------------------------- Fallback -------------------------------- */

const withStatus = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

check('402 is an outage', isProviderOutage(withStatus(402, 'Insufficient Balance')));
check('429 is an outage', isProviderOutage(withStatus(429, 'Too Many Requests')));
check('502 is an outage', isProviderOutage(withStatus(502, 'Bad Gateway')));
check('network error is an outage', isProviderOutage(new Error('fetch failed')));
check('unknown validation error is not an outage', !isProviderOutage(new Error('bad schema')));
check('outage reply is polite (ru)', outageReply('русский').includes('менеджер'));
check('outage reply is polite (en)', outageReply('английский').toLowerCase().includes('manager'));
check('outage reply is polite (ka)', outageReply('грузинский').length > 20);

/* ------------- Реальный fallback: DeepSeek 429 → OpenRouter gpt-4o-mini ----- */

const realFetch = globalThis.fetch;
const savedEnv = {
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  VIBECODE_API_KEY: process.env.VIBECODE_API_KEY,
  VIBECODE_BASE_URL: process.env.VIBECODE_BASE_URL,
  WIDGET_FALLBACK_MODEL: process.env.WIDGET_FALLBACK_MODEL,
};
const urlOf = (input: RequestInfo | URL): string =>
  typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
const jsonResponse = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

try {
  process.env.DEEPSEEK_API_KEY = 'test-deepseek';
  process.env.VIBECODE_API_KEY = 'test-vibecode';
  process.env.VIBECODE_BASE_URL = 'https://vibecode.test/v1';
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.WIDGET_FALLBACK_MODEL;

  const seen: Array<{ url: string; model: string; maxTokens: number }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      model?: string;
      max_tokens?: number;
    };
    seen.push({ url, model: body.model ?? '', maxTokens: body.max_tokens ?? 0 });

    if (url.includes('openrouter.ai')) {
      // Основная модель упирается в минутный лимит, fallback-модель отвечает.
      if (body.model === 'openai/gpt-4o-mini') {
        return jsonResponse(
          {
            id: 'chatcmpl-fallback',
            object: 'chat.completion',
            created: 0,
            model: 'openai/gpt-4o-mini',
            choices: [
              {
                index: 0,
                finish_reason: 'stop',
                message: { role: 'assistant', content: 'Fallback answer' },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 8, total_tokens: 128 },
          },
          200,
        );
      }
      return jsonResponse({ error: { message: '429 rate limit exceeded' } }, 429);
    }
    if (url.includes('deepseek')) {
      return jsonResponse({ error: { message: '429 Too Many Requests' } }, 429);
    }
    if (url.includes('vibecode.test')) {
      return jsonResponse({ error: { message: '502 bad gateway' } }, 502);
    }
    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  const result = await callLLM([{ role: 'user', content: 'Сколько стоит эпиляция?' }], false, {
    withTools: false,
    mode: 'booking',
    openRouterKey: 'test-openrouter',
  });

  check('DeepSeek 429 falls back to OpenRouter gpt-4o-mini', result.provider === 'openrouter');
  check('fallback model is gpt-4o-mini', result.completion.model === 'openai/gpt-4o-mini');
  check(
    'fallback is actually called',
    seen.some((call) => call.model === 'openai/gpt-4o-mini'),
  );
  check(
    'all requests respect the 1000-token cap',
    seen.every((call) => call.maxTokens <= 1000),
    seen.map((call) => call.maxTokens).join(','),
  );

  // Полный отказ: все ключи сняты, виджет отвечает заглушкой.
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.VIBECODE_API_KEY;
  globalThis.fetch = (async () => new Response('offline', { status: 503 })) as typeof fetch;

  const safe = await runWidgetAgent(
    {
      name: 'Клиника',
      knowledge: 'Стоматология в Тбилиси.',
      message: 'Сколько стоит лазерная эпиляция?',
      mode: 'booking',
      lang: 'ru',
      onTransferToHuman: async () => {},
    } as never,
    'test-key',
  );
  check('widget survives total provider outage', safe.type === 'reply');
  check(
    'safe reply offers a human contact',
    safe.type === 'reply' && /менеджер/i.test(safe.reply),
    safe.type === 'reply' ? safe.reply.slice(0, 60) : '',
  );
} catch (error) {
  console.error(error);
  fail++;
} finally {
  globalThis.fetch = realFetch;
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
