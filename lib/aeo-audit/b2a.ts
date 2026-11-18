/**
 * B2A Readiness overlay: проверки, которых нет в базовых 24.
 *
 * Почему отдельный слой, а не 25-я проверка в `rubric.ts`:
 *   • `CHECKS`/`CATEGORY_WEIGHTS` — единственный источник AEO-балла; добавление
 *     весов сдвинуло бы score 0–100 и сравнимость с бенчмарком;
 *   • `AuditCheckId` — закрытый union, на нём держатся словари `AUDIT_CHECK_META`
 *     и UI; новый ID пришлось бы добавлять во все `Record`;
 *   • B2A-проверки не должны выполняться для AEO/Web3: они требуют
 *     дополнительных сетевых запросов (OpenAPI/Swagger, HEAD-ссылки).
 *
 * Поэтому B2A живёт отдельным отчётом со своим score 0–100 и своим топ-3.
 * Базовый 24-score остаётся неизменным и показывается рядом как «AEO-основа».
 *
 * Модуль изоморфный: типы, веса и тексты импортирует и сервер, и клиентская
 * модалка. Сети, БД и `node:*` здесь нет.
 */

import type { AuditBand } from './types';

export type B2aCheckId =
  | 'b2a_api_spec'
  | 'b2a_api_json'
  | 'b2a_price_structured'
  | 'b2a_price_visible'
  | 'b2a_x402';

export type B2aCheckStatus = 'pass' | 'partial' | 'fail' | 'unavailable';

/** Один сетевой кандидат: спецификация API или явная JSON-ссылка. */
export interface B2aResourceProbe {
  url: string;
  status: number;
  ok: boolean;
  contentType: string;
  text: string;
  error: string | null;
  headers?: Record<string, string>;
}

/** То, что вернул `fetchB2aFacts` до чистого разбора. */
export interface B2aFetchResult {
  probes: B2aResourceProbe[];
  /**
   * GET-проба x402 discovery-URL из OpenAPI. Ожидаем 402 + `PAYMENT-REQUIRED`;
   * заголовок проверяется парсером, а не доверием к статусу.
   */
  x402Probe?: B2aResourceProbe | null;
}

export interface B2aApiSpec {
  url: string;
  kind: 'openapi' | 'swagger';
  version: string | null;
  paths: number;
  hasJson: boolean;
  /**
   * Discovery-URL x402-эндпоинта, если спека документирует `402` с
   * `PAYMENT-REQUIRED` у GET/HEAD-операции. Сканер делает на неё same-origin
   * GET и проверяет живой челлендж, а не только строку в спеке.
   */
  x402DiscoveryUrl?: string | null;
}

export interface B2aApiFacts {
  spec: B2aApiSpec | null;
  probes: B2aResourceProbe[];
  /** Явные same-origin JSON-ссылки, если спецификации нет. */
  jsonLinks: B2aResourceProbe[];
  linkHeader: string | null;
}

export interface B2aPriceFact {
  amount: number;
  currency: string;
  source: 'jsonld' | 'meta' | 'microdata' | 'visible';
  evidence: string;
}

export interface B2aX402Fact {
  /**
   * `header` — x402-заголовок главной, `challenge` — живой 402-челлендж
   * (discovery из OpenAPI), `mention` — только упоминание.
   */
  signal: 'header' | 'challenge' | 'mention' | 'none';
  evidence: string[];
}

export interface B2aFacts {
  origin: string;
  api: B2aApiFacts;
  prices: {
    structured: B2aPriceFact[];
    meta: B2aPriceFact[];
    visible: B2aPriceFact[];
  };
  x402: B2aX402Fact;
  fetchedAt: string;
  truncated: boolean;
}

export interface B2aCheckResult {
  id: B2aCheckId;
  weight: number;
  points: number;
  status: B2aCheckStatus;
  evidence: string;
}

export interface B2aTopIssue {
  id: B2aCheckId;
  points: number;
  severity: 'high' | 'medium' | 'low';
}

