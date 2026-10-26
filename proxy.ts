import { NextResponse, type NextRequest } from 'next/server';

import {
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_PARAM,
  normalizeReferralCodeOrNull,
} from '@/lib/affiliate';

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
 *
 * И реферальный трекинг партнёрской программы: `/?ref=CODE` ставит HttpOnly
 * cookie `mono_ref` на 30 дней. Cookie хранит только код (он и так публичен), а
 * не partner_id; существование партнёра проверяется при регистрации клиента в
 * /api/account/register. В статическом экспорте proxy отключён, поэтому там
 * трекинг не работает — но и серверной регистрации там нет.
 */
function applyReferralCookie(response: NextResponse, code: string | null): NextResponse {
  if (!code) return response;

  response.cookies.set({
    name: REFERRAL_COOKIE,
    value: code,
    maxAge: REFERRAL_COOKIE_MAX_AGE,
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    // На localhost (http) secure-cookie браузер бы не сохранил.
    secure: process.env.NODE_ENV === 'production',
  });

  return response;
}

function redirectPermanently(request: NextRequest, pathname: string, refCode: string | null) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return applyReferralCookie(NextResponse.redirect(url, 301), refCode);
}

export function proxy(request: NextRequest) {
  const refCode = normalizeReferralCodeOrNull(request.nextUrl.searchParams.get(REFERRAL_PARAM));

  if (request.nextUrl.searchParams.has('_rsc')) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (pathname === '/ru/agents' || pathname === '/ru/agents/' || pathname.startsWith('/ru/agents/')) {
    const rest = pathname.slice('/ru/agents'.length);
    return redirectPermanently(request, `/agents${rest || '/'}`, refCode);
  }

  if (pathname === '/en' || pathname === '/en/') {
    return redirectPermanently(request, '/en/agents/', refCode);
  }

  return applyReferralCookie(NextResponse.next(), refCode);
}

export const config = {
  // Не трогаем статику: чанки, картинки и favicon мимо proxy.
  matcher: ['/((?!_next/static|_next/image|favicon\\.svg).*)'],
};
