import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

import {
  REFERRAL_COOKIE,
  REFERRAL_COOKIE_MAX_AGE,
  REFERRAL_PARAM,
  normalizeReferralCodeOrNull,
} from '@/lib/affiliate';
import { ADMIN_COOKIE_NAME, readAdminToken } from '@/lib/admin/auth';
import { pageViewFor, recordPageView } from '@/lib/site-analytics';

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
 * Здесь же 301 для локали агентов: `/ru/agents` → `/agents`. Корень `/en` не
 * редиректим: это самостоятельная английская главная (app/en/page.tsx), а не
 * алиас лендинга агентов.
 *
 * И реферальный трекинг партнёрской программы: `/?ref=CODE` ставит HttpOnly
 * cookie `mono_ref` на 30 дней. Cookie хранит только код (он и так публичен), а
 * не partner_id; существование партнёра проверяется при регистрации клиента в
 * /api/account/register. В статическом экспорте proxy отключён, поэтому там
 * трекинг не работает — но и серверной регистрации там нет.
 *
 * Ещё здесь закрыт раздел /admin. Клиентского AdminGate недостаточно: он
 * показывает заглушку и только потом спрашивает /api/admin/session, а server
 * components под ним (например, «Обучение» и «Документация» с markdown)
 * уже попали бы в HTML и RSC-payload. Проверка на входе не даёт запросу дойти
 * до рендера страницы. `/admin/login` остаётся открытым — иначе до формы входа
 * было бы не добраться. Старый `/docs` отдаёт 301 на `/admin/docs`.
 *
 * Кука admin_token подписана HMAC (lib/admin/auth.ts) и HttpOnly: браузер не
 * может нарисовать себе сессию, а смена ADMIN_PASSWORD инвалидирует старые
 * токены. `node:crypto` тут доступен, потому что в Next 16 proxy всегда
 * работает на Node.js runtime (`runtime` в proxy объявлять нельзя). В
 * статическом экспорте (output: 'export') файл компилируется, но платформа его
 * не исполняет — на GitHub Pages /admin по-прежнему прикрыт только клиентским
 * AdminGate, серверных данных там и нет.
 *
 * И счётчик просмотров страниц: единственный вызов `queuePageView` на выходе
 * функции. Он пишет в `site_analytics` (миграция 059) через event.waitUntil,
 * поэтому ответ не задерживает. В статическом экспорте proxy не исполняется —
 * счётчика там нет, и витрине GitHub Pages он не нужен.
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

const ADMIN_LOGIN_PATH = '/admin/login';

/** Заголовок с локалью документа: его читает корневой layout для <html lang>. */
const LANG_HEADER = 'x-mono-lang';

/**
 * Локаль по URL. EN и KA — реальные префиксы, всё остальное (включая админку,
 * кабинет и страницы кейсов) — русскоязычная часть сайта. /enterprise — это
 * русская версия лендинга; английская живёт под /en/enterprise, поэтому
 * префикс /en уже однозначно задаёт язык.
 */
function documentLang(pathname: string): 'ru' | 'en' | 'ka' {
  if (pathname === '/en' || pathname.startsWith('/en/')) return 'en';
  if (pathname === '/ka' || pathname.startsWith('/ka/')) return 'ka';
  return 'ru';
}

/**
 * next() с проброшенной локалью: заголовки request-а видны серверным
 * компонентам, поэтому root layout может отдать корректный `<html lang>`
 * уже в первом HTML-ответе, а не после клиентского скрипта.
 */
function nextWithLang(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.set(LANG_HEADER, documentLang(request.nextUrl.pathname));
  return NextResponse.next({ request: { headers } });
}

/** Адрес внутри админки: `/admin`, `/admin/`, `/admin/leads/`. */
function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

/**
 * Старый адрес документации. Сама документация теперь живёт в админке
 * (`/admin/docs`), а `/docs` нужен только для 301 — закладок и внешних ссылок.
 */
function isDocsPath(pathname: string): boolean {
  return pathname === '/docs' || pathname.startsWith('/docs/');
}

/**
 * `/admin/login` и его подпути — единственная публичная часть админки.
 * Сравниваем без хвостового слэша: при trailingSlash: true матчер отдаёт
 * `/admin/login/`, и точное сравнение с `/admin/login` не сработало бы.
 */
function isAdminLoginPath(pathname: string): boolean {
  const normalized = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return normalized === ADMIN_LOGIN_PATH || normalized.startsWith(`${ADMIN_LOGIN_PATH}/`);
}