export interface B2aReport {
  version: 'b2a-readiness-v1';
  /** 0–100 по B2A-проверкам; `null` — нечего измерять. */
  score: number | null;
  band: AuditBand | null;
  checks: B2aCheckResult[];
  topIssues: B2aTopIssue[];
  meta: {
    checkedAt: string;
    sources: string[];
    truncated: boolean;
  };
}

/* -------------------------------------------------------------------------- */
/* Тексты                                                                     */
/* -------------------------------------------------------------------------- */

export interface B2aCheckCopy {
  label: { ru: string; en: string };
  pain: { ru: string; en: string };
  why: { ru: string; en: string };
  fix: { ru: string; en: string };
}

export const B2A_CHECK_META: Record<B2aCheckId, B2aCheckCopy> = {
  b2a_api_spec: {
    label: { ru: 'Машиночитаемый API', en: 'Machine-readable API' },
    pain: {
      ru: 'У агента нет описанного способа вызвать ваш сервис.',
      en: 'An agent has no documented way to call your service.',
    },
    why: {
      ru: 'Без OpenAPI/Swagger агенту приходится угадывать эндпоинты, поля и ошибки — он уходит к тому, у кого контракт описан.',
      en: 'Without OpenAPI/Swagger an agent has to guess endpoints, fields and errors — it goes to a seller whose contract is documented.',
    },
    fix: {
      ru: 'Опубликуйте OpenAPI 3 или Swagger 2 по адресу /openapi.json.',
      en: 'Publish an OpenAPI 3 or Swagger 2 spec at /openapi.json.',
    },
  },
  b2a_api_json: {
    label: { ru: 'JSON-контракт API', en: 'JSON API contract' },
    pain: {
      ru: 'Агент не понимает, какие ответы и запросы у API в JSON.',
      en: 'An agent cannot tell which requests and responses are JSON.',
    },
    why: {
      ru: 'Даже найденный API сложно вызвать, если content-type и схемы не описаны: модель не знает, что отправить и что прочитать.',
      en: 'Even a discovered API is hard to call when content types and schemas are not declared: the model does not know what to send or read.',
    },
    fix: {
      ru: 'Опишите application/json в requestBody/responses спецификации.',
      en: 'Declare application/json in the spec requestBody/responses.',
    },
  },
  b2a_price_structured: {
    label: { ru: 'Структурированная цена', en: 'Structured price' },
    pain: {
      ru: 'Агент не может прочитать цену из разметки.',
      en: 'An agent cannot read your price from the markup.',
    },
    why: {
      ru: 'Без Offer.price и priceCurrency автономный покупатель не может сравнить предложение и уходит к конкуренту.',
      en: 'Without Offer.price and priceCurrency an autonomous buyer cannot compare the offer and leaves for a competitor.',
    },
    fix: {
      ru: 'Добавьте JSON-LD Offer с price и priceCurrency.',
      en: 'Add a JSON-LD Offer with price and priceCurrency.',
    },
  },
  b2a_price_visible: {
    label: { ru: 'Видимая цена', en: 'Visible price' },
    pain: {
      ru: 'На странице нет понятной цены для человека и агента.',
      en: 'The page has no clear price for a human or an agent.',
    },
    why: {
      ru: 'Видимая цена повышает доверие, но сама по себе не machine-readable. Она полезна как подтверждение структурированной цены.',
      en: 'A visible price builds trust but is not machine-readable on its own. It is useful as confirmation of the structured price.',
    },
    fix: {
      ru: 'Покажите цену явно и продублируйте её в JSON-LD.',
      en: 'Show the price clearly and mirror it in JSON-LD.',
    },
  },
  b2a_x402: {
    label: { ru: 'x402-платежи', en: 'x402 payments' },
    pain: {
      ru: 'Агент не может заплатить вам программно.',
      en: 'An agent cannot pay you programmatically.',
    },
    why: {
      ru: 'Без x402-челленджа автономный покупатель не может закрыть микроплатёж и уходит к тому, у кого оплата машинная.',
      en: 'Without an x402 challenge an autonomous buyer cannot settle a micro-payment and leaves for a seller with machine payments.',
    },
    fix: {
      ru: 'Добавьте x402 402-челлендж и X-PAYMENT-заголовки на платные эндпоинты.',
      en: 'Expose an x402 402 challenge and X-PAYMENT headers on paid endpoints.',
    },
  },
};

