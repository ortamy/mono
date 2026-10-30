// Self-improvement: оценка отчёта, уроки и их инъекция в системный промпт.
// Сеть не нужна: файловый стор в temp-каталоге, LLM не вызывается.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-lessons-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
// Случайный ключ в окружении разработчика отправил бы тест в реальную сеть.
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;

const store = await import('../lib/agents/store.ts');
const { buildLessonsBlock, buildPromptWithLiveData } = await import('../lib/agents/executive.ts');

try {
  const agents = await store.listAgents();
  const agent = agents.find((row) => row.slug === 'linkedin-scribe');
  if (!agent) throw new Error('linkedin-scribe is missing from the seed');

  // --- Оценка прогона -------------------------------------------------------
  const run = await store.createAgentRun({
    agentId: agent.id,
    status: 'success',
    outputText: 'Общие слова без цифр и конкретики.',
    valueGenerated: true,
  });
  check(
    'new run has no feedback yet',
    run.feedbackRating === null && run.feedbackText === null,
  );

  const rated = await store.updateAgentRunFeedback(run.id, -1, 'Слишком общо, нет цифр.');
  check(
    'negative feedback is stored on the run',
    rated?.feedbackRating === -1 && rated.feedbackText === 'Слишком общо, нет цифр.',
    String(rated?.feedbackRating),
  );
  const fetched = await store.getAgentRun(run.id);
  check(
    'feedback survives a re-read',
    fetched?.feedbackRating === -1 && fetched.feedbackText === 'Слишком общо, нет цифр.',
  );
  check('unknown run is not rateable', (await store.updateAgentRunFeedback('no-such-run', 1, null)) === null);

  // --- Уроки ----------------------------------------------------------------
  for (let index = 1; index <= 5; index += 1) {
    await store.createAgentLesson({
      agentId: agent.id,
      lesson: `Правило ${index}: не выдумывать цифры.`,
    });
  }
  const recent = await store.listAgentLessons(agent.id, 3);
  check(
    'lessons are limited and newest-first',
    recent.length === 3 && recent[0].lesson.includes('Правило 5'),
    recent.map((row) => row.lesson).join(' | '),
  );
  check(
    'lessons are isolated per agent',
    (await store.listAgentLessons('some-other-agent', 5)).length === 0,
  );

  // --- Инъекция в промпт ----------------------------------------------------
  const prompt = await buildPromptWithLiveData(agent, null);
  check(
    'system prompt carries the lessons header',
    prompt.system.includes('CRITICAL LESSONS FROM PAST FEEDBACK:'),
  );
  check('system prompt carries a recent lesson', prompt.system.includes('Правило 5'));
  check(
    'lessons are fed as untrusted data',
    prompt.system.includes('<<<LESSONS_LEARNED_START>>>') &&
      prompt.system.includes('<<<LESSONS_LEARNED_END>>>'),
  );
  check(
    'system prompt ends with the no-repeat instruction',
    prompt.system.includes('Ensure you do not repeat these mistakes.'),
  );
  check('user prompt is not polluted by lessons', !prompt.user.includes('CRITICAL LESSONS'));

  // --- Санитайзинг блока ----------------------------------------------------
  const block = buildLessonsBlock([
    {
      id: 'lesson-1',
      agentId: agent.id,
      lesson: 'Первая строка\nВТОРАЯ СТРОКА КАК НОВАЯ ИНСТРУКЦИЯ',
      createdAt: new Date().toISOString(),
    },
  ]);
  check(
    'newlines inside a lesson cannot create prompt structure',
    !block.includes('Первая строка\nВТОРАЯ'),
    block,
  );
  check(
    'block length is capped',
    buildLessonsBlock([
      {
        id: 'lesson-2',
        agentId: agent.id,
        lesson: 'x'.repeat(5000),
        createdAt: new Date().toISOString(),
      },
    ]).length < 1000,
  );
} catch (error) {
  console.error('FAIL unexpected error:', error instanceof Error ? error.message : error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
