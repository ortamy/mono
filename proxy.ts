import { NextResponse, type NextRequest } from 'next/server';

/**
 * Defensive-guard от цикла редиректов (ERR_TOO_MANY_REDIRECTS) при
 * trailingSlash: true (см. next.config.mjs).
 *
 * При trailingSlash: true Next сам отдаёт 308-редирект `/X` → `/X/`. Если в
 * цепочку попадает RSC-запрос клиентской навигации (prefetch со знаком `_rsc`
 * в query), в отдельных сборках/браузерах редирект зацикливается и Chrome
 * падает с ERR_TOO_MANY_REDIRECTS. Пропускаем такие запросы напрямую,
 * минуя нормализацию trailing slash и любые условные редиректы.
 *
 * В Next.js 16 конвенция `middleware` устарела — файл называется proxy.ts,
 * а функция экспортируется как `proxy`. В статическом экспорте (GitHub Pages,
 * output: 'export') proxy отключён, поэтому защита действует только на
 * серверном рантайме (npm start на Vercel/Render/Railway и локально).
 *
 * Здесь же 301 для локали агентов: `/ru/agents` → `/agents`, `/en` → `/en/agents`.
 * Сам `/en/agents` не редиректим — это живая страница, иначе получится петля.
 */
function redirectPermanently(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url, 301);
}

export function proxy(request: NextRequest) {
  if (request.nextUrl.searchParams.has('_rsc')) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (pathname === '/ru/agents' || pathname === '/ru/agents/' || pathname.startsWith('/ru/agents/')) {
    const rest = pathname.slice('/ru/agents'.length);
    return redirectPermanently(request, `/agents${rest || '/'}`);
  }

  if (pathname === '/en' || pathname === '/en/') {
    return redirectPermanently(request, '/en/agents/');
  }

  return NextResponse.next();
}

export const config = {
  // Не трогаем статику: чанки, картинки и favicon мимо proxy.
  matcher: ['/((?!_next/static|_next/image|favicon\\.svg).*)'],
};