export const B2A_UI: Record<
  'ru' | 'en',
  {
    kicker: string;
    modalTitle: string;
    modalDescription: string;
    scoreLabel: string;
    issuesTitle: string;
    foundationLabel: string;
    bandHeadlines: Record<AuditBand, string>;
  }
> = {
  ru: {
    kicker: 'B2A readiness',
    modalTitle: 'Проверка готовности к B2A',
    modalDescription: 'Оффер, API и платёжные сигналы для автономных покупателей.',
    scoreLabel: 'Балл готовности к B2A',
    issuesTitle: 'Главные B2A-проблемы',
    foundationLabel: 'AEO-основа',
    bandHeadlines: {
      critical: 'AI-покупатель не может найти, проверить или оплатить вас.',
      watch: 'Часть B2A-сигналов отсутствует — агент может уйти.',
      stable: 'Большинство B2A-сигналов на месте.',
      strong: 'Готово к автономным покупателям.',
    },
  },
  en: {
    kicker: 'B2A readiness',
    modalTitle: 'B2A readiness scan',
    modalDescription: 'Offer, API and payment signals for autonomous buyers.',
    scoreLabel: 'B2A readiness score',
    issuesTitle: 'Top B2A problems',
    foundationLabel: 'AEO foundation',
    bandHeadlines: {
      critical: 'An AI buyer cannot find, verify, or pay you.',
      watch: 'Some B2A signals are missing — an agent may leave.',
      stable: 'Most B2A signals are in place.',
      strong: 'Ready for autonomous buyers.',
    },
  },
};

/* -------------------------------------------------------------------------- */
/* Проверки и балл                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Версия B2A-слоя. Отдельная константа, потому что её пишут и отчёт, и
 * микро-датасет в `meta.versions`; литерал в двух местах рано или поздно
 * разъедется.
 */
export const B2A_VERSION = 'b2a-readiness-v1' as const;

export const B2A_CHECKS: readonly { id: B2aCheckId; weight: number }[] = [
  { id: 'b2a_api_spec', weight: 30 },
  { id: 'b2a_api_json', weight: 15 },
  { id: 'b2a_price_structured', weight: 30 },
  { id: 'b2a_price_visible', weight: 10 },
  { id: 'b2a_x402', weight: 15 },
];

interface B2aEvaluation {
  status: B2aCheckStatus;
  /** Доля от веса: 1 — pass, 0.5 — partial, 0 — fail/unavailable. */
  ratio: number;
  evidence: string;
}

const pass = (evidence: string): B2aEvaluation => ({ status: 'pass', ratio: 1, evidence });
const partial = (evidence: string): B2aEvaluation => ({ status: 'partial', ratio: 0.5, evidence });
const fail = (evidence: string): B2aEvaluation => ({ status: 'fail', ratio: 0, evidence });
const unavailable = (evidence: string): B2aEvaluation => ({
  status: 'unavailable',
  ratio: 0,
  evidence,
});

function evaluateApiSpec(facts: B2aFacts): B2aEvaluation {
  if (facts.api.spec) {
    return pass(
      `${facts.api.spec.kind === 'openapi' ? 'OpenAPI' : 'Swagger'} ${facts.api.spec.version ?? ''}: ${facts.api.spec.paths} paths (${facts.api.spec.url})`.trim(),
    );
  }
  const protectedSpec = facts.api.probes.find((probe) => probe.status === 401 || probe.status === 403);
  if (protectedSpec) {
    return partial(`API spec exists but is protected (HTTP ${protectedSpec.status}): ${protectedSpec.url}`);
  }
  return fail(
    facts.api.probes.length > 0
      ? 'No OpenAPI/Swagger at common paths'
      : 'No API spec candidates',
  );
}

