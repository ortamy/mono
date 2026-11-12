import { serviceClient, supabaseConfigured } from '@/lib/store/supabase';
import {
  SITE_DEVICES,
  SITE_SOURCES,
  type SiteDevice,
  type SiteSource,
  type SiteViewRow,
} from '@/lib/admin/metrics-types';

/**
 * Собственный счётчик просмотров страниц — без внешних сервисов.
 *
 * Жизненный цикл:
 *   proxy.ts (фильтр → pageViewFor) → recordPageView (INSERT, fire-and-forget)
 *   → buildAdminMetrics (listSiteViewsSince → buildSiteSummary) → /admin/analytics.
 *
 * Модуль намеренно не зависит от `next/server`: фильтры и классификация —
 * чистые функции, их проверяет tests/site-analytics.test.mts без БД и без
 * запуска Next. Всё, что здесь делает I/O, обёрнуто в try/catch и никогда не
 * бросает: счётчик не имеет права ломать или задерживать страницу.
 *
 * Чего здесь нет и почему:
 *   • `isSupabaseReady()` — он делает пробный SELECT по `accounts` и добавил бы
 *     лишний roundtrip в горячий путь proxy. Достаточно `supabaseConfigured()`:
 *     если схемы нет, первый INSERT вернёт ошибку, мы запомним это флагом и
 *     перестанем писать до конца жизни процесса;
 *   • user-agent, IP и session_id в БД — они не нужны для «сколько и откуда»,
 *     а хранение UA/IP превращает счётчик в хранилище персональных данных.
 */

/** Длина `path` ограничена CHECK-ом миграции 059. */
export const MAX_PATH_LENGTH = 200;

/** Потолок выборки: защита от вычитывания всей таблицы в память админки. */
export const MAX_VIEW_ROWS = 50_000;

/** Срок хранения: чистит /api/cron/analytics-retention. */
export const SITE_ANALYTICS_RETENTION_DAYS = 180;

/**
 * Префиксы служебных разделов. Всё, что здесь, — не «трафик сайта»:
 * админка и кабинет — это мы сами, /api и /_next — не документы.
 *
 * /docs сюда не входит: публичная документация — обычный трафик сайта, её
 * читают клиенты и разработчики. Внутренняя документация команды живёт в
 * /admin/docs и отсекается префиксом /admin.
 */
const EXCLUDED_PREFIXES = ['/admin', '/dashboard', '/partners', '/api', '/_next', '/.well-known'];

const STATIC_PATH_RE =
  /\.(?:png|jpe?g|webp|avif|gif|svg|ico|css|js|mjs|map|txt|xml|json|webmanifest|woff2?|ttf|otf|pdf|zip)$/i;

/**
 * Боты и служебные клиенты.
 *
 * Список короткий намеренно: сюда попадают те, кто действительно ходит по
 * страницам (поисковые роботы, превью мессенджеров, аптайм-мониторы,
 * headless-браузеры). Пустой UA — тоже бот: у настоящего браузера он есть
 * всегда, а скрипты и curl его не присылают.
 */
const BOT_USER_AGENT_RE =
  /bot|crawl|spider|slurp|headless|phantom|puppeteer|playwright|lighthouse|gtmetrix|pagespeed|pingdom|uptimerobot|semrush|ahrefs|facebookexternalhit|telegrambot|whatsapp|slackbot|twitterbot|discordbot|applebot|googlebot|yandexbot|bingpreview|curl|wget|python-requests|go-http-client|axios|node-fetch|undici/i;

const TABLET_USER_AGENT_RE = /ipad|tablet|kindle|silk|playbook|android(?!.*mobile)/i;
const MOBILE_USER_AGENT_RE = /iphone|ipod|android|windows phone|blackberry|opera mini|iemobile|mobile/i;

/**
 * UTM-метки: их ставят, когда реферер теряется (Telegram, LinkedIn, e-mail).
 *
 * `newsletter`/`mail` сведены в `email`, а неизвестное значение становится
 * `other`, а не `direct`: «пришли из кампании» и «пришли без источника» —
 * разные вещи, иначе direct раздувается.
 */
