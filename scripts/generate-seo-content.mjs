#!/usr/bin/env node
/**
 * Генерация английских SEO-статей и публикация их в Supabase.
 *
 * Скрипт ходит в админский API, а не в базу напрямую: так он проверяет тот же
 * путь, которым пользуется человек в /admin/blog (валидация zod, проверка
 * сессии, revalidatePath после сохранения). Если API сломан — скрипт падает,
 * и это видно до того, как статья «молча» окажется в базе с неверными полями.
 *
 * Запуск:
 *   1) поднять сервер:            npm run dev -- -p 3210
 *   2) прогнать:                  node scripts/generate-seo-content.mjs
 *   опции:
 *     BASE_URL=http://127.0.0.1:3210   адрес сервера
 *     STATUS=draft                     сохранить черновиками (по умолчанию active)
 *     ONLY=1                           сгенерировать только первую тему
 *     DRY_RUN=1                        сгенерировать и показать, но не сохранять
 *
 * Логин и пароль берутся из ADMIN_LOGIN / ADMIN_PASSWORD (.env.local тоже
 * читается) — в командной строке они не нужны.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Контент-план английского блога для западного рынка.
 *
 * Порядок = воронка: сначала боль (пропущенные звонки), потом сравнение с тем,
 * что у клиники уже есть, потом цена и доверие. slug зафиксирован: повторный
 * запуск обновляет те же записи (upsert по slug), а не плодит дубли. Для SEO
 * это важно — URL не должен меняться от прогона к прогону.
 */
const TOPICS = [
  // 1–3: опубликованы 27.10.2026
  {
    slug: 'missed-calls-dental-clinic-ai-receptionist',
    topic: 'How dental clinics lose $10,000/month on missed calls (and how AI fixes it)',
    audience: 'dental clinic owners and practice managers in the US and UK',
    keywords: ['missed calls dental clinic', 'ai receptionist dental', 'dental practice revenue'],
  },
  {
    slug: 'ai-concierge-saas-vs-chatbot',
    topic: 'Why your SaaS needs an AI concierge, not just a chatbot',
    audience: 'SaaS founders and heads of growth',
    keywords: ['ai concierge saas', 'chatbot vs ai concierge', 'saas lead qualification'],
  },
  {
    slug: 'direct-bookings-vs-booking-com-hotel-commission-ai',
    topic: 'Direct bookings vs Booking.com: how hotels in 2026 cut commissions with AI',
    audience: 'boutique hotel owners and revenue managers',
    keywords: ['direct bookings vs booking.com', 'hotel commission ai', 'hotel booking automation'],
  },
  // 4: низ воронки. Читатель уже согласен, что теряет лиды, и сравнивает цену.
  {
    slug: 'ai-concierge-cost-2026',
    topic: 'How much does an AI concierge cost in 2026? Real numbers for clinics, hotels and SaaS',
    audience: 'owners and operations managers comparing vendors before a purchase',
    keywords: [
      'ai concierge cost',
      'how much does an ai receptionist cost',
      'ai chat widget pricing',
      'ai concierge pricing',
    ],
  },
  // 5: возражение «у нас уже есть автоответчик / колл-центр».
  {
    slug: 'ai-receptionist-vs-answering-service',
    topic: 'AI receptionist vs answering service vs voicemail: what actually books the appointment',
    audience: 'clinic managers in the US and UK already paying for phone coverage',
    keywords: [
      'ai receptionist vs answering service',
      'virtual receptionist cost',
      'after hours answering service',
    ],
  },
  // 6: главный страх перед покупкой — «бот наговорит лишнего». Доверие, а не трафик.
  {
    slug: 'ai-concierge-guardrails-clinics-hotels',
    topic: 'What an AI concierge must never say: guardrails and compliance for clinics and hotels',
    audience: 'clinic and hotel managers evaluating AI, plus their IT and compliance leads',
    keywords: [
      'ai chatbot compliance',
      'ai concierge guardrails',
      'hipaa chatbot',
      'ai receptionist privacy',
    ],
  },
];

