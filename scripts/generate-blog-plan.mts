/**
 * Генерация статей из контент-плана напрямую в Supabase (по умолчанию — черновики).
 *
 * Почему не через /api/admin/blog/generate: в репозитории параллельно идут
 * сборки, dev-сервер перезапускается, а генерации нужно стабильное окружение.
 * Скрипт вызывает LLM сам и пишет в ту же таблицу blog_posts, что и админка.
 *
 * Запуск:
 *   npx tsx scripts/generate-blog-plan.mts                 # все новые статьи
 *   LANGS=ru npx tsx scripts/generate-blog-plan.mts        # только RU
 *   SLUGS=otel-pryamye-broni npx tsx scripts/generate-blog-plan.mts
 *   STATUS=draft (по умолчанию) | active
 *   DRY_RUN=1 — сгенерировать и проверить, но не сохранять
 *   ATTEMPTS=2 — сколько раз пробовать при провале quality gate
 *
 * Активные статьи скрипт не перезаписывает: только черновики.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

import { BLOG_PLAN_NEW } from '../lib/blog-plan';
import type { BlogPlanEntry } from '../lib/blog-plan';
import type { BlogLang } from '../lib/blog-types';
import {
  checkDraftAgainstPlan,
  containsKeyword,
  ensureDemoLink,
  ensureInternalLinks,
  planLinkUrl,
} from '../lib/blog-quality';
import { reviewDraft } from '../lib/blog-critic';

/* -------------------------------------------------------------------------- */
/* Окружение                                                                  */
/* -------------------------------------------------------------------------- */