/**
 * Куда вернуть администратора после входа. Берём `next` из query, но только
 * если это адрес внутри /admin или /docs (старый адрес документации тоже
 * ведём на новый). Иначе получаются дыры:
 *   - `?next=https://evil.example` — открытый редирект: форма входа выглядит
 *     «своей», а уводит на чужой домен;
 *   - `?next=//evil.example` — браузер считает `//` protocol-relative URL;
 *   - `?next=/admin\evil` — часть браузеров трактует `\` как `/`.
 * Плюс `next=/admin/login` вернул бы вошедшего на форму, а форма снова
 * отправила бы его сюда — бесконечный цикл. Поэтому проверяем путь без query.
 */
function resolveAdminNext(request: NextRequest): string {
  const raw = request.nextUrl.searchParams.get('next');
  if (!raw || raw.includes('//') || raw.includes('\\')) return '/admin';

  const path = raw.split(/[?#]/, 1)[0];
  if (!isAdminPath(path) && !isDocsPath(path)) return '/admin';
  if (isAdminLoginPath(path)) return '/admin';

  // Старый адрес документации: после входа ведём сразу на новый маршрут,
  // чтобы не делать лишний редирект через /docs.
  if (isDocsPath(path)) return '/admin/docs/';

  return raw;
}

/**
 * URL для редиректа, собранный вручную.
 *
 * `request.nextUrl.clone()` для этого не годится: NextURL запоминает флаг
 * trailingSlash ИСХОДНОГО запроса и при форматировании применяет его к новому
 * pathname. Из-за этого `pathname = '/admin/login'` на запросе `/admin/leads/`
 * превращается в `/admin/login/`, а на запросе `/admin` — наоборот, слэш
 * снимается. Получаются разные URL на один и тот же редирект, а при неудачном
 * сочетании ещё и лишний хоп через 308. Обычный URL ничего не дорисовывает;
 * basePath подставляем сами, потому что request.nextUrl.pathname его уже не
 * содержит.
 */
function adminRedirectUrl(request: NextRequest, pathname: string, search: string): URL {
  return new URL(`${request.nextUrl.basePath}${pathname}${search}`, request.nextUrl.origin);
}

/**
 * Без сессии — на форму входа с возвратом на исходный адрес.
 *
 * Статус 307, а не 301: 301 браузер запоминает навсегда, и после успешного
 * входа пользователь всё равно уезжал бы на форму при каждом заходе в /admin.
 * 307 сохраняет и метод, и тело запроса — это честнее для POST-попыток,
 * которые тоже могут прийти на страницу.
 */
function redirectToAdminLogin(request: NextRequest, refCode: string | null): NextResponse {
  const from = `${request.nextUrl.pathname}${request.nextUrl.search}`;

  // encodeURIComponent, а не простая склейка: в next попадает query исходного
  // запроса (/admin/leads/?tab=2&page=3). Без кодирования `&page=3` стал бы
  // отдельным параметром самой формы, и после входа пользователь оказался бы
  // не в том разделе. Query с `?` внутри значения ломает разбор так же.
  const url = adminRedirectUrl(request, ADMIN_LOGIN_PATH, `?next=${encodeURIComponent(from)}`);

  return applyReferralCookie(NextResponse.redirect(url, 307), refCode);
}

/** Вошедшего администратора уводим с формы входа в панель. */
function redirectToAdminPanel(request: NextRequest, target: string, refCode: string | null): NextResponse {
  const queryIndex = target.indexOf('?');
  const pathname = queryIndex === -1 ? target : target.slice(0, queryIndex);
  const search = queryIndex === -1 ? '' : target.slice(queryIndex);

  const url = adminRedirectUrl(request, pathname, search);

  return applyReferralCookie(NextResponse.redirect(url, 307), refCode);
}

/**
 * Учёт просмотра страницы — без внешних счётчиков и без задержки ответа.
 *
 * `event.waitUntil` забирает INSERT в фон, который Next дожимает уже после
 * отправки ответа: на TTFB это не влияет, а запись не теряется (на Node-рантайме
 * Next собирает такие промисы через getWaitUntilPromiseFromEvent). Решение
 * «считать ли» принимает `pageViewFor` — чистая функция из lib/site-analytics.ts:
 * она отсекает ботов, prefetch и RSC-навигации, API, /admin, /docs и остальные
 * служебные разделы. Визит вошедшего администратора тоже не считается — иначе
 * свои же проверки раздували бы цифры.
 *
 * Ошибка записи не влияет на ответ: recordPageView не бросает и не ждёт.
 */
function queuePageView(request: NextRequest, event: NextFetchEvent): void {
  try {
    const view = pageViewFor({
      method: request.method,
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      header: (name) => request.headers.get(name),
      hasAdminCookie: Boolean(request.cookies.get(ADMIN_COOKIE_NAME)?.value),
    });
    if (view) event.waitUntil(recordPageView(view));
  } catch {
    // Счётчик не имеет права ломать навигацию — молча пропускаем.
  }
}

export function proxy(request: NextRequest, event: NextFetchEvent) {
  const refCode = normalizeReferralCodeOrNull(request.nextUrl.searchParams.get(REFERRAL_PARAM));

  const { pathname } = request.nextUrl;

  /**
   * /docs — внутренняя документация: стратегический отчёт, слабые места и
   * дыры безопасности. Проверяем её ДО общего RSC-обхода: иначе `?_rsc=`
   * вернул бы server-rendered payload страницы анонимному запросу.
   *
   * Редирект на /admin/login, а не 404: администратор возвращается к документу
   * после входа, внешний посетитель не видит даже оглавления.
   */
  /**
   * /docs переехал внутрь админки: 301 на /admin/docs, где документация
   * открывается в общем лейауте (сайдбар, топ-бар, Vercel-палитра).
   *
   * Редирект стоит до проверки сессии: старую закладку получает и аноним —
   * /admin/docs сам уведёт на форму входа с `next=/admin/docs`. Хвостовой слэш
   * задаём явно (trailingSlash: true), иначе был бы лишний 308-хоп.
   */
  if (isDocsPath(pathname)) {
    const url = adminRedirectUrl(request, '/admin/docs/', request.nextUrl.search);
    return applyReferralCookie(NextResponse.redirect(url, 301), refCode);
  }

  /**
   * Старый «Блог» слился с Контент-центром. 308, а не 301: метод и тело
   * сохраняются, а сам редирект не прибивается к браузеру навсегда. В
   * статическом экспорте proxy не исполняется — там срабатывает meta refresh
   * на самой странице /admin/blog.
   */
  if (pathname === '/admin/blog' || pathname === '/admin/blog/') {
    const url = adminRedirectUrl(request, '/admin/content/', request.nextUrl.search);
    return applyReferralCookie(NextResponse.redirect(url, 308), refCode);
  }

  // Пропускаем RSC-запросы мягкой навигации: если завернуть их в редирект,
  // клиентский роутер получает вместо flight-данных HTML-страницу и
  // зацикливается (ERR_TOO_MANY_REDIRECTS). /docs проверен выше, поэтому
  // обход не может слить внутренние документы.
  //
  // Побочный эффект: RSC-запрос к /admin без куки тоже проходит мимо проверки.
  // Сейчас это не сливает данные — server components админки получают только
  // initialTab (и markdown «Обучения»), а лиды/клиенты/метрики тянутся через
  // /api/admin/*, где стоит withAdmin. Если на странице появятся серверные
  // секреты, проверку придётся продублировать в app/admin/(panel)/layout.tsx.
  if (request.nextUrl.searchParams.has('_rsc')) {
    return nextWithLang(request);
  }

  if (isAdminPath(pathname)) {
    const login = readAdminToken(request.cookies.get(ADMIN_COOKIE_NAME)?.value);

    if (isAdminLoginPath(pathname)) {
      // Уже вошёл, но остался на форме: без этого редиректа /admin/login
      // становится вторым «рабочим» экраном и путает — форма-то пустая.
      if (login) return redirectToAdminPanel(request, resolveAdminNext(request), refCode);
      return applyReferralCookie(nextWithLang(request), refCode);
    }

    if (!login) return redirectToAdminLogin(request, refCode);
  }

  // Исторический алиас локали: /ru/agents* → /ai-agents*. 2026-11-05 канон
  // раздела кейсов переехал с /agents на /ai-agents, поэтому алиас ведёт сразу
  // на новый адрес, без цепочки через /agents. Голый /agents — уже не
  // «удалённый раздел», а каталог готовых агентов (app/agents/page.tsx), и
  // этот алиас его не перехватывает: сюда приходит только префикс /ru/.
  if (
    pathname === '/ru/agents' ||
    pathname === '/ru/agents/' ||
    pathname.startsWith('/ru/agents/')
  ) {
    const rest = pathname.slice('/ru/agents'.length);
    return redirectPermanently(request, `/ai-agents${rest || '/'}`, refCode);
  }

  // Счётчик просмотров — только на этом выходе: всё выше — редиректы,
  // RSC-prefetch и админка. Раздел /admin сюда доходит лишь у вошедшего
  // администратора, и его отсекает фильтр путей вместе с cookie.
  queuePageView(request, event);

  return applyReferralCookie(nextWithLang(request), refCode);
}

export const config = {
  // Не трогаем статику: чанки, картинки и favicon мимо proxy.
  matcher: ['/((?!_next/static|_next/image|icon\\.svg).*)'],
};
