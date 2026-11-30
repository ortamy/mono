/**
 * Заголовки безопасности для серверного рантайма (Render/Fly.io/Vercel/Railway).
 *
 * Почему здесь, а не в proxy.ts: proxy отвечает только за редиректы локалей, а
 * заголовки нужны на всех ответах. `output: 'export'` (GitHub Pages) не умеет
 * headers() — Next валит сборку предупреждением, поэтому блок добавляется
 * только для серверной сборки.
 *
 * CSP сознательно мягкая (`'unsafe-inline'` в script-src): Next инлайнит
 * bootstrap-скрипты и данные гидрации, а Яндекс.Метрика вставляет инлайн-код.
 * Без nonce строгий CSP сломал бы страницу, поэтому это первый шаг — снимает
 * XSS-риски от внешних скриптов (object-src, base-uri, чужие домены), а
 * `'unsafe-inline'` остаётся следующим пунктом для nonce-миграции.
 */
// В dev React собирает стек через eval; без 'unsafe-eval' гидрация падает и
// кнопки/виджет выглядят «мёртвыми». В production этот флаг не попадает.
const isDev = process.env.NODE_ENV === 'development';
const scriptSrc = isDev
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://mc.yandex.ru https://yandex.ru"
  : "script-src 'self' 'unsafe-inline' https://mc.yandex.ru https://yandex.ru";

