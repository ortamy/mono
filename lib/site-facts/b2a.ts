/**
 * B2A-факты: OpenAPI/Swagger, реальные цены и x402.
 *
 * Сеть здесь отделена от разбора:
 *   • `fetchB2aFacts` делает дополнительные same-origin запросы только для
 *     B2A-профиля (base AEO/Web3 не платят за это);
 *   • `parseB2aFacts` — чистая функция по снимку/фактам/пробам, её проверяют
 *     фикстурами без сети.
 *
 * Границы честности:
 *   • «API найден» = 200 + JSON + openapi/swagger + непустые paths; 401/403 —
 *     partial (API есть, но закрыт), а не pass;
 *   • «цена» = JSON-LD Offer/priceSpecification с числом и валютой. Meta/microdata
 *     — partial. Видимый `$99` — отдельный сигнал, не machine-readable price;
 *   • «x402» = заголовок/402-challenge; упоминание в коде — partial.
 *
 * Все URL — same-origin и через `assertFetchableUrl` (в `safeFetchText`).
 * Никаких POST, query и перебора `/api/*`.
 */

import type {
  B2aApiFacts,
  B2aApiSpec,
  B2aFacts,
  B2aFetchResult,
  B2aPriceFact,
  B2aResourceProbe,
  B2aX402Fact,
} from '@/lib/aeo-audit/b2a';
import type { SiteFacts, SiteResource, SiteSnapshot } from './types';

import { safeFetchText } from './fetch';
import { describeX402Challenge, parseX402Challenge } from '@/lib/x402/challenge';

const SPEC_PATHS = [
  '/openapi.json',
  '/swagger.json',
  '/api/openapi.json',
  '/.well-known/openapi.json',
] as const;

const MAX_CANDIDATES = 8;
const MAX_JSON_LINKS = 3;
const B2A_TIMEOUT_MS = 2_500;
const B2A_X402_TIMEOUT_MS = 4_000;
const MAX_VISIBLE_PRICE_CANDIDATES = 5;

const CURRENCY_SYMBOLS: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₾': 'GEL',
  '¥': 'JPY',
};

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function textValue(html: string): string {
  return collapse(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&'),
  );
}

function numeric(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[^\d.,]/g, '');
  if (!cleaned) return null;
  // «1,000» — тысячи, «99,00» — десятичная запятая. Если запятая одна, а точки
  // нет, считаем её десятичной; иначе убираем разделители тысяч.
  let normalized: string;
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  } else {
    normalized = cleaned.replace(/,/g, '');
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function currencyOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const currency = value.trim().toUpperCase().slice(0, 10);
  return /^[A-Z]{2,10}$/.test(currency) ? currency : null;
}

