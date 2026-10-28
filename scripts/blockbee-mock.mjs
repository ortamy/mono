// Mock-сервер BlockBee для локальной проверки платежей без аккаунта провайдера.
//
// Что умеет:
//   GET  /pubkey                     — публичный ключ, которым подписываются вебхуки
//   GET  /:ticker/create/            — выдаёт новый адрес (как настоящий API)
//   GET  /:ticker/info/              — статус счёта (для cron-сверки)
//   POST /__pay  {address, value}    — «оплатить» счёт и отправить подписанный вебхук
//
// Запуск: node scripts/blockbee-mock.mjs  (порт 4545 по умолчанию)
// В приложении: BLOCKBEE_API_BASE_URL=http://127.0.0.1:4545
//               BLOCKBEE_PUBLIC_KEY=<вывод /pubkey>
//
// Ключи генерируются при старте: подпись настоящая (RSA-SHA256 PKCS1v15), поэтому
// проверка подписи в приложении проходит без ослаблений — если бы mock «врал»
// подписью, тест ничего не доказывал.

import { createServer } from 'node:http';
import { createHash, createSign, generateKeyPairSync, randomUUID } from 'node:crypto';

const PORT = Number(process.env.BLOCKBEE_MOCK_PORT || 4545);
const API_KEY = process.env.BLOCKBEE_MOCK_KEY || 'mock-key';
const TICKERS = new Map([
  ['trc20/usdt', 'trc20_usdt'],
  ['trc20/usdc', 'trc20_usdc'],
]);

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

/** Адреса счетов: address -> состояние. */
const invoices = new Map();

let counter = 0;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** Псевдо-TRON адрес: `T` + 33 base58. Контрольную сумму проверяет только настоящий провайдер. */
function fakeTronAddress() {
  const seed = createHash('sha256').update(`mock:${counter}`).digest();
  let out = 'T';
  for (let i = 0; i < 33; i += 1) out += BASE58[seed[i % seed.length] % BASE58.length];
  return out;
}

function json(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

function sign(url) {
  const signer = createSign('RSA-SHA256');
  signer.update(url, 'utf8');
  signer.end();
  return signer.sign(privateKey).toString('base64');
}

function requestBody(request) {
  return new Promise((resolve) => {
    let raw = '';
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => resolve(raw));
  });
}

async function main() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || '/', `http://127.0.0.1:${PORT}`);
    const path = url.pathname;

    if (path === '/pubkey') {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end(publicKeyPem);
      return;
    }

    // Управляющий эндпоинт: помечаем счёт оплаченным и дёргаем callback.
    if (path === '/__pay' && request.method === 'POST') {
      const raw = await requestBody(request);
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        json(response, 400, { status: 'error', error: 'bad json' });
        return;
      }

      const invoice = invoices.get(body.address);
      if (!invoice) {
        json(response, 404, { status: 'error', error: 'unknown address' });
        return;
      }

      invoice.paid = true;
      invoice.valueCoin = Number(body.value) || invoice.amountUsd;
      invoice.txid = createHash('sha256').update(`tx:${invoice.address}`).digest('hex');

      if (invoice.callbackUrl) {
        const pair = new URLSearchParams(invoice.callbackUrl.split('?')[1] || '');
        pair.set('uuid', invoice.uuid);
        pair.set('address_in', invoice.address);
        pair.set('address_out', invoice.addressOut);
        pair.set('txid_in', invoice.txid);
        pair.set('coin', invoice.coin);
        pair.set('price', '1');
        pair.set('pending', '0');
        pair.set('confirmations', '3');
        pair.set('value_coin', String(invoice.valueCoin));
        pair.set('value_forwarded_coin', String(Math.round(invoice.valueCoin * 0.99 * 100) / 100));
        pair.set('fee_coin', String(Math.round(invoice.valueCoin * 0.01 * 100) / 100));

        const callbackUrl = `${invoice.callbackUrl.split('?')[0]}?${pair.toString()}`;
        const signed = await fetch(callbackUrl, {
          headers: { 'x-ca-signature': sign(callbackUrl) },
        }).catch((error) => ({ ok: false, status: 0, text: async () => String(error) }));

        const text = await signed.text().catch(() => '');
        json(response, 200, {
          status: 'success',
          callbackStatus: signed.status,
          callbackBody: text.slice(0, 200),
          address: invoice.address,
          valueCoin: invoice.valueCoin,
        });
        return;
      }

      json(response, 200, { status: 'success', address: invoice.address, valueCoin: invoice.valueCoin });
      return;
    }

    if (url.searchParams.get('apikey') !== API_KEY) {
      json(response, 403, { status: 'error', error: 'invalid apikey' });
      return;
    }

    const match = /^\/(trc20\/(?:usdt|usdc))\/create\/$/.exec(path);
    if (match) {
      const coin = TICKERS.get(match[1]);
      const callbackUrl = url.searchParams.get('callback') || '';
      if (!callbackUrl) {
        json(response, 400, { status: 'error', error: 'callback required' });
        return;
      }

      // Как настоящий провайдер: одинаковый callback = тот же адрес.
      const existing = [...invoices.values()].find((item) => item.callbackUrl === callbackUrl);
      if (existing) {
        json(response, 200, {
          status: 'success',
          address_in: existing.address,
          address_out: existing.addressOut,
          callback_url: callbackUrl,
          minimum_transaction_coin: 0.5,
        });
        return;
      }

      counter += 1;
      const address = fakeTronAddress();
      const addressOut = url.searchParams.get('address') || 'TMockPayoutAddress1111111111111111';

      invoices.set(address, {
        uuid: randomUUID(),
        address,
        addressOut,
        callbackUrl,
        coin,
        amountUsd: 0,
        paid: false,
        txid: null,
        valueCoin: 0,
      });

      json(response, 200, {
        status: 'success',
        address_in: address,
        address_out: addressOut,
        callback_url: callbackUrl,
        minimum_transaction_coin: 0.5,
      });
      return;
    }

    const infoMatch = /^\/(trc20\/(?:usdt|usdc))\/info\/$/.exec(path);
    if (infoMatch) {
      const invoice = invoices.get(url.searchParams.get('address_in') || '');
      if (!invoice) {
        json(response, 200, { status: 'error', error: 'not found' });
        return;
      }

      if (!invoice.paid) {
        json(response, 200, { status: 'success', pending: 1, confirmations: 0 });
        return;
      }

      json(response, 200, {
        status: 'success',
        pending: 0,
        confirmations: 3,
        txid_in: invoice.txid,
        address_in: invoice.address,
        address_out: invoice.addressOut,
        coin: invoice.coin,
        price: 1,
        value_coin: invoice.valueCoin,
        value_forwarded_coin: Math.round(invoice.valueCoin * 0.99 * 100) / 100,
        fee_coin: Math.round(invoice.valueCoin * 0.01 * 100) / 100,
      });
      return;
    }

    json(response, 404, { status: 'error', error: 'unknown endpoint' });
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[blockbee-mock] listening on http://127.0.0.1:${PORT}`);
    console.log(`[blockbee-mock] api key: ${API_KEY}`);
    console.log('[blockbee-mock] public key (BLOCKBEE_PUBLIC_KEY):');
    console.log(publicKeyPem.trim());
    console.log('[blockbee-mock] BLOCKBEE_API_BASE_URL=http://127.0.0.1:' + PORT);
  });
}

void main();
