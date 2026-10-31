/**
 * «Зрение» Сторожа ссылок: живой обход внутренних ссылок сайта и проверка их
 * HTTP-статуса.
 *
 * Зачем отдельный модуль, а не fetch прямо в executive.ts:
 *   • сеть, таймауты и лимит ссылок живут в одном месте, промпт остаётся чистым;
 *   • без новых зависимостей — только нативные fetch и regex, как требует правило
 *     проекта «не тащить npm-пакет ради одной задачи»;
 *   • функция никогда не бросает: если сайт лежит, агент получает понятную
 *     строку «Failed to fetch…» вместо падения запуска с 502.
 *
 * Безопасность: URL сайта фиксирован в executive.ts, а не приходит из тела
 * запроса, поэтому SSRF через эту функцию невозможен. Ссылки берутся из HTML
 * и проверяются только если это внутренний путь (`/...`): протокол-относительные
 * `//host` и внешние URL отбрасываются. HTML — недоверенные данные, вызывающая
 * сторона оборачивает готовый отчёт в wrapUntrusted.
 */

/** Один запрос не должен держать отчёт дольше 10 секунд. */
const FETCH_TIMEOUT_MS = 10_000;

/**
 * Сколько ссылок проверяем.
 *
 * Пятнадцати достаточно, чтобы поймать типичные битые переходы, и мало, чтобы
 * отчёт не превратился в простыню из сотен строк: модель всё равно перескажет
 * только часть, а каждый HEAD — это сетевой запрос.
 */
const MAX_LINKS = 15;

/** Считаем битыми только эти статусы — так требует постановка задачи. */
const BROKEN_STATUSES = new Set([404, 500]);

/**
 * Ссылки из разметки. Регулярка намеренно простая: полноценный HTML-парсер ради
 * одной задачи не нужен, а сайт — наш собственный Next.js, где `<a href>`
 * сериализуется предсказуемо.
 */
const HREF_PATTERN = /<a\s+(?:[^>]*?\s+)?href="([^"]+)"/g;

const USER_AGENT = 'mono-link-keeper/1.0 (+https://getmono.site)';

async function request(url: string, method: 'GET' | 'HEAD'): Promise<Response> {
  return fetch(url, {
    method,
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'user-agent': USER_AGENT },
    cache: 'no-store',
  });
}

/**
 * Внутренние ссылки в порядке появления, без дублей, не больше MAX_LINKS.
 *
 * «Внутренняя» — значит начинается с `/`: якоря (`#...`), `mailto:` и внешние
 * URL отбрасываются. `//cdn.example` тоже внешний, хотя формально начинается
 * с косой черты, — его пропускаем отдельно.
 */
export function extractInternalLinks(html: string): string[] {
  const links: string[] = [];
  // Свой экземпляр на каждый вызов: lastIndex общего regex — скрытое состояние.
  const pattern = new RegExp(HREF_PATTERN.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    const href = match[1].trim();
    // `#...`, `mailto:` и внешние URL не начинаются с `/` — отсекаются здесь;
    // `//cdn.example` начинается, но остаётся внешним, поэтому его проверяем
    // отдельно и тоже пропускаем.
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    if (links.includes(href)) continue;

    links.push(href);
    if (links.length >= MAX_LINKS) break;
  }

  return links;
}

/**
 * Статус одной ссылки или `null`, если до неё не удалось достучаться.
 *
 * Сначала HEAD — он дешевле и не тянет тело страницы. Часть серверов и
 * CDN отвечают на HEAD 405/501; в этом случае, а также при сетевой ошибке,
 * повторяем запрос лёгким GET: иначе исправные ссылки выглядели бы битыми.
 */
async function checkLink(url: string): Promise<number | null> {
  try {
    const head = await request(url, 'HEAD');
    if (head.status !== 405 && head.status !== 501) {
      await head.body?.cancel();
      return head.status;
    }
    await head.body?.cancel();
  } catch {
    // HEAD не удался — ниже пробуем GET, это штатная деградация.
  }

  try {
    const get = await request(url, 'GET');
    await get.body?.cancel();
    return get.status;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 160) : 'unknown error';
}

/**
 * Проверить внутренние ссылки главной страницы и вернуть готовый для промпта
 * отчёт о битых.
 *
 * Сеть обходится один раз: главная (`baseUrl/`) → первые MAX_LINKS внутренних
 * ссылок → HEAD по каждой. Отчёт содержит только 404/500; если битых нет или
 * ссылки вообще не нашлись — честная строка «No broken links found…».
 *
 * Ошибку загрузки главной не бросаем: вызывающая сторона по префиксу
 * `Failed to fetch` понимает, что аудит не состоялся, и не подсовывает модели
 * пустой блок.
 */
export async function fetchBrokenLinks(baseUrl: string): Promise<string> {
  const root = baseUrl.replace(/\/+$/, '');
  const homepage = `${root}/`;

  let html: string;
  try {
    const response = await request(homepage, 'GET');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    html = await response.text();
  } catch (error) {
    return `Failed to fetch ${homepage}: ${errorMessage(error)}`;
  }

  const links = extractInternalLinks(html);
  const checked = await Promise.all(
    links.map(async (href) => ({ href, status: await checkLink(`${root}${href}`) })),
  );
  const broken = checked.filter(
    (link): link is { href: string; status: number } =>
      link.status !== null && BROKEN_STATUSES.has(link.status),
  );

  if (broken.length === 0) return 'No broken links found on the checked pages.';

  return [
    `Broken Links Found: ${broken.length}`,
    '',
    ...broken.map((link) => `- ${link.href} (Status: ${link.status})`),
  ].join('\n');
}