function loadEnvFile(path: string): void {
  let raw = '';
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

loadEnvFile('.env.local');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODEL = process.env.BLOG_LLM_MODEL || 'deepseek/deepseek-chat';
const MAX_TOKENS = 3400;
// Ссылки на демо должны вести на канонический Render-домен, а не на
// GitHub-зеркало из NEXT_PUBLIC_SITE_URL: зеркало закрыто в robots.txt.
const SITE_URL = (process.env.BLOG_DEMO_BASE_URL || 'https://mono-79im.onrender.com').replace(/\/+$/, '');

const STATUS = process.env.STATUS === 'active' ? 'active' : 'draft';
const DRY_RUN = process.env.DRY_RUN === '1';
const ATTEMPTS = Math.max(1, Number(process.env.ATTEMPTS || 2));
const OVERWRITE_DRAFTS = process.env.OVERWRITE !== '0';

const languageFilter = (process.env.LANGS || 'ru,en')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const slugFilter = (process.env.SLUGS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const limit = Number(process.env.LIMIT || 0);

const entries = BLOG_PLAN_NEW.filter((entry) => {
  if (!languageFilter.includes(entry.lang)) return false;
  if (slugFilter.length > 0 && !slugFilter.includes(entry.slug)) return false;
  return true;
}).slice(0, limit > 0 ? limit : undefined);

if (entries.length === 0) {
  console.error('Нет статей под указанные фильтры');
  process.exit(1);
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('Нет SUPABASE_URL / SUPABASE_SERVICE_KEY в окружении или .env.local');
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

/* -------------------------------------------------------------------------- */
/* Промпты                                                                    */
/* -------------------------------------------------------------------------- */

const AUDIENCE: Record<BlogPlanEntry['niche'], { ru: string; en: string }> = {
  dental: {
    ru: 'владельцы стоматологических клиник и администраторы в Грузии',
    en: 'dental clinic owners and practice managers in the US and UK',
  },
  hotel: {
    ru: 'владельцы отелей и управляющие в Тбилиси и Грузии',
    en: 'boutique hotel owners and revenue managers in the US and UK',
  },
  saas: {
    ru: 'основатели и руководители роста B2B SaaS',
    en: 'SaaS founders and heads of growth',
  },
  cross: {
    ru: 'владельцы малого и среднего бизнеса в Грузии',
    en: 'owners and operators of clinics, hotels and SaaS companies',
  },
};

function systemPrompt(entry: BlogPlanEntry): string {
  if (entry.lang === 'en') {
    return `You are the editor of the mono. blog. You write expert, practical articles about AI concierges, lead capture and revenue recovery for clinics, hotels and B2B SaaS in the US and UK.

Rules:
- Native, professional English. No filler such as "in today's fast-paced world", no hype, no emojis.
- Markdown. The page renders the H1 from the title, so do NOT start the body with "# ". Start with one short intro paragraph, then use "##" and "###" for sections.
- LENGTH: 1100–1500 words. Count as you write; if you are short, add a concrete example or calculation — never filler.
- STRUCTURE: 5–7 "##" sections, each 2–3 short paragraphs. At least two sections may use "###" subsections.
- The primary keyword from the user message must appear in the title, in the first paragraph and in at least one H2 — naturally, never keyword-stuffed. The outline already contains such an H2; keep it.
- Use at least two of the verified facts from the user message, each as an inline markdown link to its exact URL. Attribute vendor research to the vendor. Never invent statistics, studies, URLs, brands or client names. Label every estimate as an estimate.
- Insert at least two internal links from the provided list with natural anchor text. Do not invent other external URLs.
- Include the case/demo link exactly once, near the end, in one short paragraph or a "## See it in action" section.
- Finish with "## What to do next" and 2–4 practical steps.
- Do not mention that the text was generated by AI.

Respond with VALID JSON only, no markdown fences, no comments:
{
  "title": "under 70 characters, includes the primary keyword",
  "seo_title": "title tag, under 60 characters",
  "seo_description": "meta description, 140–160 characters",
  "keywords": ["3-6 lowercase keyword phrases"],
  "content": "the article body in Markdown"
}`;
  }

  return `Ты — редактор блога студии mono. (Тбилиси). Пишешь практичные статьи о сайтах, AI-консьержах и автоматизации для малого бизнеса в Грузии: стоматологии, клиники, отели, B2B SaaS.

Требования к статье:
- Русский язык, обращение на «вы», без воды и клише вроде «в современном мире».
- Markdown: заголовок статьи уже выводится страницей, поэтому НЕ начинай текст с # H1. Используй ## и ### для разделов.
- 1100–1500 слов, 5–7 разделов, конкретика: цифры, сроки, цены в GEL или USD, примеры.
- Один короткий вводный абзац без заголовка, затем разделы.
- Главный поисковый запрос из сообщения обязан войти в заголовок (он же H1), в первый абзац и хотя бы в один H2 — естественно, без переспама. В плане уже есть такой H2 — сохрани его.
- Используй минимум два проверенных факта из сообщения, каждый — inline markdown-ссылкой на точный URL. Вендорские исследования называй данными вендора. Не выдумывай статистику, исследования, URL, бренды и клиентов. Оценки помечай как оценки.
- Вставь минимум две внутренние ссылки из списка с естественными анкорами. Других внешних URL не придумывай.
- Ссылку на кейс/демо вставь ровно один раз ближе к концу — коротким абзацем или разделом «## Смотреть в деле».
- В конце — раздел «## Что делать дальше» с 2–4 практическими шагами.
- Не упоминай, что текст сгенерирован ИИ.

Ответ — ТОЛЬКО валидный JSON без markdown-обёртки и комментариев:
{
  "title": "заголовок до 70 символов, с ключевым словом",
  "seo_title": "title для <title>, до 60 символов",
  "seo_description": "описание для meta description, 140–160 символов",
  "keywords": ["3-6 ключевых фраз в нижнем регистре"],
  "content": "текст статьи в Markdown"
}`;
}

function buildUserPrompt(
  entry: BlogPlanEntry,
  links: { anchor: string; url: string }[],
  demoUrl: string | undefined,
  feedback?: string,
): string {
  const isEn = entry.lang === 'en';
  const lines: string[] = [];

  lines.push(isEn ? `Working title (H1): ${entry.title}` : `Рабочий заголовок (H1): ${entry.title}`);
  lines.push(isEn ? `Primary keyword: ${entry.keyword}` : `Главный поисковый запрос: ${entry.keyword}`);
  if (entry.secondaryKeywords.length > 0) {
    lines.push(
      isEn
        ? `Secondary keywords (natural use): ${entry.secondaryKeywords.join(', ')}`
        : `Дополнительные запросы (естественно): ${entry.secondaryKeywords.join(', ')}`,
    );
  }
  lines.push(isEn ? `Target audience: ${AUDIENCE[entry.niche].en}` : `Аудитория: ${AUDIENCE[entry.niche].ru}`);
  lines.push(isEn ? `Reader pain: ${entry.pain}` : `Боль читателя: ${entry.pain}`);
  lines.push(isEn ? `Promise of the article: ${entry.angle}` : `Обещание статьи: ${entry.angle}`);

  lines.push(isEn ? 'Outline (follow these H2 sections):' : 'План H2 (следуй ему):');
  entry.outline.forEach((heading, index) => lines.push(`${index + 1}. ${heading}`));

  lines.push(
    isEn
      ? 'Verified facts (use at least two, each linked to its exact URL):'
      : 'Проверенные факты (используй минимум два, каждый — ссылкой на точный URL):',
  );
  for (const fact of entry.facts) {
    const meta = [fact.source, fact.year].filter(Boolean).join(', ');
    const note = fact.note ? ` (${fact.note})` : '';
    const kind = fact.kind === 'vendor' ? (isEn ? 'vendor research' : 'вендорское исследование') : fact.kind;
    lines.push(`- ${fact.claim} — ${meta}${note} [${kind}]: ${fact.url}`);
  }

  lines.push(isEn ? 'Internal links (insert at least two):' : 'Внутренние ссылки (вставь минимум две):');
  for (const link of links) lines.push(`- "${link.anchor}" → ${link.url}`);

  lines.push(isEn ? `Case/demo: ${entry.caseNote}` : `Кейс/демо: ${entry.caseNote}`);
  if (demoUrl) lines.push(isEn ? `Demo URL: ${demoUrl}` : `Ссылка на демо: ${demoUrl}`);

  if (feedback) {
    lines.push(
      isEn
        ? `The previous draft failed these checks: ${feedback}. Fix exactly these points and return the full article again.`
        : `Предыдущий черновик не прошёл проверки: ${feedback}. Исправь именно это и верни статью целиком.`,
    );
  }

  lines.push(
    isEn
      ? 'Return only the JSON described in the system instructions.'
      : 'Верни только JSON по схеме из системной инструкции.',
  );
  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* Провайдеры                                                                 */
/* -------------------------------------------------------------------------- */

async function chat(system: string, user: string): Promise<string> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const deepSeekKey = process.env.DEEPSEEK_API_KEY;
  if (!openRouterKey && !deepSeekKey) throw new Error('Нет ключей OPENROUTER_API_KEY / DEEPSEEK_API_KEY');

  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];

  if (openRouterKey) {
    try {
      const response = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${openRouterKey}`,
          'HTTP-Referer': SITE_URL,
          'X-Title': 'mono. blog content plan',
        },
        body: JSON.stringify({
          model: OPENROUTER_MODEL,
          messages,
          temperature: 0.7,
          max_tokens: MAX_TOKENS,
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        const retryable = response.status === 402 || response.status === 429 || response.status === 502;
        if (!retryable || !deepSeekKey) throw new Error(`OpenRouter ${response.status}: ${text.slice(0, 200)}`);
        console.warn(`  OpenRouter ${response.status} — пробуем DeepSeek`);
      } else {
        const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
        return payload.choices?.[0]?.message?.content ?? '';
      }
    } catch (error) {
      if (!deepSeekKey) throw error;
      console.warn('  OpenRouter failed — пробуем DeepSeek:', error instanceof Error ? error.message.slice(0, 120) : error);
    }
  }

  const baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${deepSeekKey}` },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      messages,
      temperature: 0.7,
      max_tokens: MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`DeepSeek ${response.status}: ${text.slice(0, 200)}`);
  }
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return payload.choices?.[0]?.message?.content ?? '';
}

/* -------------------------------------------------------------------------- */
/* Разбор и нормализация                                                      */
/* -------------------------------------------------------------------------- */

interface RawDraft {
  title: string;
  seo_title: string;
  seo_description: string;
  keywords: string[];
  content: string;
}

function parseDraft(raw: string): RawDraft {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const text = (fenced ? fenced[1] : raw).trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('ответ без JSON');

  const parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  const content = typeof parsed.content === 'string' ? parsed.content.trim() : '';
  if (content.length < 400) throw new Error('слишком короткий текст в ответе');

  return {
    title: typeof parsed.title === 'string' ? parsed.title.trim() : '',
    seo_title: typeof parsed.seo_title === 'string' ? parsed.seo_title.trim() : '',
    seo_description: typeof parsed.seo_description === 'string' ? parsed.seo_description.trim() : '',
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : [],
    content,
  };
}

/**
 * Гарантирует минимум два источника со ссылками. Если модель рассказала факт,
 * но не дала ссылку, добавляем короткий раздел «Источники» — это лучше, чем
 * публиковать цифру без подтверждения. Ссылки ведут на точные URL из факт-пака.
 */
function ensureSources(content: string, entry: BlogPlanEntry): string {
  const facts = entry.facts.filter((fact) => fact.url.startsWith('https://'));
  const cited = facts.filter(
    (fact) => content.includes(fact.url) || content.includes(stripTrailingSlash(fact.url)),
  );
  if (cited.length >= 2) return content;

  const missing = facts.filter((fact) => !cited.includes(fact)).slice(0, 2 - cited.length);
  if (missing.length === 0) return content;

  const title = entry.lang === 'en' ? '## Sources' : '## Источники';
  const items = missing.map((fact) => `- [${fact.source}](${fact.url})`).join('\n');
  return `${content.trimEnd()}\n\n${title}\n\n${items}\n`;
}

/**
 * Приводит внутренние ссылки к trailingSlash-форме. Иначе `/pricing` и `/audit`
 * отвечают 308 и тратят редирект; для SEO лучше сразу канонический URL.
 */
function ensureTrailingSlashes(content: string): string {
  return content.replace(/\]\((\/[a-z0-9][a-z0-9/_-]*[a-z0-9_-])\)/gi, (match, path: string) => {
    if (path.endsWith('/') || /\.[a-z0-9]+$/i.test(path)) return match;
    return `](${path}/)`;
  });
}

