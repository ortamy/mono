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
 * /agentos — внутренний дашборд, /admin — панель управления, /docs — внутренняя
 * документация. Все три закрыты от индексации: даже если на них где-то
 * останется ссылка, поисковик не должен притащить внутренние экраны в выдачу.
 * У /admin и /docs дополнительно стоит X-Robots-Tag в next.config.mjs —
 * robots.txt запрещает обход, но не мешает проиндексировать страницу, если
 * ссылка уже известна.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/agentos', '/admin', '/docs', '/api/'],
      },
    ],
    sitemap: `${CANONICAL_HOST}/sitemap.xml`,
    host: CANONICAL_HOST,
  };
}
