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

import type { X402Settings } from './config';

interface CachedServer {
  network: string;
  facilitatorUrl: string;
  server: x402ResourceServer;
}

let cached: CachedServer | null = null;

export function x402ServerFor(settings: X402Settings): x402ResourceServer {
  if (
    cached &&
    cached.network === settings.network &&
    cached.facilitatorUrl === settings.facilitatorUrl
  ) {
    return cached.server;
  }

  const facilitator = new HTTPFacilitatorClient({ url: settings.facilitatorUrl });
  const server = new x402ResourceServer(facilitator).register(
    settings.network,
    new ExactEvmScheme(),
  );

  cached = { network: settings.network, facilitatorUrl: settings.facilitatorUrl, server };
  return server;
}
