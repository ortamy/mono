/**
 * Демо Competitor Hook: промпт и письмо при Target = 64/100, Competitor = 72/100.
 *
 * Запуск:
 *   npx tsx scripts/competitor-hook-demo.mts           # офлайн: промпт + фикстура
 *   npx tsx scripts/competitor-hook-demo.mts --live    # живой вызов модели
 *
 * Зачем отдельный скрипт, а не ещё один тест: тест проверяет детерминированную
 * сборку промпта (пороги, блок, правило), а здесь видно, что модель реально
 * выбирает триггер `TARGET_BEHIND_COMPETITOR`, когда проспект позади. Живой
 * вызов не входит в `npm test`: он стоит денег и зависит от ключей.
 */

import { join } from 'node:path';

import type { Agent, AgentBrief } from '../lib/agents/types.ts';

import { hasFlag, loadEnvFile } from './lib/cli.mts';

// Next читает .env.local сам, отдельный tsx-процесс — нет. Грузим до
// динамического импорта llm.ts: провайдерская лестница читает ключи на импорте.
loadEnvFile();
loadEnvFile(join(process.cwd(), '.env'));

const { buildExecutivePrompt } = await import('../lib/agents/executive.ts');
const { callAgentText } = await import('../lib/agents/llm.ts');
const { renderCompetitorComparison, classifyCompetitorScenario } = await import(
  '../lib/agents/competitor-hook.ts'
);

const TARGET_URL = 'https://clinic.ge';
const COMPETITOR_URL = 'https://dental.ge';
const TARGET_SCORE = 64;
const COMPETITOR_SCORE = 72;

/**
 * Снимок в формате `fetchAeoAudit`: именно его модель видит блоком AEO_AUDIT.
 * Факты согласованы с баллом 64 — нет `llms.txt`, нет FAQPage, AI-краулеры не
 * упомянуты, sitemap есть.
 */
const AEO_AUDIT = [
  `Сайт: ${TARGET_URL}`,
  'Дата снимка: 2026-11-10.',
  '',
  '## Главная страница',
  'Статус: HTTP 200',
  'Title: Dental Clinic Tbilisi — импланты и лечение зубов',
  'H1: Стоматология в Тбилиси',
  'JSON-LD типы: LocalBusiness, Dentist',
  'FAQPage schema: нет',
  'sameAs: есть',
  'FAQ-вопросы в H2/H3: не найдены',
  '',
  '## llms.txt',
  'Статус: 404',
  '',
  '## robots.txt',
  'Статус: HTTP 200',
  'Sitemap-строка: есть',
  'AI-краулеры упомянуты: нет',
  '',
  '## sitemap.xml',
  'Статус: HTTP 200, URL: 14',
  '',
  'Ограничение: проверен только ответ сайта на GET. Реальные ответы ChatGPT/Perplexity/Gemini и цитируемость не проверялись.',
].join('\n');

const agent = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'outreach-copywriter',
  name: 'Outreach Copywriter',
  description: 'Холодные письма по сайту проспекта.',
  status: 'idle',
  category: 'internal',
  priority: 'on-demand',
  frequency: 'As needed',
  agentType: 'worker',
  createdAt: new Date(0).toISOString(),
};

const brief = {
  url: TARGET_URL,
  companyName: 'Dental Clinic Tbilisi',
  competitorUrl: COMPETITOR_URL,
  language: 'ru',
  audience: 'Владельцы стоматологий, 1–2 филиала',
};

const block = renderCompetitorComparison({
  targetUrl: TARGET_URL,
  competitorUrl: COMPETITOR_URL,
  targetScore: TARGET_SCORE,
  competitorScore: COMPETITOR_SCORE,
});
if (!block) throw new Error('competitor block is unavailable for 64/72');

const prompt = buildExecutivePrompt(
  agent as unknown as Agent,
  null,
  null,
  brief as unknown as AgentBrief,
  AEO_AUDIT,
  block,
);

