/**
 * Bazaar-расширение x402: контракт входа/выхода платного аудита.
 *
 * Зачем это здесь. 402-челлендж без `extensions.bazaar` говорит агенту только
 * цену. Bazaar-каталог CDP (его читает 402index) берёт из расширения
 * `info.input` / `info.output` и показывает их в карточке как input_schema /
 * output_schema. Поэтому описание входа (POST JSON `{url}`) и выхода
 * (JSON-отчёт) — часть публичного контракта, а не украшение.
 *
 * Формат задаёт спецификация x402 (extensions/bazaar.md): `info` — пример
 * вызова, `schema` — Draft 2020-12, который валидирует `info`. Схему не пишем
 * руками: `declareDiscoveryExtension` собирает её из того же объекта, поэтому
 * `info` и `schema` не могут разойтись.
 *
 * Важно для 402index: он сохраняет в карточку ровно `info.input` и
 * `info.output` (см. `normalizeItem` в `src/aggregators/bazaar-utils.js`).
 * Сырую JSON-схему `{type:"object", properties:{url...}}` туда класть нельзя —
 * facilitator валидирует `info` по `schema` и отклонит такой ответ.
 */
import {
  declareDiscoveryExtension,
  type DeclareBodyDiscoveryExtensionConfig,
  type DeclareDiscoveryExtensionInput,
} from '@x402/extensions/bazaar';

/**
 * Имя сервиса в Bazaar. Ограничения спецификации: печатный ASCII, ≤32 символа.
 * 402index пишет его в поле `provider`.
 */
export const X402_SERVICE_NAME = 'Mono AEO & B2A Scanner';

/**
 * Теги Bazaar: до 5 штук, ASCII, ≤32 символа каждый. Используются поиском
 * каталога; `seo` держим первым, чтобы категория услуги читалась и без
 * отдельного поля.
 */
export const X402_SERVICE_TAGS = ['seo', 'aeo', 'b2a', 'audit', 'x402'];

/**
 * Описание ресурса. 402index строит из него `name` (обрезка до 80 символов),
 * поэтому название сервиса стоит в начале строки — карточка остаётся
 * узнаваемой, даже если синк перезапишет имя.
 *
 * Категорию 402index выводит по ключевым словам описания; слова `seo` там нет
 * в списке, поэтому при `domain_verified = 0` категория станет
 * `uncategorized` — это лечится только подтверждением домена, а не текстом.
 */
export const X402_RESOURCE_DESCRIPTION =
  'Mono AEO & B2A Scanner: 24-check AI visibility and B2A audit for any URL.';

/**
 * Конфиг для `declareDiscoveryExtension`.
 *
 * `method` в публичном типе `DeclareDiscoveryExtensionInput` отсутствует: в
 * штатном пути `withX402` метод подставляет `bazaarResourceServerExtension`
 * из HTTP-запроса. У GET-discovery такого обогащения нет, а схема требует
 * `method`, поэтому задаём его явно — иначе facilitator отклонит расширение.
 * Приведение типа — только из-за этого расхождения в типах SDK.
 */
const discoveryConfig: DeclareBodyDiscoveryExtensionConfig = {
  method: 'POST',
  bodyType: 'json',
  // Пример тела: ровно то, что принимает POST /api/ai-search/audit/paid.
  input: { url: 'https://example.com' },
  inputSchema: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        minLength: 3,
        maxLength: 500,
        description: 'Absolute website URL or bare domain to audit (https is assumed when missing).',
      },
      profile: {
        type: 'string',
        enum: ['aeo', 'web3-trust', 'b2a-readiness'],
        description:
          'Audit profile: aeo (default), web3-trust for crypto sites, b2a-readiness for agent buyers.',
      },
    },
    required: ['url'],
    additionalProperties: false,
  },
  // Пример ответа повторяет реальный AuditResponse (lib/aeo-audit/types.ts):
  // агент видит форму отчёта до оплаты и не платит за неизвестный JSON.
  output: {
    example: {
      ok: true,
      version: 'aeo-readiness-v1',
      checkedAt: '2026-01-01T00:00:00.000Z',
      url: { requested: 'https://example.com', final: 'https://example.com/' },
      readable: true,
      score: 87,
      band: 'strong',
      checks: [
        {
          id: 'llms_txt',
          category: 'llms',
          weight: 4,
          points: 0,
          status: 'fail',
          evidence: 'no /llms.txt',
        },
        {
          id: 'jsonld_offer',
          category: 'schema',
          weight: 3,
          points: 0,
          status: 'fail',
          evidence: 'no Offer in JSON-LD',
        },
      ],
      topIssues: [
        { id: 'llms_txt', points: 4, severity: 'high' },
        { id: 'jsonld_offer', points: 3, severity: 'medium' },
      ],
      meta: { httpStatus: 200, jsRendered: false, truncated: false },
      access: 'admin',
    },
  },
};

/**
 * Готовый объект для `extensions` в PaymentRequired: `{ bazaar: { info, schema } }`.
 * Один и тот же экземпляр уходит и в GET-discovery, и в POST через
 * `routeConfig.extensions`.
 */
export const BAZAAR_EXTENSIONS = declareDiscoveryExtension(
  discoveryConfig as unknown as DeclareDiscoveryExtensionInput,
);
