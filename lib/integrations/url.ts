import { lookup } from 'node:dns/promises';
import {
  IntegrationUrlError,
  isLocalhostName,
  isPrivateAddress,
  isPrivateHostname,
  normalizeIntegrationUrl,
} from './url-policy';

/**
 * Сетевая проверка URL перед запросом (SSRF).
 *
 * Клиент вводит произвольный URL, а сервер по нему ходит. Без проверки это
 * SSRF: можно заставить Render дёрнуть `http://localhost:3000/api/...`,
 * облачный metadata-эндпоинт или чужую внутреннюю сеть. Поэтому:
 *   - только http(s), причём http — лишь для localhost в разработке;
 *   - literal-IP из приватных диапазонов и localhost-имена отклоняются сразу;
 *   - перед запросом имя резолвится и все адреса проверяются повторно
 *     (защита от DNS-rebinding на уровне «имя выглядит публичным»);
 *   - редиректы запрещены: иначе публичный URL увёл бы запрос внутрь.
 *
 * Модуль серверный: `node:dns` в клиентский бандл не попадает.
 */

/**
 * Проверка перед сетевым запросом: схема, хост и DNS-резолв.
 *
 * В development разрешён localhost (проверка вебхука на своей машине),
 * в production — только публичные адреса.
 */
export async function assertFetchableUrl(raw: string): Promise<URL> {
  const normalized = normalizeIntegrationUrl(raw, 'webhook');
  if (!normalized) throw new IntegrationUrlError('Ссылка не задана.');

  const url = new URL(normalized);
  // В development localhost нужен для проверки вебхука на своей машине.
  // INTEGRATIONS_ALLOW_LOCAL=1 — только для e2e-прогона production-сборки;
  // в бою переменная не задаётся, и внутренние адреса закрыты.
  const allowLocal =
    process.env.NODE_ENV !== 'production' || process.env.INTEGRATIONS_ALLOW_LOCAL === '1';

  if (isPrivateHostname(url.hostname)) {
    if (!(allowLocal && isLocalhostName(url.hostname))) {
      throw new IntegrationUrlError('Внутренние адреса и частные сети запрещены.');
    }
    return url;
  }

  // DNS-rebinding: имя может резолвиться в private IP уже после сохранения.
  let addresses: { address: string }[];
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new IntegrationUrlError('Не удалось разрешить домен ссылки. Проверьте адрес.');
  }

  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new IntegrationUrlError('Ссылка ведёт во внутреннюю сеть — такие адреса запрещены.');
  }

  return url;
}

export { IntegrationUrlError };