function pushPrice(
  out: B2aPriceFact[],
  seen: Set<string>,
  amount: number | null,
  currency: string | null,
  source: B2aPriceFact['source'],
  evidence: string,
): void {
  if (!amount || !currency) return;
  const key = `${amount}|${currency}|${source}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ amount, currency, source, evidence: collapse(evidence).slice(0, 200) });
}

/* -------------------------------------------------------------------------- */
/* JSON-LD prices                                                             */
/* -------------------------------------------------------------------------- */

function parseJsonLdPrices(html: string): B2aPriceFact[] {
  const scripts =
    html.match(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ??
    [];
  const prices: B2aPriceFact[] = [];
  const seen = new Set<string>();

  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }

    const record = value as Record<string, unknown>;
    const types = (Array.isArray(record['@type']) ? record['@type'] : [record['@type']])
      .filter((type): type is string => typeof type === 'string')
      .map((type) => type.trim());
    const isOffer = types.includes('Offer') || types.includes('AggregateOffer');

    if (isOffer) {
      const currency =
        currencyOf(record.priceCurrency) ??
        (record.priceSpecification && typeof record.priceSpecification === 'object'
          ? currencyOf((record.priceSpecification as Record<string, unknown>).priceCurrency)
          : null);
      const amount =
        numeric(record.price) ?? numeric(record.lowPrice) ?? numeric(record.highPrice);
      pushPrice(
        prices,
        seen,
        amount,
        currency,
        'jsonld',
        `${types.includes('AggregateOffer') ? 'AggregateOffer' : 'Offer'}: ${amount ?? '—'} ${currency ?? ''}`,
      );
    }

    // priceSpecification может лежать отдельным объектом с price/priceCurrency.
    if (record.priceSpecification && typeof record.priceSpecification === 'object') {
      const spec = record.priceSpecification as Record<string, unknown>;
      pushPrice(
        prices,
        seen,
        numeric(spec.price),
        currencyOf(spec.priceCurrency),
        'jsonld',
        'priceSpecification',
      );
      walk(spec, depth + 1);
    }

    for (const nested of Object.values(record)) {
      if (nested && typeof nested === 'object') walk(nested, depth + 1);
    }
  };

  for (const script of scripts) {
    const body = script.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try {
      walk(JSON.parse(body), 0);
    } catch {
      // Битый JSON-LD — не повод падать: его отдельно считает base-парсер.
    }
  }

  return prices;
}

/* -------------------------------------------------------------------------- */
/* Meta/microdata prices                                                      */
/* -------------------------------------------------------------------------- */

function attr(tag: string, name: string): string {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(pattern);
  return match ? collapse(match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function metaTags(html: string): string[] {
  return html.match(/<meta\b[^>]*>/gi) ?? [];
}

function parseMetaPrices(html: string): B2aPriceFact[] {
  const prices: B2aPriceFact[] = [];
  const seen = new Set<string>();
  const tags = metaTags(html);

  const content = (key: string): string => {
    for (const tag of tags) {
      const name = (attr(tag, 'name') || attr(tag, 'property')).toLowerCase();
      if (name === key) {
        const value = attr(tag, 'content');
        if (value) return value;
      }
    }
    return '';
  };

  const amount = numeric(content('product:price:amount') || content('og:price:amount'));
  const currency =
    currencyOf(content('product:price:currency')) || currencyOf(content('og:price:currency'));
  pushPrice(prices, seen, amount, currency, 'meta', 'product:price meta');

  // Microdata: цена и валюта отдельными элементами.
  const microAmountMatch = html.match(
    /<[^>]+itemprop\s*=\s*["']price["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/i,
  );
  const microCurrencyMatch = html.match(
    /<[^>]+itemprop\s*=\s*["']priceCurrency["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/i,
  );
  if (microAmountMatch) {
    pushPrice(
      prices,
      seen,
      numeric(microAmountMatch[1]),
      currencyOf(microCurrencyMatch?.[1]),
      'microdata',
      'itemprop price',
    );
  }

  return prices;
}

/* -------------------------------------------------------------------------- */
/* Visible prices                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Контекст цены. `\b` в JavaScript работает только с ASCII, поэтому после
 * русских «от», «цена», «стоимость» граница не срабатывала: на главной
 * getmono.site ни одна цена не находилась, хотя «Агенты — от $49/мес» видно.
 * Граница — negative lookahead по ASCII-слову и кириллическому блоку.
 */
const PRICE_CONTEXT =
  /(?:price|pricing|from|starting|cost|fee|month|project|hour|тариф|цена|стоимость|от)(?![\w\u0400-\u04FF])/i;
const PRICE_FALSE_CONTEXT =
  /(?:tel|phone|call|позвон|whatsapp|telegram|date|год|year)(?![\w\u0400-\u04FF])/i;

function visiblePriceCandidates(html: string): B2aPriceFact[] {
  const text = textValue(html).slice(0, 200_000);
  const out: B2aPriceFact[] = [];
  const seen = new Set<string>();

  const add = (amountRaw: string, currencyRaw: string, index: number, matched: string): void => {
    const amount = numeric(amountRaw);
    if (!amount || amount > 1_000_000) return;
    const context = text.slice(Math.max(0, index - 70), index + matched.length + 70);
    if (PRICE_FALSE_CONTEXT.test(context)) return;
    if (!PRICE_CONTEXT.test(context)) return;
    const currency = CURRENCY_SYMBOLS[currencyRaw] ?? currencyOf(currencyRaw);
    if (!currency) return;
    pushPrice(out, seen, amount, currency, 'visible', context);
  };

  // «$99» / «€1 200». while+exec, а не matchAll: tsconfig target es5 не
  // поддерживает итерацию matchAll без downlevelIteration.
  const symbolRe = /([$€£₾¥])\s?(\d[\d\s,.]{0,12})/g;
  let match: RegExpExecArray | null;
  while ((match = symbolRe.exec(text)) !== null) {
    add(match[2], match[1], match.index, match[0]);
    if (out.length >= MAX_VISIBLE_PRICE_CANDIDATES) break;
  }

  // «99 USD» / «100 USDC».
  const codeRe = /(\d[\d\s,.]{0,12})\s?(USD|EUR|GEL|GBP|JPY|USDC|USDT|₾|€|£|¥)/gi;
  while ((match = codeRe.exec(text)) !== null) {
    add(match[1], match[2], match.index, match[0]);
    if (out.length >= MAX_VISIBLE_PRICE_CANDIDATES) break;
  }

  return out.slice(0, MAX_VISIBLE_PRICE_CANDIDATES);
}

/* -------------------------------------------------------------------------- */
/* x402                                                                       */
/* -------------------------------------------------------------------------- */

function collectX402(
  snapshot: SiteSnapshot,
  html: string,
  probes: B2aResourceProbe[],
  x402Probe: B2aResourceProbe | null,
): B2aX402Fact {
  const evidence: string[] = [];
  const headers = snapshot.home.headers ?? {};
  const headerEntries: Array<[string, string | undefined]> = [
    ['x-payment', headers['x-payment']],
    ['payment-required', headers['payment-required']],
    ['www-authenticate', headers['www-authenticate']],
  ];

  for (const [name, value] of headerEntries) {
    if (!value) continue;
    if (name === 'www-authenticate' && !/x402/i.test(value)) continue;
    evidence.push(`${name}: ${value.slice(0, 140)}`);
  }

  if (evidence.length === 0) {
    for (const probe of probes) {
      const probeHeaders = probe.headers ?? {};
      const payment = probeHeaders['payment-required'] ?? probeHeaders['x-payment'];
      if (payment) {
        evidence.push(`${probe.url}: ${payment.slice(0, 120)}`);
        break;
      }
    }
  }

  if (evidence.length > 0) {
    return { signal: 'header', evidence: evidence.slice(0, 3) };
  }

  /**
   * Живой челлендж сильнее домашних заголовков: OpenAPI документирует 402, а
   * discovery-URL реально вернул `PAYMENT-REQUIRED` с валидным x402 v2-конвертом.
   * Голый 402 без заголовка доказательством не считаем.
   */
  if (x402Probe && x402Probe.status === 402) {
    const raw =
      x402Probe.headers?.['payment-required'] ?? x402Probe.headers?.['x-payment'] ?? null;
    const challenge = parseX402Challenge(raw);
    if (challenge) {
      return {
        signal: 'challenge',
        evidence: [`${x402Probe.url}: ${describeX402Challenge(challenge)}`],
      };
    }
  }

  const haystacks = [html, snapshot.llms.text, snapshot.robots.text];
  for (const source of haystacks) {
    const match = source.match(/\bx402\b|\bx-payment\b|402 payment required/i);
    if (match) {
      evidence.push(`${match[0]} in ${source === html ? 'HTML' : 'crawler file'}`);
      break;
    }
  }

  return evidence.length > 0
    ? { signal: 'mention', evidence: evidence.slice(0, 3) }
    : { signal: 'none', evidence: [] };
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Находит discovery-URL x402-эндпоинта в OpenAPI: GET/HEAD-операция с
 * задокументированным ответом 402 и заголовком `PAYMENT-REQUIRED` (или
 * расширением `x-x402`). Только same-origin и без path-параметров — сканер
 * не должен ходить в чужие API и угадывать пути.
 */
function x402DiscoveryUrl(record: Record<string, unknown>, origin: string): string | null {
  const paths = record.paths;
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) return null;

  const servers = Array.isArray(record.servers) ? record.servers : [];
  const firstServer = servers[0];
  const base =
    firstServer && typeof firstServer === 'object' && !Array.isArray(firstServer)
      ? (firstServer as Record<string, unknown>).url
      : null;

  let originUrl: URL;
  let baseUrl: URL;
  try {
    originUrl = new URL(origin);
    baseUrl = new URL(typeof base === 'string' && base ? base : origin, origin);
  } catch {
    return null;
  }
  if (baseUrl.origin !== originUrl.origin) return null;

  for (const [path, rawItem] of Object.entries(paths as Record<string, unknown>)) {
    if (!path.startsWith('/') || path.includes('{')) continue;
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;

    const item = rawItem as Record<string, unknown>;
    const operation = (item.get ?? item.head) as unknown;
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) continue;

    const op = operation as Record<string, unknown>;
    const responses = op.responses;
    if (!responses || typeof responses !== 'object' || Array.isArray(responses)) continue;

    const paymentRequired = (responses as Record<string, unknown>)['402'];
    if (!paymentRequired || typeof paymentRequired !== 'object' || Array.isArray(paymentRequired)) {
      continue;
    }

    const responseHeaders = (paymentRequired as Record<string, unknown>).headers;
    const headerNames =
      responseHeaders && typeof responseHeaders === 'object' && !Array.isArray(responseHeaders)
        ? Object.keys(responseHeaders as Record<string, unknown>).map((name) =>
            name.toLowerCase(),
          )
        : [];
    const documented =
      headerNames.includes('payment-required') || headerNames.includes('x-payment');
    const declared = Boolean(op['x-x402'] ?? item['x-x402']);
    if (!documented && !declared) continue;

    try {
      const url = new URL(path, baseUrl);
      if (url.origin !== originUrl.origin) continue;
      url.hash = '';
      url.search = '';
      return url.toString();
    } catch {
      return null;
    }
  }

  return null;
}

function parseApi(
  probes: B2aResourceProbe[],
  linkHeader: string | null,
  origin: string,
): B2aApiFacts {
  let spec: B2aApiSpec | null = null;
  const jsonLinks: B2aResourceProbe[] = [];

  const hasJsonContent = (value: unknown, depth = 0): boolean => {
    if (depth > 8 || value === null || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some((item) => hasJsonContent(item, depth + 1));
    const record = value as Record<string, unknown>;
    for (const [key, nested] of Object.entries(record)) {
      if (
        key === 'content' &&
        nested &&
        typeof nested === 'object' &&
        !Array.isArray(nested)
      ) {
        return Object.keys(nested as Record<string, unknown>).some((type) =>
          type.toLowerCase().includes('json'),
        );
      }
      if (hasJsonContent(nested, depth + 1)) return true;
    }
    return false;
  };

  for (const probe of probes) {
    if (!probe.ok) continue;

    let parsed: unknown = null;
    try {
      parsed = JSON.parse(probe.text);
    } catch {
      // Не JSON — не спецификация, даже если Content-Type соврал.
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const openapi = typeof record.openapi === 'string' ? record.openapi : null;
      const swagger = typeof record.swagger === 'string' ? record.swagger : null;
      const paths =
        record.paths && typeof record.paths === 'object' && !Array.isArray(record.paths)
          ? Object.keys(record.paths as Record<string, unknown>).length
          : 0;

      if ((openapi || swagger) && paths > 0) {
        spec = {
          url: probe.url,
          kind: openapi ? 'openapi' : 'swagger',
          version: openapi ?? swagger,
          paths,
          hasJson: hasJsonContent(record),
          x402DiscoveryUrl: x402DiscoveryUrl(record, origin),
        };
        continue;
      }
    }

    if (probe.contentType.includes('json') || probe.text.trim().startsWith('{')) {
      jsonLinks.push(probe);
    }
  }

  return {
    spec,
    probes,
    jsonLinks: jsonLinks.slice(0, MAX_JSON_LINKS),
    linkHeader,
  };
}

function parseLinkHeader(value: string, origin: string): string[] {
  const urls: string[] = [];
  const re = /<([^>]+)>\s*;\s*rel\s*=\s*"?([^";]+)"?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value)) !== null) {
    const rel = (match[2] ?? '').toLowerCase();
    if (!/service-desc|describedby|openapi|swagger/.test(rel)) continue;
    try {
      const url = new URL(match[1], origin);
      if (url.origin === origin) urls.push(url.toString());
    } catch {
      // Битый Link — не повод падать.
    }
  }
  return urls;
}

function explicitApiLinks(html: string, origin: string): string[] {
  const urls: string[] = [];
  const re = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const href = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (!href) continue;
    if (!/openapi|swagger|\.json(?:\?|#|$)/i.test(href)) continue;
    try {
      const url = new URL(href, origin);
      if (url.origin !== origin) continue;
      url.hash = '';
      urls.push(url.toString());
    } catch {
      // Не ссылка — пропускаем.
    }
  }
  return urls;
}

function probeFromResource(url: string, resource: SiteResource): B2aResourceProbe {
  return {
    url,
    status: resource.status,
    ok: resource.ok,
    contentType: resource.headers?.['content-type'] ?? '',
    text: resource.text,
    error: resource.error,
    headers: resource.headers,
  };
}

/**
 * Дополнительные запросы B2A: несколько фиксированных путей спецификации и
 * явные same-origin JSON-ссылки. Без перебора `/api/*` и без POST.
 */
export async function fetchB2aFacts(
  snapshot: SiteSnapshot,
  facts: SiteFacts,
): Promise<B2aFacts> {
  const origin = facts.origin || snapshot.origin;
  const candidates = new Set<string>();

  for (const path of SPEC_PATHS) {
    candidates.add(new URL(path, origin).toString());
  }
  for (const url of parseLinkHeader(snapshot.home.headers?.link ?? '', origin)) {
    candidates.add(url);
  }
  for (const url of explicitApiLinks(snapshot.home.text, origin)) {
    candidates.add(url);
  }

  const urls = Array.from(candidates).slice(0, MAX_CANDIDATES);
  const probes = await Promise.all(
    urls.map(async (url): Promise<B2aResourceProbe> => {
      try {
        const resource = await safeFetchText(url, 'json', B2A_TIMEOUT_MS);
        return probeFromResource(url, resource);
      } catch (error) {
        return {
          url,
          status: 0,
          ok: false,
          contentType: '',
          text: '',
          error: error instanceof Error ? error.message.slice(0, 160) : 'fetch failed',
        };
      }
    }),
  );

  // Спека документирует 402 — проверяем, что челлендж живой. Один same-origin
  // GET, только для B2A-профиля, с отдельным коротким таймаутом.
  const linkHeader = snapshot.home.headers?.link ?? null;
  const api = parseApi(probes, linkHeader, origin);
  let x402Probe: B2aResourceProbe | null = null;
  if (api.spec?.x402DiscoveryUrl) {
    const discoveryUrl = api.spec.x402DiscoveryUrl;
    try {
      const resource = await safeFetchText(discoveryUrl, 'json', B2A_X402_TIMEOUT_MS);
      x402Probe = probeFromResource(discoveryUrl, resource);
    } catch (error) {
      x402Probe = {
        url: discoveryUrl,
        status: 0,
        ok: false,
        contentType: '',
        text: '',
        error: error instanceof Error ? error.message.slice(0, 160) : 'fetch failed',
      };
    }
  }

  return parseB2aFacts(snapshot, facts, { probes, x402Probe });
}

/**
 * Чистый разбор B2A-фактов. Ни сети, ни `Date.now()`: дата берётся из снимка,
 * поэтому фикстура воспроизводима.
 */
export function parseB2aFacts(
  snapshot: SiteSnapshot,
  facts: SiteFacts,
  fetched: B2aFetchResult,
): B2aFacts {
  const html = snapshot.home.ok ? snapshot.home.text : '';
  const origin = facts.origin || snapshot.origin;
  const api = parseApi(fetched.probes, snapshot.home.headers?.link ?? null, origin);
  const jsonLdPrices = html ? parseJsonLdPrices(html) : [];
  const metaPrices = html ? parseMetaPrices(html) : [];
  const visiblePrices = html ? visiblePriceCandidates(html) : [];

  return {
    origin,
    api,
    prices: {
      structured: jsonLdPrices.slice(0, 5),
      meta: metaPrices.slice(0, 5),
      visible: visiblePrices.slice(0, MAX_VISIBLE_PRICE_CANDIDATES),
    },
    x402: collectX402(snapshot, html, fetched.probes, fetched.x402Probe ?? null),
    fetchedAt: snapshot.fetchedAt,
    truncated:
      snapshot.home.truncated ||
      fetched.probes.some((probe) => probe.text.length >= 250_000),
  };
}
