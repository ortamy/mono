/**
 * Замер бюджета промпта виджета: «было / стало».
 *
 * Запуск:
 *   npx tsx scripts/measure-token-budget.mts
 *   npx tsx scripts/measure-token-budget.mts --live
 *
 * Без `--live` считает консервативную оценку по символам (3 символа ≈ 1 токен)
 * и не ходит в сеть. С `--live` дополнительно делает один реальный вызов через
 * ту же лестницу провайдеров и печатает точные `usage.prompt_tokens`.
 *
 * Что сравниваем:
 *   • «было» — вся база знаний (50 КБ) + 12 реплик по 1 000 символов;
 *   • «стало» — 10 реплик по 300 символов + до 2 500 символов релевантной базы.
 *
 * Почему 50 КБ: это не средний сайт, а проверка потолка. Пилотные базы в repo —
 * 0,6–1,6 КБ, поэтому на них разница ещё меньше.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(join(process.cwd(), '.env.local'));
loadEnvFile(join(process.cwd(), '.env'));

const args = new Set(process.argv.slice(2));
const live = args.has('--live');

const {
  HISTORY_WINDOW,
  HISTORY_TEXT_LIMIT,
  MAX_KNOWLEDGE_CHARS,
  estimateMessagesTokens,
  selectRelevantKnowledge,
  windowHistory,
} = await import('../lib/widget-context');
const { systemPromptFor } = await import('../lib/widget-agent');

/* -------------------------------------------------------------------------- */
/* Синтетический «худший случай»                                               */
/* -------------------------------------------------------------------------- */

const QUESTION = 'Сколько стоит имплантация и можно ли записаться завтра в 12:00?';

function makeKnowledge(targetChars: number): string {
  const blocks: string[] = [
    'Dental House — стоматология в Тбилиси. Имплантация, лечение кариеса, ортодонтия. Запись онлайн за две минуты.',
    'Цены: имплантация — от 1800 GEL, лечение кариеса — от 120 GEL, ортодонтия — от 2500 GEL. Оплата картой и наличными.',
    'Часы работы: понедельник–суббота, 09:00–20:00. Воскресенье — выходной. Экстренная помощь — по телефону.',
    'Адрес: Тбилиси, ул. Руставели 12. Парковка во дворе. Телефон: +995 322 00 11 22. Telegram: @dental_house.',
    'FAQ: Можно ли записаться сегодня? Да, если есть свободное окно. Сколько длится имплантация? 60–90 минут.',
  ];
  let index = 0;
  while (blocks.join('\n\n').length < targetChars) {
    blocks.push(
      `Раздел ${index + 1}. Подробности об услуге, подготовке, противопоказаниях, гарантии и послеоперационном уходе. Пациент может задать вопрос администратору и получить ответ в тот же день.`.repeat(
        4,
      ),
    );
    index += 1;
  }
  return blocks.join('\n\n').slice(0, targetChars);
}

const knowledge = makeKnowledge(50_000);

function makeHistory(count: number, textChars: number) {
  const rows: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  for (let index = 0; index < count; index += 1) {
    const base =
      index % 2 === 0
        ? 'Здравствуйте, хочу узнать про имплантацию и записаться на консультацию. '
        : 'Спасибо, а какие цены и есть ли свободное время на этой неделе? ';
    rows.push({
      role: index % 2 === 0 ? 'user' : 'assistant',
      text: (base + 'контекст диалога '.repeat(80)).slice(0, textChars),
    });
  }
  return rows;
}

const oldHistory = makeHistory(12, 1000);
const newHistory = windowHistory(makeHistory(12, 1000));

const oldPrompt = systemPromptFor(
  'Dental House',
  knowledge,
  undefined,
  'русский',
  'booking',
);
const newKnowledge = selectRelevantKnowledge(knowledge, QUESTION, newHistory, MAX_KNOWLEDGE_CHARS);
const newPrompt = systemPromptFor(
  'Dental House',
  newKnowledge.text,
  undefined,
  'русский',
  'booking',
);

const oldMessages = [
  { role: 'system' as const, content: oldPrompt },
  ...oldHistory.map((item) => ({ role: item.role, content: item.text })),
  { role: 'user' as const, content: QUESTION },
];
const newMessages = [
  { role: 'system' as const, content: newPrompt },
  ...newHistory.map((item) => ({ role: item.role, content: item.text })),
  { role: 'user' as const, content: QUESTION },
];

