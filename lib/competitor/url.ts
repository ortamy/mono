/**
 * Нормализация URL конкурента для апселла «Сравнение за $49».
 *
 * Задачи:
 *  - отсечь мусор до создания счёта: платёж, который нельзя выполнить, хуже отказа;
 *  - привести один и тот же сайт к одной строке-ключу, чтобы UNIQUE-кэш в
 *    `aeo_competitor_reports` не создавал дубли из-за `http://`/`https://` и
 *    хвостового слэша;
 *  - не пустить в поле `javascript:`/`data:` и прочие схемы: дальше URL уходит
 *    в сетевой сканер, и только http(s) там уместен.
 *
 * DNS/приватные адреса проверяет `lib/site-facts/fetch` (`assertFetchableUrl`) на
 * каждом редиректе — здесь дублировать эту проверку не нужно и нельзя: она
 * требует сети, а валидация в роуте должна быть синхронной.
 */

export const COMPETITOR_URL_MAX_LENGTH = 500;

export function normalizeCompetitorUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  let value = raw.trim();
  if (!value || value.length > COMPETITOR_URL_MAX_LENGTH) return null;

  // Пользователь вводит «competitor.com»: схему добавляем сами. Если схема уже
  // есть — оставляем как есть и ниже проверяем, что она http(s).
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname.toLowerCase();
  // Односложный хост (localhost, internal) — не публичный сайт. Точка и минимум
  // три символа отсекают `localhost`, `intranet` и опечатки вида «.com».
  if (!host.includes('.') || host.length < 4) return null;

  // Логин/пароль в URL — фишинговая маскировка вида `https://trusted.com@evil.io`.
  if (url.username || url.password) return null;

  // Хеш не влияет на содержимое аудита: без него два URL одного сайта не дадут
  // два разных ключа.
  url.hash = '';
  return url.toString();
}

/** Origin для сравнения «это тот же сайт, что у клиента?». */
export function siteOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin.toLowerCase();
  } catch {
    return null;
  }
}

/** Конкурент не должен совпадать с собственным сайтом из аудита. */
export function isSameSite(competitorUrl: string | null, auditUrl: string | null): boolean {
  const competitor = siteOrigin(competitorUrl);
  const own = siteOrigin(auditUrl);
  return Boolean(competitor && own && competitor === own);
}

/**
 * Короткая подпись сайта для чека и карточки сравнения: `www.` не нужен.
 * Отдельный хелпер, а не `shortDomain` из экспорта отчёта: тот модуль —
 * часть параллельной фичи, и чекаут не должен зависеть от неё.
 */
export function siteLabel(value: string | null | undefined): string {
  if (!value) return '';
  try {
    return new URL(value).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return value.trim();
  }
}