const UTM_ALIASES: Record<string, SiteSource> = {
  google: 'google',
  adwords: 'google',
  googleads: 'google',
  yandex: 'yandex',
  yadirect: 'yandex',
  telegram: 'telegram',
  tg: 'telegram',
  linkedin: 'linkedin',
  facebook: 'facebook',
  fb: 'facebook',
  meta: 'facebook',
  instagram: 'instagram',
  ig: 'instagram',
  email: 'email',
  newsletter: 'email',
  mail: 'email',
};

/** Хосты, у которых нет узнаваемой метки второго уровня (`t.me`, `ya.ru`). */
const EXACT_HOSTS: Record<string, SiteSource> = {
  't.me': 'telegram',
  'telegram.me': 'telegram',
  'lnkd.in': 'linkedin',
  'fb.me': 'facebook',
  'ig.me': 'instagram',
  'ya.ru': 'yandex',
};

/** Узнаваемые метки в hostname: `google.co.uk`, `m.facebook.com`, `l.instagram.com`. */
const SOURCE_BY_LABEL: Record<string, SiteSource> = {
  google: 'google',
  yandex: 'yandex',
  telegram: 'telegram',
  linkedin: 'linkedin',
  facebook: 'facebook',
  fb: 'facebook',
  instagram: 'instagram',
};

export interface PageViewInput {
  path: string;
  referrerHost: string | null;
  source: SiteSource;
  device: SiteDevice;
}

/**
 * Минимум данных из запроса, который нужен фильтру.
 *
 * Функция-геттер вместо `Headers` и вместо `NextRequest` — чтобы модуль
 * оставался чистым и проверяемым: в тесте достаточно вернуть строки из объекта.
 */
export interface PageViewRequestLike {
  method: string;
  pathname: string;
  /** Query целиком, вместе с `?`. */
  search: string;
  header: (name: string) => string | null;
  /** У администратора в браузере стоит admin_token — его визиты не считаем. */
  hasAdminCookie: boolean;
}

function isSiteSource(value: string): value is SiteSource {
  return (SITE_SOURCES as readonly string[]).indexOf(value) >= 0;
}

function isSiteDevice(value: unknown): value is SiteDevice {
  return typeof value === 'string' && (SITE_DEVICES as readonly string[]).indexOf(value) >= 0;
}

/** UA, которого нет или который принадлежит роботу, — не посетитель. */
export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  const ua = userAgent.trim();
  if (ua.length === 0) return true;
  return BOT_USER_AGENT_RE.test(ua);
}

/**
 * Телефон / планшет / компьютер.
 *
 * Планшет проверяется первым: в Android-планшетах нет слова `Mobile`, а в
 * iPadOS 13+ UA притворяется десктопным, и `sec-ch-ua-mobile` у него `?0` —
 * поэтому планшет остаётся планшетом только по явной метке в UA.
 */
export function detectDevice(
  userAgent: string | null | undefined,
  mobileHint?: string | null,
): SiteDevice {
  const ua = userAgent ?? '';
  if (TABLET_USER_AGENT_RE.test(ua)) return 'tablet';
  if (MOBILE_USER_AGENT_RE.test(ua)) return 'mobile';
  if (mobileHint === '?1') return 'mobile';
  return 'desktop';
}

/** hostname без порта, `www.` и мусора; `null` — хост непригоден. */
export function normalizeHost(host: string | null | undefined): string | null {
  if (typeof host !== 'string') return null;
  let value = host.trim().toLowerCase();
  if (value.length === 0) return null;

  // Порт и userinfo в hostname не нужны: «mono.im:3000» и «mono.im» — один сайт.
  const colon = value.indexOf(':');
  if (colon >= 0) value = value.slice(0, colon);
  const at = value.lastIndexOf('@');
  if (at >= 0) value = value.slice(at + 1);
  if (value.startsWith('www.')) value = value.slice(4);
  if (value.length === 0 || value.length > 100) return null;
  if (!/^[a-z0-9.-]+$/.test(value)) return null;
  if (value.indexOf('.') < 0) return null;

  return value;
}