function evaluateApiJson(facts: B2aFacts): B2aEvaluation {
  if (facts.api.spec?.hasJson) return pass('application/json declared in the spec');
  if (facts.api.spec) return fail('Spec found, but no application/json content');
  if (facts.api.jsonLinks.length > 0) {
    return partial(`JSON endpoint: ${facts.api.jsonLinks[0].url}`);
  }
  return unavailable('No spec or explicit JSON links to verify');
}

function evaluateStructuredPrice(facts: B2aFacts): B2aEvaluation {
  const structured = facts.prices.structured[0];
  if (structured) {
    return pass(`${structured.amount} ${structured.currency} (${structured.source})`);
  }
  const meta = facts.prices.meta[0];
  if (meta) return partial(`${meta.amount} ${meta.currency} (${meta.source})`);
  return fail('No machine-readable price in JSON-LD/meta');
}

function evaluateVisiblePrice(facts: B2aFacts): B2aEvaluation {
  const visible = facts.prices.visible[0];
  if (visible) return pass(`${visible.amount} ${visible.currency} (visible)`);
  return fail('No visible price with currency');
}

function evaluateX402(facts: B2aFacts): B2aEvaluation {
  if (facts.x402.signal === 'header' || facts.x402.signal === 'challenge') {
    return pass(facts.x402.evidence[0] ?? 'x402 challenge found');
  }
  if (facts.x402.signal === 'mention') {
    return partial(facts.x402.evidence[0] ?? 'x402 mentioned');
  }
  return fail('x402 not found');
}

const EVALUATORS: Record<B2aCheckId, (facts: B2aFacts) => B2aEvaluation> = {
  b2a_api_spec: evaluateApiSpec,
  b2a_api_json: evaluateApiJson,
  b2a_price_structured: evaluateStructuredPrice,
  b2a_price_visible: evaluateVisiblePrice,
  b2a_x402: evaluateX402,
};

function bandOf(score: number): AuditBand {
  if (score < 40) return 'critical';
  if (score < 60) return 'watch';
  if (score < 80) return 'stable';
  return 'strong';
}

/**
 * Считает B2A-отчёт. `unavailable` не входит в знаменатель: иначе отсутствие
 * спецификации дважды наказывало бы за один и тот же факт (spec fail + JSON
 * unavailable). Pass/partial/fail входят.
 */
export function scoreB2aFacts(facts: B2aFacts): B2aReport {
  const checks: B2aCheckResult[] = B2A_CHECKS.map((definition) => {
    const evaluation = EVALUATORS[definition.id](facts);
    return {
      id: definition.id,
      weight: definition.weight,
      points: Math.round(definition.weight * evaluation.ratio),
      status: evaluation.status,
      evidence: evaluation.evidence,
    };
  });

  const available = checks.filter((check) => check.status !== 'unavailable');
  const weight = available.reduce((sum, check) => sum + check.weight, 0);
  const points = available.reduce((sum, check) => sum + check.points, 0);
  const score = weight > 0 ? Math.round((points / weight) * 100) : null;

  const topIssues: B2aTopIssue[] = checks
    .filter((check) => check.status !== 'pass' && check.status !== 'unavailable')
    .map((check) => {
      const lost = Math.max(0, check.weight - check.points);
      const severity: B2aTopIssue['severity'] =
        lost >= 15 ? 'high' : lost >= 8 ? 'medium' : 'low';
      return { id: check.id, points: lost, severity };
    })
    .filter((issue) => issue.points > 0)
    .sort((left, right) => right.points - left.points)
    .slice(0, 3);

  return {
    version: B2A_VERSION,
    score,
    band: score === null ? null : bandOf(score),
    checks,
    topIssues,
    meta: {
      checkedAt: facts.fetchedAt,
      sources: Array.from(new Set([facts.origin, ...facts.api.probes.map((probe) => probe.url)])),
      truncated: facts.truncated,
    },
  };
}