const oldEstimate = estimateMessagesTokens(oldMessages);
const newEstimate = estimateMessagesTokens(newMessages);

console.log('Контекст виджета: было → стало');
console.log(`  база знаний:    ${knowledge.length} симв. → ${newKnowledge.chars} симв. (${newKnowledge.usedChunks}/${newKnowledge.totalChunks} чанков)`);
console.log(`  история:        ${oldHistory.length} реплик × 1000 → ${newHistory.length} реплик × ≤${HISTORY_TEXT_LIMIT} (окно ${HISTORY_WINDOW})`);
console.log(`  системный промпт: ${oldPrompt.length} симв. → ${newPrompt.length} симв.`);
console.log(`  оценка токенов: ${oldEstimate} → ${newEstimate} (≈3 символа/токен)`);
console.log(`  сокращение:     ${oldEstimate > 0 ? Math.round((1 - newEstimate / oldEstimate) * 100) : 0}%`);

if (live) {
  const hasKey = Boolean(
    process.env.OPENROUTER_API_KEY || process.env.DEEPSEEK_API_KEY || process.env.VIBECODE_API_KEY,
  );
  if (!hasKey) {
    console.log('\n--live: ключей нет, точный usage не получен');
  } else {
    console.log('\n--live: один реальный вызов (tools включены, как в виджете)…');
    try {
      const { callLLM } = await import('../lib/widget-agent');
      const startedAt = Date.now();
      const { completion, provider } = await callLLM(newMessages, false, {
        withTools: true,
        mode: 'booking',
        openRouterKey: process.env.OPENROUTER_API_KEY,
      });
      const usage = completion.usage;
      console.log(`  provider: ${provider}`);
      console.log(`  model: ${completion.model}`);
      console.log(`  prompt_tokens: ${usage?.prompt_tokens ?? '—'}`);
      console.log(`  completion_tokens: ${usage?.completion_tokens ?? '—'}`);
      console.log(`  total_tokens: ${usage?.total_tokens ?? '—'}`);
      console.log(`  latency_ms: ${Date.now() - startedAt}`);
    } catch (error) {
      console.log(
        `  вызов не удался: ${error instanceof Error ? error.message.slice(0, 240) : 'unknown'}`,
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Реальные цифры из БД (только чтение)                                        */
/* -------------------------------------------------------------------------- */

if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) {
  try {
    const { serviceClient } = await import('../lib/store/supabase');
    const client = serviceClient();
    if (client) {
      const { data: runs } = await client
        .from('agent_runs')
        .select('prompt_tokens, completion_tokens, cost_usd, model, created_at')
        .not('prompt_tokens', 'is', null)
        .order('created_at', { ascending: false })
        .limit(20);
      const promptTokens = ((runs ?? []) as Array<{ prompt_tokens: number | null }>)
        .map((row) => row.prompt_tokens)
        .filter((value): value is number => typeof value === 'number');
      if (promptTokens.length > 0) {
        promptTokens.sort((left, right) => right - left);
        console.log(
          `\nagent_runs (последние ${promptTokens.length}): prompt_tokens max=${promptTokens[0]}, median=${promptTokens[Math.floor(promptTokens.length / 2)]}`,
        );
      } else {
        console.log('\nagent_runs: записей с prompt_tokens пока нет');
      }

      const { data: actions } = await client
        .from('admin_actions')
        .select('details, created_at')
        .eq('action', 'llm_request')
        .order('created_at', { ascending: false })
        .limit(50);
      const widgetPrompt = ((actions ?? []) as Array<{ details?: { promptTokens?: unknown } }>)
        .map((row) => Number(row.details?.promptTokens))
        .filter((value) => Number.isFinite(value) && value > 0);
      if (widgetPrompt.length > 0) {
        widgetPrompt.sort((left, right) => right - left);
        console.log(
          `admin_actions.llm_request (последние ${widgetPrompt.length}): promptTokens max=${widgetPrompt[0]}, median=${widgetPrompt[Math.floor(widgetPrompt.length / 2)]}`,
        );
      }
    }
  } catch (error) {
    console.log(
      `\nБД недоступна: ${error instanceof Error ? error.message.slice(0, 160) : 'unknown'}`,
    );
  }
}

export {};
