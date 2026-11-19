import type { MetadataRoute } from 'next';
import { CANONICAL_HOST } from '@/lib/site';

// В статическом экспорте (output: 'export', см. scripts/build-static.mjs) Next
// требует явной директивы для роутов метаданных: без неё он считает robots.txt
// динамическим и валит сборку на этапе «Collecting page data». Для серверной
// сборки это no-op — robots.txt и так отдаётся статически.
export const dynamic = 'force-static';

/**
 * robots.txt. Единственный индексный хост — Render.
 *
 * Публичные страницы открыты всем, включая AI-краулеров: без явного allow
 * answer engine не читает сайт, и он не попадает в ответы ChatGPT, Perplexity
 * и Claude. Кроме четырёх обязательных ботов разрешаем OAI-SearchBot и
 * Google-Extended — они тоже формируют AI-выдачу.
 *
 * /agentos — внутренний дашборд, /admin — панель управления. Оба закрыты от
 * индексации: даже если на них где-то останется ссылка, поисковик не должен
 * притащить внутренние экраны в выдачу. У /admin дополнительно стоит
 * X-Robots-Tag в next.config.mjs — robots.txt запрещает обход, но не мешает
 * проиндексировать страницу, если ссылка уже известна.
 *
 * /docs — публичная документация и обычный индексируемый раздел: API, AEO и
 * B2A/x402 нужны клиентам и разработчикам из поиска. Внутренняя документация
 * команды живёт в /admin/docs и закрыта вместе с админкой. AI-краулерам
 * служебные разделы закрыты тем же списком.
 */
const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'ClaudeBot',
  'Google-Extended',
] as const;

/** Один список для всех правил: внутренние экраны закрыты везде одинаково. */
const DISALLOW = ['/agentos', '/admin', '/api/', '/status/demo'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: '/', disallow: DISALLOW })),
      {
        userAgent: '*',
        allow: '/',
        disallow: DISALLOW,
      },
    ],
    sitemap: `${CANONICAL_HOST}/sitemap.xml`,
    host: CANONICAL_HOST,
  };
}
