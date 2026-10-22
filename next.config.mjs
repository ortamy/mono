import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isGithubActions = process.env.GITHUB_ACTIONS === 'true';
const basePath = process.env.NEXT_PUBLIC_BASE_PATH;
const isStaticExport = process.env.STATIC_EXPORT === 'true';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  ...(isStaticExport ? { output: 'export' } : {}),

  // Оптимизация изображений отключена: на экспорте не работала, в серверном
  // режиме оставляем как есть до отдельного решения.
  images: {
    unoptimized: true,
    // Внутри превью кейсов на /design стоят фото с Unsplash — разрешаем хост.
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
  },

  // Префикс путей для публикации в под-каталоге GitHub Pages (например /mono)
  basePath: basePath || undefined,
  assetPrefix: isGithubActions && basePath ? `${basePath}/` : undefined,

  // Генерировать about/index.html вместо about.html — надёжнее для GitHub Pages
  trailingSlash: true,

  // Redirects требуют Node-сервер. Next.js с output: 'export' их не поддерживает
  // и валит `npm run build:static` ещё до сборки страниц — из-за этого GitHub Pages
  // остаётся на последней удачной статике, хотя main уже уехал. На Render/Vercel
  // обычный `next build` редиректы оставляет: /ru/agents → /agents, /en → /en/agents.
  ...(isStaticExport
    ? {}
    : {
        async redirects() {
          const { agentsRedirects } = await import('./lib/agents-redirects.mjs');
          return agentsRedirects();
        },
      }),

  webpack: (config) => {
    // es-toolkit is a transitive dependency of recharts. Point compat aliases
    // to top-level es-toolkit where available; fallback to recharts/node_modules.
    config.resolve.alias['es-toolkit/compat'] = path.resolve(__dirname, 'node_modules', 'es-toolkit');
    return config;
  },
};

export default nextConfig;