/** Хост из заголовка Referer; `null` — реферера нет (прямой заход). */
export function parseReferrerHost(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return normalizeHost(url.hostname);
  } catch {
    return null;
  }
}

function normalizeToken(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const token = value.trim().toLowerCase();
  if (token.length === 0 || token.length > 32) return null;
  if (!/^[a-z0-9_-]+$/.test(token)) return null;
  return token;
}

/**
 * Источник трафика: `utm_source` важнее реферера, реферер важнее «прямого».
 *
 * Внутренний переход (своя же страница) — это `direct`, а не «другой сайт»:
 * человек уже на сайте, источник у него был на входе.
 */
export function classifySource(
  referrerHost: string | null | undefined,
  utmSource?: string | null,
  ownHost?: string | null,
): SiteSource {
  const utm = normalizeToken(utmSource);
  if (utm) {
    if (isSiteSource(utm)) return utm;
    const aliased = UTM_ALIASES[utm];
    if (aliased) return aliased;
    return 'other';
  }

  const host = normalizeHost(referrerHost);
  if (!host) return 'direct';

  const own = normalizeHost(ownHost);
  if (own && (host === own || host.endsWith(`.${own}`))) return 'direct';

  const exact = EXACT_HOSTS[host];
  if (exact) return exact;

  const labels = host.split('.');
  for (let index = 0; index < labels.length; index += 1) {
    const mapped = SOURCE_BY_LABEL[labels[index]];
    if (mapped) return mapped;
  }

  return 'other';
}

/**
 * Путь для хранения: без query, без хвостового слэша, длиной до 200.
 *
 * Длинный путь режется по границе сегмента, а не посреди слова: иначе два
 * разных адреса склеились бы в один и «топ страниц» стал бы враньём.
 * Управляющие символы — отказ: такой путь не мог прийти из браузера.
 */
export function normalizePath(pathname: string): string | null {
  if (typeof pathname !== 'string' || pathname.length === 0) return null;
  if (pathname.charAt(0) !== '/') return null;
  if (/[\u0000-\u001f\u007f]/.test(pathname)) return null;

  let path = pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (path.length > MAX_PATH_LENGTH) {
    const cut = path.slice(0, MAX_PATH_LENGTH);
    const slash = cut.lastIndexOf('/');
    path = slash > 0 ? cut.slice(0, slash) : cut;
  }

  return path.length > 0 ? path : null;
}

/** Служебный раздел или файл: не просмотр страницы. */
export function isExcludedPath(path: string): boolean {
  for (let index = 0; index < EXCLUDED_PREFIXES.length; index += 1) {
    const prefix = EXCLUDED_PREFIXES[index];
    if (path === prefix || path.startsWith(`${prefix}/`)) return true;
  }
  return STATIC_PATH_RE.test(path);
}

function isPrefetchRequest(header: (name: string) => string | null): boolean {
  if (header('next-router-prefetch') === '1') return true;
  if (header('purpose') === 'prefetch') return true;
  if (header('sec-purpose') === 'prefetch') return true;
  return false;
}

/**
 * Решение «это просмотр страницы?» и сам payload для INSERT — одной чистой
 * функцией. `null` — не считаем.
 *
 * Почему такие проверки:
 *   • `sec-fetch-mode: navigate` — единственный надёжный признак именно
 *     перехода (браузер сам его ставит). `cors`/`no-cors` — это fetch из JS,
 *     RSC-навигации и prefetch;
 *   • `accept: text/html` — отсекает API-запросы и загрузки, если браузер
 *     почему-то не прислал sec-fetch-*;
 *   • `_rsc` в query — soft-navigation Next, отдельный «просмотр» не нужен:
 *     переход уже посчитан навигацией, которая его вызвала.
 */
