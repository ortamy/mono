import type { BlogDraft } from '@/lib/blog-types';

/**
 * Генератор черновиков для блога.
 *
 * Отдельный модуль, а не вызов `callLLM` из lib/widget-agent.ts: у виджета
 * жёсткий лимит 400 токенов на ответ (короткая реплика консьержа), а статье
 * нужно в разы больше. Здесь свой лимит и своя инструкция — виджетный промпт
 * про запись в клинику к блогy отношения не имеет.
 *
 * Провайдеры те же, что у виджета: OpenRouter, а при 402/502 — прямой DeepSeek.
 * Поэтому ключи берутся из тех же переменных окружения, что уже настроены на
 * Render: OPENROUTER_API_KEY / DEEPSEEK_API_KEY.
 */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODEL = process.env.BLOG_LLM_MODEL || 'deepseek/deepseek-chat';
/** Статья на 1200–1500 слов с запасом: обрезанный текст хуже, чем отказ. */
const BLOG_MAX_TOKENS = 2400;

const SYSTEM_PROMPT = `Ты — редактор блога студии mono. (Тбилиси). Пишешь практичные статьи о сайтах, AI-консьержах и автоматизации для малого бизнеса в Грузии: стоматологии, клиники, отели, рестораны, салоны.

Требования к статье:
- Русский язык, обращение на «вы», без воды и клише вроде «в современном мире».
- Markdown: заголовок статьи уже выводится страницей, поэтому НЕ начинай текст с # H1. Используй ## и ### для разделов.
- 900–1400 слов, 4–7 разделов, конкретика: цифры, сроки, цены в GEL или USD, примеры.
- Один короткий вводный абзац без заголовка, затем разделы.
- В конце — раздел «## Что делать дальше» с 2–4 практическими шагами.
- Не выдумывай статистику и исследования. Если нужна оценка — помечай её как оценку.
- Не упоминай, что текст сгенерирован ИИ.

Ответ — ТОЛЬКО валидный JSON без markdown-обёртки и комментариев:
{
  "title": "заголовок до 70 символов, с ключевым словом",
  "seo_title": "title для <title>, до 60 символов",
  "seo_description": "описание для meta description, 140–160 символов",
  "keywords": ["3-6 ключевых фраз в нижнем регистре"],
  "slug": "latin-slug-cherez-defis",
  "content": "текст статьи в Markdown"
}`;

export interface DraftInput {
  topic: string;
  audience?: string;
  keywords?: string[];
}

function userPrompt(input: DraftInput): string {
  const parts = [`Тема статьи: ${input.topic}`];
  if (input.audience) parts.push(`Аудитория: ${input.audience}`);
  if (input.keywords?.length) parts.push(`Желаемые ключевые слова: ${input.keywords.join(', ')}`);
  parts.push('Верни только JSON по схеме из системной инструкции.');
  return parts.join('\n');
}

/** Транслитерация для slug: кириллица → латиница, остальное — дефисы. */
const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya',
};

export function slugify(title: string): string {
  const latin = title
    .toLowerCase()
    .split('')
    .map((char) => TRANSLIT[char] ?? char)
    .join('');
  return latin
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Достаём JSON даже если модель обернула его в ```json … ``` или добавила текст. */
function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Модель вернула ответ без JSON');
  return JSON.parse(candidate.slice(start, end + 1));
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

/**
 * Meta description длиннее ~160 символов поисковик обрезает на середине слова.
 * Режем по границе слова, а не по символу: «…записи пациен…» выглядит как баг.
 */
function clampDescription(value: string, max = 160): string {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:.\-–—]+$/, '')}…`;
}

function normalize(parsed: unknown, input: DraftInput): BlogDraft {
  const obj = (parsed ?? {}) as Record<string, unknown>;
  const title = asString(obj.title) || input.topic;
  const content = asString(obj.content);
  if (content.length < 200) throw new Error('Модель вернула слишком короткий текст — попробуйте ещё раз');

  const rawKeywords = Array.isArray(obj.keywords) ? obj.keywords : [];
  const keywords = rawKeywords
    .map((value) => asString(value).toLowerCase())
    .filter(Boolean)
    .slice(0, 8);

  return {
    slug: slugify(asString(obj.slug) || title) || `post-${Date.now()}`,
    title,
    seo_title: asString(obj.seo_title) || title.slice(0, 60),
    seo_description: clampDescription(asString(obj.seo_description)),
    content,
    keywords: keywords.length > 0 ? keywords : (input.keywords ?? []).slice(0, 8),
  };
}

async function callOpenRouter(input: DraftInput, key: string): Promise<string> {
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      // OpenRouter просит идентифицировать приложение в заголовках.
      'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'https://mono-79im.onrender.com',
      'X-Title': 'mono. admin blog',
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(input) },
      ],
      temperature: 0.7,
      max_tokens: BLOG_MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`OpenRouter ${response.status}: ${text.slice(0, 200)}`);
    // 402/429 — повод попробовать резервный провайдер, остальное пробрасываем.
    (error as Error & { retryable?: boolean }).retryable = response.status === 402 || response.status === 502 || response.status === 429;
    throw error;
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return payload.choices?.[0]?.message?.content ?? '';
}

async function callDeepSeek(input: DraftInput, key: string): Promise<string> {
  const baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(input) },
      ],
      temperature: 0.7,
      max_tokens: BLOG_MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`DeepSeek ${response.status}: ${text.slice(0, 200)}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return payload.choices?.[0]?.message?.content ?? '';
}

/**
 * Сгенерировать черновик статьи. Бросает Error с понятным текстом, если
 * провайдеры недоступны или ответ не разобрался, — роут превратит это в 502.
 */
export async function draftBlogPost(input: DraftInput): Promise<BlogDraft> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const deepSeekKey = process.env.DEEPSEEK_API_KEY;

  if (!openRouterKey && !deepSeekKey) {
    throw new Error('Не настроен ни OPENROUTER_API_KEY, ни DEEPSEEK_API_KEY');
  }

  let lastError: unknown = null;

  if (openRouterKey) {
    try {
      return normalize(extractJson(await callOpenRouter(input, openRouterKey)), input);
    } catch (error) {
      lastError = error;
      const retryable = (error as { retryable?: boolean }).retryable;
      console.warn('[blog-ai] OpenRouter failed:', error instanceof Error ? error.message.slice(0, 200) : error);
      if (!retryable || !deepSeekKey) throw error;
    }
  }

  if (deepSeekKey) {
    try {
      return normalize(extractJson(await callDeepSeek(input, deepSeekKey)), input);
    } catch (error) {
      lastError = error;
      console.error('[blog-ai] DeepSeek failed:', error instanceof Error ? error.message.slice(0, 200) : error);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Не удалось сгенерировать статью');
}