function loadEnvFile() {
  const file = join(root, '.env.local');
  if (!existsSync(file)) return {};
  const env = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim();
  }
  return env;
}

const fileEnv = loadEnvFile();
const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:3210').replace(/\/$/, '');
const login = process.env.ADMIN_LOGIN || fileEnv.ADMIN_LOGIN;
const password = process.env.ADMIN_PASSWORD || fileEnv.ADMIN_PASSWORD;
const status = process.env.STATUS === 'draft' ? 'draft' : 'active';
/**
 * ONLY — какие темы генерировать, по номеру в TOPICS. Принимает и одно число,
 * и список: `ONLY=4,5,6`. Пусто — все темы (осторожно: старые статьи будут
 * перезаписаны новым текстом).
 */
const only = (process.env.ONLY || '')
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isInteger(value) && value > 0);
const dryRun = process.env.DRY_RUN === '1';

if (!login || !password) {
  console.error('Нет ADMIN_LOGIN / ADMIN_PASSWORD ни в окружении, ни в .env.local');
  process.exit(1);
}

/** fetch с печенью админки: Node не хранит её сам. */
let cookie = '';

async function api(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(init.headers || {}),
    },
  });

  const setCookie = response.headers.getSetCookie?.() ?? [];
  for (const raw of setCookie) {
    const token = raw.match(/admin_token=[^;]+/);
    if (token) cookie = token[0];
  }

  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Не-JSON (обычно HTML ошибки прокси) — покажем как есть в сообщении.
  }

  if (!response.ok) {
    const message = json?.error || text.slice(0, 300) || `HTTP ${response.status}`;
    throw new Error(`${path} → ${response.status}: ${message}`);
  }
  return json;
}

async function main() {
  console.log(`Сервер: ${baseUrl}`);
  console.log(`Статус сохраняемых статей: ${status}${dryRun ? ' (dry run, сохранять не будем)' : ''}`);

  await api('/api/admin/login/', {
    method: 'POST',
    body: JSON.stringify({ login, password }),
  });
  console.log('Вход в админку: ok\n');

  const selected = TOPICS.map((item, index) => ({ ...item, index })).filter(
    (item) => only.length === 0 || only.includes(item.index + 1),
  );

  const saved = [];

  for (const item of selected) {
    console.log(`— ${item.topic}`);
    const started = Date.now();
    const { draft } = await api('/api/admin/blog/generate/', {
      method: 'POST',
      body: JSON.stringify({ topic: item.topic, audience: item.audience, keywords: item.keywords, lang: 'en' }),
    });
    const words = draft.content.trim().split(/\s+/).length;
    console.log(`  черновик: ${words} слов, slug=${draft.slug} (${Math.round((Date.now() - started) / 1000)} с)`);

    if (dryRun) {
      console.log(`  seo_title: ${draft.seo_title}`);
      console.log(`  seo_description: ${draft.seo_description}`);
      continue;
    }

    const { post } = await api('/api/admin/blog/', {
      method: 'POST',
      body: JSON.stringify({
        // slug из TOPICS, а не из ответа модели: адрес статьи — контракт с
        // поисковиком и внешними ссылками, его нельзя менять каждый прогон.
        slug: item.slug,
        title: draft.title,
        seo_title: draft.seo_title,
        seo_description: draft.seo_description,
        content: draft.content,
        status,
        lang: 'en',
        keywords: draft.keywords,
      }),
    });

    saved.push(post);
    console.log(`  сохранено: /en/blog/${post.slug}/ [${post.status}] ${post.lang}`);
  }

  if (saved.length > 0) {
    console.log('\nИтог:');
    for (const post of saved) {
      console.log(`  • ${post.title}`);
      console.log(`    /en/blog/${post.slug}/  (${post.status})`);
    }
  }
}

main().catch((error) => {
  console.error('\nОшибка:', error.message);
  process.exit(1);
});