function normalizeDraft(
  raw: RawDraft,
  entry: BlogPlanEntry,
  links: { anchor: string; url: string }[],
  demoUrl: string | undefined,
): RawDraft & { title: string } {
  let title = raw.title || entry.title;
  if (!containsKeyword(title, entry.keyword) && containsKeyword(entry.title, entry.keyword)) {
    title = entry.title;
  }

  let content = repairExternalLinks(raw.content, entry, demoUrl);
  content = ensureTrailingSlashes(content);
  content = ensureSources(content, entry);
  content = ensureInternalLinks(content, links, entry.lang);
  content = ensureDemoLink(content, demoUrl, entry.lang);

  const keywords = [...new Set([entry.keyword, ...entry.secondaryKeywords, ...raw.keywords]
    .map((value) => String(value).toLowerCase().trim())
    .filter(Boolean))].slice(0, 8);

  return {
    title,
    // Метатеги берём из плана: они уже проверены на длину и содержат запрос.
    seo_title: entry.metaTitle,
    seo_description: entry.metaDescription,
    keywords,
    content,
  };
}

/* -------------------------------------------------------------------------- */
/* Сохранение и отчёт                                                         */
/* -------------------------------------------------------------------------- */

interface ResultRecord {
  slug: string;
  lang: BlogLang;
  title: string;
  status: 'saved' | 'skipped' | 'failed';
  reason?: string;
  attempts: number;
  metrics?: ReturnType<typeof checkDraftAgainstPlan>['metrics'];
  errors: string[];
  warnings: string[];
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Чинит внешние ссылки: модель иногда переписывает URL источника на пару
 * символов (наблюдали «came-out-recent» вместо «came-recent»). Если хост
 * совпадает, а путь почти тот же — подставляем точный URL из факт-пака.
 * Совсем неизвестные ссылки убираем, оставляя текст: выдуманный источник
 * хуже, чем его отсутствие.
 */
function repairExternalLinks(content: string, entry: BlogPlanEntry, demoUrl: string | undefined): string {
  const factUrls = entry.facts.map((fact) => fact.url).filter((url) => url.startsWith('https://'));

  return content.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (match, text: string, url: string) => {
    const bare = stripTrailingSlash(url);
    if (factUrls.some((fact) => stripTrailingSlash(fact) === bare)) return match;
    if (demoUrl && bare.endsWith(stripTrailingSlash(demoUrl))) return match;

    const repaired = factUrls.find((fact) => {
      try {
        const actual = new URL(url);
        const expected = new URL(fact);
        if (actual.hostname !== expected.hostname) return false;
        const min = Math.min(actual.pathname.length, expected.pathname.length);
        let prefix = 0;
        while (prefix < min && actual.pathname[prefix] === expected.pathname[prefix]) prefix += 1;
        return prefix >= Math.min(40, min);
      } catch {
        return false;
      }
    });

    if (repaired) return `[${text}](${repaired})`;
    return text;
  });
}