const contentSecurityPolicy = [
  "default-src 'self'",
  scriptSrc,
  // Google Fonts: Inter/DM Mono/JetBrains Mono подключены через @import в
  // globals.css. Без этих двух источников браузер блокировал CSS и шрифты, и
  // сайт падал на Arial-fallback (P1 из аудита).
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  // wss://api.vapi.ai — голосовой агент Vapi подключается из браузера
  // (тест-звонки/Web SDK). Без этого источник блокируется CSP, и кнопка
  // звонка молча не работает.
  "connect-src 'self' https://mc.yandex.ru https://yandex.ru wss://mc.yandex.ru wss://api.vapi.ai",
  "frame-src 'self' https://yandex.ru",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const securityHeaders = [
  // Браузер не должен угадывать MIME: иначе JSON-ответ можно исполнить как HTML.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Не отдаём полный URL (с query) сторонним сайтам.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Кликджекинг: страницы mono. не предназначены для чужих iframe.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  // Микрофон нужен голосовому вводу в демо-консьерже и виджете; камера,
  // геолокация и платежи по-прежнему не используются.
  //
  // `tools=(self)` — Permissions Policy для WebMCP (document.modelContext):
  // дефолт и так `self`, но перечисляем явно, чтобы будущая правка заголовка
  // не выключила инструменты молча. Кросс-оригинные iframe (`allow="tools"`)
  // не открываем: инструменты работают только на нашем origin.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(), payment=(), tools=(self)' },
  // HSTS только на сервере: статический экспорт заголовки не отдаёт.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Проверка типов вынесена из `next build` в CI (`npm run typecheck` в
  // `.github/workflows/ci.yml`). Причина — время: на 2-ядерном раннере tsc
  // внутри build занимал ~6,7 минуты поверх 7,3 минуты webpack (лог CI).
  // Ограничение осознанное: локальный `npm run build` типы НЕ проверяет, перед
  // пушем запускайте `npm run typecheck` (в CI этот шаг обязателен и падает
  // раньше сборки).
  typescript: { ignoreBuildErrors: true },

  // `output: 'standalone'` нужен только контейнерной сборке (Fly.io/Docker):
  // Dockerfile запускает `.next/standalone/server.js`, а Render продолжает
  // работать через `next start` — с standalone этот запуск не поддерживается.
  // Флаг ставится env `NEXT_OUTPUT=standalone` в Dockerfile, а не жёстко,
  // чтобы не сломать текущий прод до переезда.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),

  // Статический экспорт важнее: `npm run build:static` выставляет
  // STATIC_EXPORT=true и должен получить `output: 'export'`, а не standalone.
  ...(process.env.STATIC_EXPORT === 'true' ? { output: 'export' } : {}),

  images: {
    unoptimized: true,
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
  },

  /**
   * Bazaar-расширение платного аудита.
   *
   * `withX402` из @x402/next подгружает `@x402/extensions/bazaar` динамическим
   * `import()` с `webpackIgnore: true` — файловый трейсер Next такой импорт в
   * standalone-образ может не увидеть. Ошибка импорта не фатальна (SDK ловит и
   * логирует), но тогда не работает валидация route-схемы, поэтому явно
   * включаем пакет в трассировку для платного роута.
   */
  outputFileTracingIncludes: {
    '/api/ai-search/audit/paid': ['./node_modules/@x402/extensions/**/*'],
  },

  /**
   * Playwright бандлить нельзя.
   *
   * Пакеты тянут бинарники (chromium, ffmpeg) и читают их с диска по путям
   * внутри `node_modules`: webpack заворачивает `require` в свою обёртку, и
   * браузер не запускается с «Executable doesn't exist». `serverExternalPackages`
   * оставляет их снаружи бандла, как `require('playwright')` из Node.
   *
   * Модуль подключается динамически (`await import('playwright')`) только в
   * `lib/outreach/visual/capture.ts`, поэтому обычная сборка, тесты и роуты без
   * визуального аудита этот пакет не грузят вовсе.
   */
  serverExternalPackages: ['playwright', 'playwright-core'],

  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  assetPrefix: process.env.GITHUB_ACTIONS === 'true' && process.env.NEXT_PUBLIC_BASE_PATH
    ? `${process.env.NEXT_PUBLIC_BASE_PATH}/`
    : undefined,

  trailingSlash: true,

  ...(process.env.STATIC_EXPORT === 'true'
    ? {}
    : {
        async headers() {
          return [
            {
              // Отдельное правило только для админки. robots.ts закрывает её
              // для обхода, но запрет в robots.txt не мешает проиндексировать
              // уже известный URL, а metadata.noindex есть лишь в HTML — её не
              // видно на RSC/JSON-ответах. Заголовок получают все варианты
              // ответа, включая /admin (правило `:path*` матчит и его самого).
              // Публичная документация /docs сюда не входит: раздел открыт
              // гостю и должен индексироваться.
              source: '/admin/:path*',
              headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
            },
            {
              // Виджет (public/widget.js) встраивается на чужие домены через
              // <script src>. nosniff и CSP ему не мешают, а вот X-Frame-Options
              // к статике применять незачем — оставляем общий набор для страниц.
              source: '/((?!_next/static|_next/image|icon\\.svg).*)',
              headers: securityHeaders,
            },
          ];
        },
        async redirects() {
          // Один импорт на все постоянные редиректы: агенты, снятые направления,
          // сегментные хабы (/system, /product → /for-small-business), снятая
          // заглушка /mid-market/agentic-system → /agent-os и реструктуризация
          // URL 2026-11-05 (/mid-market/* → плоские продуктовые адреса,
          // /lead-gen → /ai-search, /solutions → /for-small-business). Шаг 7
          // (каталог на отдельной странице) добавил сюда /marketplace → /agents:
          // голые /agents и /en/agents — настоящие роуты, а не редиректы.
          // Файл .mjs, потому что Node в CI не грузит TypeScript из конфига.
          const {
            agentsRedirects,
            midMarketAgenticRedirects,
            solutionsRedirects,
            positioningRedirects,
          } = await import('./lib/agents-redirects.mjs');
          return [
            // Реструктуризация 2026-11-05 идёт первой: у неё самые длинные и
            // специфичные source-шаблоны (/mid-market/growth-ai-team, /agents/:path*),
            // и правило, объявленное раньше, выигрывает матч.
            ...positioningRedirects(),
            ...agentsRedirects(),
            // /mid-market/agentic-system — бывший пункт «Агентная система»
            // среднего бизнеса. Страница-плашка снята, продукт продаётся как
            // Agent OS в колонке «Средний бизнес», поэтому старый адрес отдаёт
            // 301 на живой лендинг (EN-двойник — на /en/agent-os/).
            ...midMarketAgenticRedirects(),
            // Лендинги, слитые в хаб решений: /system, /en/system и /product
            // отдают 301 на /for-small-business (EN — на /en/for-small-business).
            // Статический экспорт этот блок не соберёт, поэтому там работают
            // заглушки app/system, app/en/system и app/product с meta refresh +
            // noindex.
            ...solutionsRedirects(),
            // Демо-стоматология переехала на отдельную страницу
            // /demo/dental-house: старые ссылки из кейсов, закладок и внешних
            // источников не должны отдавать 404. Оба варианта нужны из-за
            // trailingSlash: канонический путь со слэшем, и source без слэша
            // не матчит /demo/dentist/.
            { source: '/demo/dentist', destination: '/demo/dental-house', permanent: true },
            { source: '/demo/dentist/', destination: '/demo/dental-house/', permanent: true },
            // Английской регистрации нет: CTA /en/pricing и /en/concierge ведут
            // на русский /register, а прямой /en/register отдавал 404 (P1 из
            // аудита). Редирект честнее 404: форма одна, кабинет один.
            // Оба варианта нужны из-за trailingSlash: сайт канонизирует путь
            // со слэшем, и source без слэша не матчит /en/register/.
            { source: '/en/register', destination: '/register', permanent: false },
            { source: '/en/register/', destination: '/register/', permanent: false },
          ];
        },
        /**
         * Подтверждение домена для BlockBee: путь `/.well-known/...` нельзя
         * объявить папкой в `app/` (точка в имени), а `public/` на разных
         * хостингах отдаёт такие файлы по-разному. Rewrite отдаёт его роутом
         * `/api/verify/blockbee`, и `trailingSlash` не добавляет слэш: rewrite
         * срабатывает до нормализации пути.
         */
        async rewrites() {
          return [
            {
              source: '/.well-known/blockbee-verification.txt',
              destination: '/api/verify/blockbee',
            },
          ];
        },
      }),
};

export default nextConfig;
