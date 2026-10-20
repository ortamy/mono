import type { MetadataRoute } from 'next';
import { CANONICAL_HOST, isGithubPagesMirror, siteUrl } from '@/lib/site';

// В статическом экспорте (output: 'export', см. scripts/build-static.mjs) Next
// требует явной директивы для роутов метаданных: без неё он считает robots.txt
// динамическим и валит сборку на этапе «Collecting page data». Для серверной
// сборки это no-op — robots.txt и так отдаётся статически.
export const dynamic = 'force-static';

/**
 * robots.txt. Канон всегда Render. Зеркало GitHub Pages закрыто целиком:
 * иначе Яндекс и Google индексируют два хоста с одним контентом.
 *
 * /agentos — внутренний дашборд, он закрыт от индексации.
 */
export default function robots(): MetadataRoute.Robots {
  if (isGithubPagesMirror(siteUrl)) {
    return {
      rules: [{ userAgent: '*', disallow: '/' }],
      host: CANONICAL_HOST,
    };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/agentos', '/api/'],
      },
    ],
    sitemap: `${CANONICAL_HOST}/sitemap.xml`,
    host: CANONICAL_HOST,
  };
}