/** Офлайн-пример, чтобы скрипт был полезен без ключей. Не ответ модели. */
const FIXTURE_EMAIL = [
  `Subject: 64/100 против 72/100 — конкурент чаще попадает в ответы AI`,
  '',
  'Здравствуйте!',
  '',
  'Проверил сайт Dental Clinic Tbilisi по тем же 24 параметрам AEO, что и dental.ge: у вас 64/100, у конкурента — 72/100. Эти 8 баллов — машиночитаемый слой, которого у вас нет: FAQPage-разметка, llms.txt и явное разрешение AI-краулерам. Пока его нет, модели чаще опираются на страницы конкурента, даже если ваши услуги сильнее.',
  '',
  'Хорошая новость: это не редизайн. Я подготовил бесплатный PDF-отчёт: где именно теряется видимость и какие 3 правки закрыть первыми. Прислать?',
  '',
  '— mono., Тбилиси',
  `Бесплатный PDF-отчёт: https://getmono.site/ai-search`,
].join('\n');

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function emailBody(value: string): string {
  return value.replace(/^\s*Subject:.*(?:\r?\n)+/i, '').trim();
}

function checkEmail(value: string) {
  const body = emailBody(value);
  return [
    ['Subject line is present', /^\s*Subject:/im.test(value)] as const,
    ['both scores are used', /\b64\b/.test(value) && /\b72\b/.test(value)] as const,
    ['competitor is named', /dental\.ge|конкурент|competitor/i.test(value)] as const,
    ['CTA mentions the free PDF report', /\bPDF\b|отч[её]т/i.test(value)] as const,
    [`email is under 120 words (actual: ${wordCount(body)})`, wordCount(body) <= 120] as const,
    ['no [placeholder] / {{tokens}}', !/\[[^\]]{1,40}\]|\{\{[^}]{1,40}\}\}/.test(value)] as const,
  ];
}

function printChecks(label: string, value: string): boolean {
  console.log(`\n--- Trigger checks (${label}) ---`);
  let ok = true;
  for (const [name, pass] of checkEmail(value)) {
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`);
    if (!pass) ok = false;
  }
  return ok;
}

const scenario = classifyCompetitorScenario(TARGET_SCORE, COMPETITOR_SCORE);
console.log('=== Competitor Hook demo ===');
console.log(`Target:     ${TARGET_URL} — ${TARGET_SCORE}/100`);
console.log(`Competitor: ${COMPETITOR_URL} — ${COMPETITOR_SCORE}/100`);
console.log(`Scenario:   ${scenario} (expected TARGET_BEHIND_COMPETITOR)`);
console.log(`Gap:        ${TARGET_SCORE - COMPETITOR_SCORE} (target − competitor)`);

console.log('\n--- COMPETITOR_COMPARISON (prompt data) ---');
console.log(block);

console.log('\n--- System prompt: COMPETITOR HOOK rule ---');
console.log(prompt.system.slice(prompt.system.indexOf('COMPETITOR HOOK:')));

const live = hasFlag(process.argv.slice(2), 'live');
if (!live) {
  console.log('\n--- Email (OFFLINE FIXTURE, not a model output) ---');
  console.log(FIXTURE_EMAIL);
  const ok = printChecks('fixture', FIXTURE_EMAIL);
  console.log('\nRun with --live to generate the email with the configured model.');
  if (!ok) process.exitCode = 1;
} else {
  console.log('\n--- Live model call ---');
  try {
    const result = await callAgentText({
      system: prompt.system,
      user: prompt.user,
      temperature: 0.4,
      maxTokens: 700,
    });
    console.log(`Provider: ${result.provider}${result.model ? ` · ${result.model}` : ''}`);
    console.log('\n--- Generated email ---');
    console.log(result.text);
    const ok = printChecks('live', result.text);
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error('Live call failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