export function pageViewFor(request: PageViewRequestLike): PageViewInput | null {
  if (request.method !== 'GET') return null;
  if (request.hasAdminCookie) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(request.search);
  } catch {
    return null;
  }
  if (params.has('_rsc')) return null;
  if (isPrefetchRequest(request.header)) return null;

  const fetchMode = request.header('sec-fetch-mode');
  if (fetchMode && fetchMode !== 'navigate') return null;

  const fetchDest = request.header('sec-fetch-dest');
  if (fetchDest && fetchDest !== 'document') return null;

  const accept = request.header('accept');
  if (accept && accept.indexOf('text/html') < 0) return null;

  const userAgent = request.header('user-agent');
  if (isBotUserAgent(userAgent)) return null;

  const path = normalizePath(request.pathname);
  if (!path || isExcludedPath(path)) return null;

  const referrerHost = parseReferrerHost(request.header('referer'));
  const ownHost = normalizeHost(request.header('host'));
  const source = classifySource(referrerHost, params.get('utm_source'), ownHost);
  const device = detectDevice(userAgent, request.header('sec-ch-ua-mobile'));

  return { path, referrerHost, source, device };
}

let missingTable = false;

function isMissingTable(message: string): boolean {
  return /42P01|does not exist|Could not find the table|schema cache/i.test(message);
}

/**
 * Запись просмотра. Никогда не бросает и не блокирует ответ:
 * вызывается из proxy через `event.waitUntil(...)`.
 *
 * Если миграция 059 не выполнена, первый INSERT вернёт «таблицы нет», флаг
 * поднимется, и дальше функция выходит сразу: логи не засоряются, а страницы
 * не платят за отсутствующую таблицу.
 */
export async function recordPageView(input: PageViewInput): Promise<void> {
  if (missingTable) return;
  if (!supabaseConfigured()) return;

  try {
    const client = serviceClient();
    if (!client) return;

    const { error } = await client
      .from('site_analytics')
      .insert({
        path: input.path,
        referrer_host: input.referrerHost,
        source: input.source,
        device_type: input.device,
      })
      // Свой таймаут: зависший INSERT не должен держать waitUntil вечно.
      .abortSignal(AbortSignal.timeout(1200));

    if (error) {
      if (isMissingTable(error.message)) {
        missingTable = true;
        console.warn(
          '[site-analytics] таблица site_analytics не создана — просмотры не пишутся. Выполните supabase/migrations/059_site_analytics.sql.',
        );
        return;
      }
      console.warn('[site-analytics] insert failed:', error.message);
    }
  } catch (error) {
    console.warn('[site-analytics] insert failed:', error instanceof Error ? error.message : error);
  }
}

interface SiteViewRowWire {
  path: string | null;
  referrer_host: string | null;
  source: string | null;
  device_type: string | null;
  created_at: string | null;
}

/**
 * Просмотры за период. `null` — таблицы нет или чтение не удалось: дашборд
 * честно покажет «счётчика нет», а не нули.
 *
 * Выборка ограничена `MAX_VIEW_ROWS`; дашборд предупреждает, если потолок
 * упёрся, — лучше видимая оговорка, чем тихо заниженные цифры.
 */
export async function listSiteViewsSince(
  sinceIso: string,
  limit = MAX_VIEW_ROWS,
): Promise<SiteViewRow[] | null> {
  if (!supabaseConfigured()) return null;

  try {
    const client = serviceClient();
    if (!client) return null;

    const { data, error } = await client
      .from('site_analytics')
      .select('path, referrer_host, source, device_type, created_at')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) {
      if (isMissingTable(error.message)) return null;
      console.warn('[site-analytics] read failed:', error.message);
      return null;
    }

    const rows: SiteViewRow[] = [];
    for (const wire of (data || []) as SiteViewRowWire[]) {
      if (!wire || typeof wire.path !== 'string' || typeof wire.created_at !== 'string') continue;
      rows.push({
        path: wire.path,
        referrerHost: wire.referrer_host,
        source: isSiteSource(wire.source ?? '') ? (wire.source as SiteSource) : 'other',
        device: isSiteDevice(wire.device_type) ? wire.device_type : 'desktop',
        createdAt: wire.created_at,
      });
    }
    return rows;
  } catch (error) {
    console.warn('[site-analytics] read failed:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Сброс флага «таблицы нет» — для тестов и скриптов после миграции. */
export function resetSiteAnalyticsCache(): void {
  missingTable = false;
}
