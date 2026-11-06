/**
 * Чистая (изоморфная) политика URL для интеграций.
 *
 * Здесь нет `node:net`/`node:dns`: модуль импортируют и кабинет (валидация до
 * сохранения), и сервер. Сетевая проверка DNS живёт в `url.ts`.
 */

const MAX_URL_LENGTH = 500;

/**
 * Машинная причина отказа. Текст сообщения читает человек, код — вызывающий
 * код: без него `POST /api/aeo-agent/run` не может отличить «внутренний адрес»
 * от «нет домена» и разложить пропущенных конкурентов по причинам.
 */
export type IntegrationUrlErrorCode =
  | 'invalid_url'
  | 'insecure_http'
  | 'credentials'
  | 'private_host'
  | 'invalid_host';

/** Сообщения показываются в кабинете — они должны объяснять, что не так. */
export class IntegrationUrlError extends Error {
  readonly code: IntegrationUrlErrorCode;

  constructor(message: string, code: IntegrationUrlErrorCode = 'invalid_url') {
    super(message);
    this.name = 'IntegrationUrlError';
    this.code = code;
  }
}

export function isLocalhostName(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0'
  );
}

function parseIPv4(address: string): number[] | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return null;
  return octets;
}

/** Приватные, служебные и зарезервированные IPv4-диапазоны. */
export function isPrivateIPv4(address: string): boolean {
  const octets = parseIPv4(address);
  if (!octets) return false;
  const [a, b] = octets;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 2) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51) ||
    (a === 203 && b === 0) ||
    a >= 224
  );
}

/** IPv6: loopback, unspecified, link-local, ULA, multicast, документация. */
export function isPrivateIPv6(address: string): boolean {
  const value = address.toLowerCase().split('%')[0];
  if (value === '::1' || value === '::') return true;
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice('::ffff:'.length);
    return parseIPv4(mapped) ? isPrivateIPv4(mapped) : true;
  }
  return (
    value.startsWith('fc') ||
    value.startsWith('fd') ||
    value.startsWith('fe8') ||
    value.startsWith('fe9') ||
    value.startsWith('fea') ||
    value.startsWith('feb') ||
    value.startsWith('ff') ||
    value.startsWith('2001:db8')
  );
}

export function isPrivateAddress(address: string): boolean {
  if (parseIPv4(address)) return isPrivateIPv4(address);
  if (address.includes(':')) return isPrivateIPv6(address);
  return true;
}

function isIpLiteral(value: string): boolean {
  return parseIPv4(value) !== null || value.includes(':');
}

export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isLocalhostName(host)) return true;
  if (isIpLiteral(host)) return isPrivateAddress(host);
  return (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'instance-data'
  );
}

/**
 * Нормализация URL из кабинета: пустая строка — «интеграция выключена».
 * Бросает IntegrationUrlError с текстом для пользователя.
 */
export function normalizeIntegrationUrl(raw: string, kind: 'webhook' | 'ics'): string {
  const value = raw.trim();
  if (!value) return '';
  if (value.length > MAX_URL_LENGTH) {
    throw new IntegrationUrlError('Ссылка слишком длинная — максимум 500 символов.');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new IntegrationUrlError('Это не похоже на ссылку. Нужен полный адрес с https://');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new IntegrationUrlError(
      'Нужна ссылка http(s):// — другие протоколы не поддерживаются.',
      'invalid_url',
    );
  }
  if (url.username || url.password) {
    throw new IntegrationUrlError('Ссылка не должна содержать логин и пароль.', 'credentials');
  }
  if (url.protocol === 'http:' && !isLocalhostName(url.hostname)) {
    throw new IntegrationUrlError(
      'Нужен https://: по http данные идут открытым текстом.',
      'insecure_http',
    );
  }

  if (
    isIpLiteral(url.hostname.replace(/^\[|\]$/g, '')) &&
    isPrivateHostname(url.hostname) &&
    !isLocalhostName(url.hostname)
  ) {
    throw new IntegrationUrlError('Внутренние адреса и частные сети запрещены.', 'private_host');
  }

  if (kind === 'ics') {
    const path = url.pathname.toLowerCase();
    // Не запрещаем жёстко, но подсказываем: у Google/Apple ссылка обычно .ics.
    if (path.endsWith('.html')) {
      throw new IntegrationUrlError('Похоже на веб-страницу. Нужна ссылка на ICS-файл (обычно заканчивается на .ics).');
    }
  }

  return url.toString();
}

/**
 * У хоста есть публичное имя: домен с точкой, публичный IPv4 или IPv6-literal.
 *
 * Зачем отдельно от `isPrivateHostname`: политика проверяет «не внутренний ли
 * это адрес», а этот предикат — «это вообще адрес сайта, а не бренд». Ввод
 * `semrush` даёт валидный URL `https://semrush/` (односоставный хост), и раньше
 * он падал только на DNS. Теперь такой ввод отсекается синхронно, без сети.
 */
export function hasPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return false;
  // IPv6-literal точку не содержит по определению.
  if (host.includes(':')) return true;
  if (isIpLiteral(host)) return true;
  return host.includes('.');
}

/**
 * Синхронная проверка «публичный http(s)-адрес» без DNS.
 *
 * Используется на входе API, где сеть недоступна/нежелательна: админ-роут не
 * должен падать из-за DNS-таймаута, а необязательное поле конкурента — тем
 * более. Реальную защиту от SSRF даёт `assertFetchableUrl` в момент запроса
 * (`fetchSiteSnapshot` проверяет каждый хоп), здесь — только синтаксис,
 * протокол и отсечение приватных литералов.
 *
 * Бросает `IntegrationUrlError` с кодом, по которому вызывающий раскладывает
 * причину пропуска.
 */
export function assertPublicHttpUrl(raw: string): URL {
  const normalized = normalizeIntegrationUrl(raw, 'webhook');
  if (!normalized) throw new IntegrationUrlError('Ссылка не задана.');

  const url = new URL(normalized);

  if (isPrivateHostname(url.hostname)) {
    throw new IntegrationUrlError('Внутренние адреса и частные сети запрещены.', 'private_host');
  }

  if (!hasPublicHostname(url.hostname)) {
    throw new IntegrationUrlError('Нужен домен, например clinic.ge.', 'invalid_host');
  }

  return url;
}