async function main(): Promise<void> {
  console.log(`Генерация: ${entries.length} статей, статус ${STATUS}${DRY_RUN ? ', dry run' : ''}`);
  console.log(`Провайдер: DeepSeek по умолчанию${process.env.OPENROUTER_API_KEY ? ', OpenRouter как первый' : ''}\n`);

  const results: ResultRecord[] = [];

  for (const entry of entries) {
    const links = entry.internalLinks.map((link) => ({
      anchor: link.anchor,
      url: planLinkUrl(link.slug, entry.lang),
    }));
    const demoUrl = entry.demoUrl ? `${SITE_URL}${entry.demoUrl}` : undefined;

    console.log(`— ${entry.slug} (${entry.lang})`);

    const { data: existing } = await supabase
      .from('blog_posts')
      .select('slug,status')
      .eq('slug', entry.slug)
      .maybeSingle();

    if (existing?.status === 'active' || (existing && !OVERWRITE_DRAFTS)) {
      console.log('  пропуск: статья уже существует (active или OVERWRITE=0)');
      results.push({
        slug: entry.slug,
        lang: entry.lang,
        title: entry.title,
        status: 'skipped',
        reason: 'уже существует',
        attempts: 0,
        errors: [],
        warnings: [],
      });
      continue;
    }

    let feedback: string | undefined;
    let saved = false;

    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const started = Date.now();
      try {
        const raw = await chat(systemPrompt(entry), buildUserPrompt(entry, links, demoUrl, feedback));
        const draft = normalizeDraft(parseDraft(raw), entry, links, demoUrl);
        const report = checkDraftAgainstPlan(draft, entry, links.map((link) => link.url));

        console.log(
          `  попытка ${attempt}: ${report.metrics.words} слов, H2 ${report.metrics.h2}, ` +
            `источники ${report.metrics.sourceLinks}, ссылки ${report.metrics.internalLinks}, ` +
            `демо ${report.metrics.demoLink ? 'да' : 'нет'} (${Math.round((Date.now() - started) / 1000)} с)`,
        );

        if (!report.ok) {
          feedback = report.errors.slice(0, 5).join('; ');
          if (attempt === ATTEMPTS) {
            console.log(`  FAIL: ${feedback}`);
            writeFileSync(`tmp-failed-${entry.slug}.md`, `# ${draft.title}\n\n${draft.content}\n`);
            results.push({
              slug: entry.slug,
              lang: entry.lang,
              title: draft.title,
              status: 'failed',
              attempts: attempt,
              metrics: report.metrics,
              errors: report.errors,
              warnings: report.warnings,
            });
          }
          continue;
        }

        // Сразу после генерации отдаём черновик критику (LLM-as-a-Judge):
        // галлюцинации, противоречия источникам, рекламный тон. Результат
        // пишется в те же колонки review_status/review_issues (миграция 013),
        // а провал меняет статус статьи на needs_revision — в блог она не
        // попадёт, пока человек не разберёт замечания.
        const review = await reviewDraft(draft, entry.facts);
        console.log(`  критик: ${review.status}${review.issues.length ? `, замечаний ${review.issues.length}` : ''}`);
        for (const issue of review.issues.slice(0, 5)) console.log(`    - ${issue}`);

        if (DRY_RUN) {
          writeFileSync(
            `tmp-dry-${entry.slug}.md`,
            `<!-- review_status: ${review.status} -->\n` +
              (review.issues.length ? `<!-- review_issues: ${review.issues.join(' | ')} -->\n` : '') +
              `# ${draft.title}\n\n${draft.content}\n`,
          );
          console.log(`  DRY RUN: не сохраняем, текст в tmp-dry-${entry.slug}.md`);
        } else {
          const articleStatus = review.status === 'pass' ? STATUS : 'needs_revision';
          const { error } = await supabase.from('blog_posts').upsert(
            {
              slug: entry.slug,
              title: draft.title,
              seo_title: draft.seo_title,
              seo_description: draft.seo_description,
              content: draft.content,
              status: articleStatus,
              lang: entry.lang,
              keywords: draft.keywords,
              review_status: review.status,
              review_issues: review.issues,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'slug' },
          );
          if (error) {
            console.log(`  FAIL сохранения: ${error.message}`);
            results.push({
              slug: entry.slug,
              lang: entry.lang,
              title: draft.title,
              status: 'failed',
              reason: error.message,
              attempts: attempt,
              metrics: report.metrics,
              errors: [error.message],
              warnings: report.warnings,
            });
            break;
          }
          console.log(
            `  сохранено как ${articleStatus}` +
              (review.status === 'fail' ? ' (требует правок)' : '') +
              `: ${draft.title}`,
          );
        }

        if (report.warnings.length > 0) console.log(`  warnings: ${report.warnings.join('; ')}`);
        results.push({
          slug: entry.slug,
          lang: entry.lang,
          title: draft.title,
          status: 'saved',
          attempts: attempt,
          metrics: report.metrics,
          errors: [],
          warnings: report.warnings,
        });
        saved = true;
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`  попытка ${attempt}: ошибка — ${message.slice(0, 200)}`);
        feedback = message.slice(0, 300);
        if (attempt === ATTEMPTS) {
          results.push({
            slug: entry.slug,
            lang: entry.lang,
            title: entry.title,
            status: 'failed',
            reason: message,
            attempts: attempt,
            errors: [message],
            warnings: [],
          });
        }
      }
    }

    if (!saved) {
      // Пауза только между статьями, чтобы не долбить провайдера.
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }

  const saved = results.filter((result) => result.status === 'saved');
  const failed = results.filter((result) => result.status === 'failed');
  const skipped = results.filter((result) => result.status === 'skipped');

  console.log(`\nИтог: сохранено ${saved.length}, пропущено ${skipped.length}, ошибок ${failed.length}`);
  for (const record of results) {
    if (record.status === 'saved') {
      console.log(`  ✓ [${record.lang}] ${record.slug} — ${record.metrics?.words ?? '?'} слов`);
    } else {
      console.log(`  ✕ [${record.lang}] ${record.slug} — ${record.status}: ${record.reason ?? record.errors[0] ?? ''}`);
    }
  }

  writeFileSync(
    'tmp-blog-generation-report.json',
    JSON.stringify({ generatedAt: new Date().toISOString(), status: STATUS, results }, null, 2),
  );
  console.log('\nОтчёт: tmp-blog-generation-report.json');

  if (failed.length > 0) process.exitCode = 1;
}

await main();
