/**
 * Один x402 resource server на процесс.
 *
 * `HTTPFacilitatorClient` — единственный сетевой контур: наш сервер не хранит
 * приватных ключей и не подписывает транзакции, он только просит фасилитатор
 * проверить EIP-3009-подпись и сделать settle. Поэтому клиент кэшируется, а
 * схема регистрируется ровно на одной сети.
 */
import { HTTPFacilitatorClient, x402ResourceServer } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';

import { cdpCreateAuthHeaders, isCdpFacilitator } from './cdp-auth';
import type { X402Settings } from './config';

interface CachedServer {
  network: string;
  facilitatorUrl: string;
  authenticated: boolean;
  server: x402ResourceServer;
}

let cached: CachedServer | null = null;

export function x402ServerFor(settings: X402Settings): x402ResourceServer {
  /*
   * CDP-фасилитатор требует JWT на verify/settle/supported. Фабрику отдаём
   * только для CDP и только когда ключи есть; для PayAI заголовков нет.
   * Ключ кэша включает признак авторизации: смена env (добавили ключи) должна
   * пересобрать клиента, а не переиспользовать беcключевого.
   */
  const createAuthHeaders = cdpCreateAuthHeaders(settings.facilitatorUrl);
  const authenticated = Boolean(createAuthHeaders);

  if (isCdpFacilitator(settings.facilitatorUrl) && !authenticated) {
    console.warn(
      '[x402] CDP facilitator выбран без CDP_API_KEY_ID/CDP_API_KEY_SECRET: ' +
        'verify и settle получат 401, платный роут уйдёт в 503.',
    );
  }

  if (
    cached &&
    cached.network === settings.network &&
    cached.facilitatorUrl === settings.facilitatorUrl &&
    cached.authenticated === authenticated
  ) {
    return cached.server;
  }

  const facilitator = new HTTPFacilitatorClient({
    url: settings.facilitatorUrl,
    /*
     * Дефолт SDK — 90 000 мс на verify/settle. Это дольше клиентского
     * таймаута и открывает окно «settle на CDP прошёл, а ответ потерян»:
     * клиент видит ошибку и платит заново. 10 с покрывают p99 CDP; таймаут
     * приходит как FacilitatorTimeoutError и превращается в 503 в роуте.
     */
    timeoutMs: 10_000,
    ...(createAuthHeaders ? { createAuthHeaders } : {}),
  });
  const server = new x402ResourceServer(facilitator).register(
    settings.network,
    new ExactEvmScheme(),
  );

  cached = {
    network: settings.network,
    facilitatorUrl: settings.facilitatorUrl,
    authenticated,
    server,
  };
  return server;
}
