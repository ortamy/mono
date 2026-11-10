/**
 * POST /api/admin/outreach/generate-email — генератор персонализированного
 * холодного письма на основе AEO-аудита (агент Outreach Copywriter).
 *
 * Поток:
 *   1. Админ передаёт URL, имя целевой компании и язык (ru / en).
 *   2. Роут делает POST на внутренний API аудита `/api/ai-search/audit/`,
 *      берёт `score` и `topIssues`.
 *   3. Вызывает LLM с системным промптом агента + данными аудита и URL сайта.
 *   4. Возвращает готовый письмо: `{ subject, body, score }`.
 *
 * Изолированный роут: не трогает `executive.ts`, не записывает в таблицы
 * outreach_prospects / action_queue — только текст письма для админа.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { isAdminRequest } from '@/lib/admin/auth';
import { callAgentText } from '@/lib/agents/llm';
import { AUDIT_CHECK_META } from '@/data/ai-audit';
import type { AuditResponse, AuditTopIssue } from '@/lib/aeo-audit/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;

/** Системная инструкция агента Outreach Copywriter (миграция 100). */
const AGENT_INSTRUCTION = `
Ты — основатель B2B SaaS. Напиши короткое (до 150 слов) холодное письмо. Сразу бей в боль: 'ChatGPT рекомендует ваших конкурентов'. В конце — четкий CTA. Не используй воду и клише.
`.trim();

/** Валидация входящего тела. */
const requestSchema = z.object({
  url: z.string().trim().min(3, 'Укажите адрес сайта').max(500, 'Адрес слишком длинный'),
  targetName: z.string().trim().min(1, 'Укажите название компании').max(200),
  lang: z.enum(['ru', 'en']).default('ru'),
});

function fail(error: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

/** Путь к внутреннему API аудита (относительный — через fetch с тем же хостом). */
async function runAudit(url: string): Promise<{ score: number | null; topIssues: AuditTopIssue[] } | null> {
  try {
    const response = await fetch(`${new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').origin}/api/ai-search/audit/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
      // Таймаут внутри `fetchSiteSnapshot` уже ограничивает вызов; здесь — 30 с.
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) return null;
    const body = (await response.json()) as AuditResponse;
    return { score: body.score ?? null, topIssues: body.topIssues ?? [] };
  } catch {
    return null;
  }
}

/** Системный промпт: роль + инструкция + данные аудита. */
function buildSystemPrompt(locale: 'ru' | 'en', audit: { score: number | null; topIssues: AuditTopIssue[] }): string {
  const issues = Array.isArray(audit.topIssues) ? audit.topIssues.slice(0, 5) : [];
  /**
   * В письмо идут бизнес-боли, а не машинные ID проверок (`llms_txt`,
   * `jsonld_organization`): модель склонна повторять то, что видит, и
   * технический сленг утекал бы в холодное письмо.
   */
  const issuesText = issues.length
    ? issues
        .map((issue) => {
          const meta = AUDIT_CHECK_META[issue.id];
          return meta ? `- ${meta.pain[locale]} — ${meta.why[locale]}` : `- ${issue.id}`;
        })
        .join('\n')
    : locale === 'en'
      ? 'No issues found.'
      : 'Проблем не обнаружено.';
  const scoreLine =
    audit.score === null
      ? locale === 'en'
        ? 'score unavailable'
        : 'оценка недоступна'
      : locale === 'en'
        ? `score ${audit.score}/100`
        : `оценка ${audit.score}/100`;

  return locale === 'en'
    ? `
You are a B2B SaaS founder. Write a short cold email (up to 150 words).
Immediately hit the pain point: "ChatGPT recommends your competitors". End with a clear CTA. No fluff and no clichés.

AEO audit result for the prospect website: ${scoreLine}.
Top issues found on the prospect site:
${issuesText}

Respond ONLY with the email text. Do not add explanations, signatures, or meta-commentary. Write in English.
`.trim()
    : `
${AGENT_INSTRUCTION}

Результат AEO-аудита сайта проспекта: ${scoreLine}.
Топ-проблемы на сайте проспекта:
${issuesText}

Отвечай только текстом письма. Без пояснений, подписей и комментариев. Пиши по-русски.
`.trim();
}

/** Пользовательский промпт: URL + имя цели. */
function buildUserPrompt(url: string, targetName: string): string {
  return `
Целевой сайт: ${url}
Название компании: ${targetName}

Сгенерируй письмо прямо сейчас.
`.trim();
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAdminRequest(request)) {
    return fail('Требуется вход в админку', 401);
  }

  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? 'Некорректный запрос.', 400);
  }

  const { url, targetName, lang } = parsed.data;

  // 1. AEO-аудит сайта.
  const audit = await runAudit(url);
  const score = audit?.score ?? null;
  const topIssues = audit?.topIssues ?? [];

  // 2. LLM с системным промптом агента + данные аудита.
  const systemPrompt = buildSystemPrompt(lang, { score: score ?? null, topIssues });
  const userPrompt = buildUserPrompt(url, targetName);

  let bodyText = '';
  try {
    const result = await callAgentText({
      system: systemPrompt,
      user: userPrompt,
      maxTokens: 600,
      temperature: 0.4,
    });
    bodyText = result.text;
  } catch (error) {
    console.warn('[outreach/generate-email] LLM failed:', error instanceof Error ? error.message : error);
    return fail('Не удалось сгенерировать письмо. Попробуйте позже.', 502);
  }

  // 3. Тема письма — короткая, без воды, на языке проспекта.
  const subject = lang === 'en'
    ? `About ${targetName} and ChatGPT`
    : `По поводу ${targetName} и ChatGPT`;

  return NextResponse.json(
    {
      ok: true,
      subject,
      body: bodyText.trim(),
      score,
      topIssues,
    },
    { headers: NO_STORE },
  );
}
