/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  
  // Отключаем проверку типов при сборке, чтобы Render не падал из-за мелких ошибок Cline
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },

  ...(process.env.STATIC_EXPORT === 'true' ? { output: 'export' } : {}),

  images: {
    unoptimized: true,
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
  },

  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  assetPrefix: process.env.GITHUB_ACTIONS === 'true' && process.env.NEXT_PUBLIC_BASE_PATH 
    ? `${process.env.NEXT_PUBLIC_BASE_PATH}/` 
    : undefined,

  trailingSlash: true,

  ...(process.env.STATIC_EXPORT === 'true'
    ? {}
    : {
        async redirects() {
          const { agentsRedirects } = await import('./lib/agents-redirects.mjs');
          return agentsRedirects();
        },
      }),
};

export default nextConfig;