/**
 * JSON-LD-оффер «B2A Readiness Audit» для главной страницы.
 *
 * Зачем отдельный узел, если в `app/layout.tsx` уже есть Service с
 * AggregateOffer (пилот $600 — enterprise $4,000): это цены сборки агентов,
 * а B2A-аудит продаётся разовым отчётом за $149. Сканер B2A читает цену из
 * JSON-LD (`lib/site-facts/b2a.ts`) и берёт первый Offer документа, поэтому
 * на главной должен быть оффер именно аудита — иначе автономный покупатель
 * видит $600 как цену продукта.
 *
 * Цена — Standard-тариф товара `b2a-readiness-audit` из `data/marketplace.ts`
 * (`priceUsd: 149`). Держим здесь константой, а не импортом сида: layout и
 * компоненты SEO не должны тянуть каталог в бандл ради одного числа. При смене
 * цены править здесь и в сиде (проверка — `tests/b2a-audit.test.mts`).
 */
import { CANONICAL_HOST } from './site';

export type B2aLang = 'ru' | 'en';

const B2A_PRODUCT_PATH: Record<B2aLang, string> = {
  ru: '/agents/b2a-readiness-audit/',
  en: '/en/agents/b2a-readiness-audit/',
};

const B2A_COPY: Record<B2aLang, { description: string; serviceType: string }> = {
  ru: {
    description:
      'Проверка готовности сайта к автономным AI-покупателям: машиночитаемый оффер, сигналы доверия и контактные маршруты. Разовый отчёт, без подписки.',
    serviceType: 'B2A-аудит',
  },
  en: {
    description:
      'Readiness check for autonomous AI buyers: a machine-readable offer, trust signals and contact routes. A one-time report, no subscription.',
    serviceType: 'B2A audit',
  },
};

/** Цена и валюта — ровно те, что видит человек в Standard-тарифе аудита. */
export const B2A_AUDIT_PRICE = '149';
export const B2A_AUDIT_CURRENCY = 'USD';

/**
 * Разметка оффера. Отдельная функция, чтобы RU и EN не расходились: меняется
 * только подпись и URL товара, цена и валюта — общие константы.
 */
export function b2aAuditJsonLd(lang: B2aLang = 'ru') {
  const copy = B2A_COPY[lang];
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${CANONICAL_HOST}/#b2a-readiness-audit`,
    name: 'B2A Readiness Audit',
    description: copy.description,
    serviceType: copy.serviceType,
    provider: { '@type': 'Organization', name: 'mono.', url: `${CANONICAL_HOST}/` },
    offers: {
      '@type': 'Offer',
      price: B2A_AUDIT_PRICE,
      priceCurrency: B2A_AUDIT_CURRENCY,
      availability: 'https://schema.org/InStock',
      url: `${CANONICAL_HOST}${B2A_PRODUCT_PATH[lang]}`,
    },
  };
}
