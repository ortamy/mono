import {
  AGENTOPS_IDENTITY_HEADERS,
  type AgentOpsActorInput,
  type AgentOpsClaimValues,
  type AgentOpsResolvedIdentity,
} from './types';

/**
 * Agent Identity: разбор claim'ов из заголовков.
 *
 * Зачем отдельный модуль. Identity — единственное место, где легко соврать:
 * достаточно поверить `X-Agent-Id`, и дашборд покажет «ChatGPT-Plugin», хотя
 * это curl с поддельным заголовком. Поэтому здесь нет ни одного места, где
 * claim повышается до «доказано»: функция возвращает максимум tier 1, а
 * `identity_source` честно говорит, откуда имя взялось.
 *
 * Чистый модуль: `Headers` — стандартный тип, БД и сеть не трогаются.
 */

/** `Signature-Agent` — URL, поэтому длиннее обычного claim. */
const MAX_SIGNATURE_AGENT = 512;
const MAX_ACTOR_KEY = 190;
const UNKNOWN_AGENT = 'Unknown agent';

/** Печатная строка без управляющих символов, с лимитом. */
function clean(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.slice(0, max);
}

/** Публичная обёртка: нужна и ingest'у, и тестам. */
export function sanitizeAgentOpsClaim(value: unknown, max: number): string | null {
  return clean(value, max);
}

/** Поле `run_id` в заголовке — `runId` в типах. */
function assignField(
  claims: AgentOpsClaimValues,
  field: (typeof AGENTOPS_IDENTITY_HEADERS)[number]['field'],
  value: string,
): void {
  if (field === 'run_id') claims.runId = value;
  else if (field === 'id') claims.id = value;
  else if (field === 'name') claims.name = value;
  else if (field === 'version') claims.version = value;
  else if (field === 'operator') claims.operator = value;
  else if (field === 'framework') claims.framework = value;
}

/**
 * Хост из `Signature-Agent`.
 *
 * Формат Web Bot Auth — HTTPS URL, но в реальности приходит и сырой хост, и
 * значение в кавычках. Всё, что не разобралось, оставляем как есть (claim):
 * подделка тут возможна, но она и так останется tier 1.
 */
function signatureAgentHost(raw: string | null): string | null {
  const value = clean(raw, MAX_SIGNATURE_AGENT);
  if (!value) return null;

  const unquoted = value.replace(/^"+|"+$/g, '');
  try {
    const url = new URL(unquoted);
    return clean(url.host.toLowerCase(), 160) ?? null;
  } catch {
    return clean(unquoted, 160);
  }
}

/**
 * Claim'ы из заголовков запроса. Отсутствующие поля не попадают в объект:
 * «пустая строка» и «клиент не присылал» — разные вещи, и вторая не должна
 * выглядеть как identity.
 */
export function identityFromHeaders(headers: Headers): AgentOpsClaimValues {
  const claims: AgentOpsClaimValues = {};

  for (let index = 0; index < AGENTOPS_IDENTITY_HEADERS.length; index += 1) {
    const spec = AGENTOPS_IDENTITY_HEADERS[index];
    const value = clean(headers.get(spec.header), spec.max);
    if (value) assignField(claims, spec.field, value);
  }

  const signatureHost = signatureAgentHost(
    headers.get('signature-agent') ?? headers.get('x-agentops-signature-agent'),
  );
  if (signatureHost) claims.signatureAgent = signatureHost;

  return claims;
}

/** Ключ актора: нижний регистр, схлопнутые пробелы, лимит колонки. */
function actorKeyPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ACTOR_KEY);
}

/**
 * Claim'ы → разрешённая identity.
 *
 * Приоритет: `id` → `name (+operator)` → `Signature-Agent` → ничего.
 * `User-Agent` актора НЕ создаёт: иначе топ-агентов станет топом библиотек,
 * и CTO увидит «python-requests» как своего главного покупателя.
 *
 * `tier` здесь всегда 0 или 1. Всё выше — только серверный код, который сам
 * проверил подпись/кошелёк/принципала.
 */
export function resolveClaimIdentity(claims: AgentOpsClaimValues): AgentOpsResolvedIdentity {
  /*
   * `signatureAgent` нормализуется здесь, а не только в `identityFromHeaders`:
   * значение может прийти и телом события. Без нормализации один и тот же
   * агент с разными путями в URL превращался бы в разных акторов.
   */
  const signatureHost = claims.signatureAgent
    ? signatureAgentHost(claims.signatureAgent)
    : null;

  const printable: Record<string, string> = {};
  if (claims.id) printable.id = claims.id;
  if (claims.name) printable.name = claims.name;
  if (claims.version) printable.version = claims.version;
  if (claims.operator) printable.operator = claims.operator;
  if (claims.framework) printable.framework = claims.framework;
  if (claims.runId) printable.run_id = claims.runId;
  if (signatureHost) printable.signature_agent = signatureHost;

  const hasClaims = Object.keys(printable).length > 0;

  if (claims.id) {
    return {
      tier: 1,
      source: 'claim',
      actorKey: `id:${actorKeyPart(claims.id)}`,
      displayName: claims.name ?? claims.id,
      claimedName: claims.name ?? claims.id,
      operator: claims.operator ?? null,
      framework: claims.framework ?? null,
      claims: printable,
    };
  }

  if (claims.name) {
    const key = claims.operator
      ? `name:${actorKeyPart(claims.operator)}|${actorKeyPart(claims.name)}`
      : `name:${actorKeyPart(claims.name)}`;
    return {
      tier: 1,
      source: 'claim',
      actorKey: key,
      displayName: claims.name,
      claimedName: claims.name,
      operator: claims.operator ?? null,
      framework: claims.framework ?? null,
      claims: printable,
    };
  }

  if (signatureHost) {
    /*
     * Signature-Agent — тоже claim: заголовок приходит от клиента и до
     * верификации подписи (Phase 4) ничего не доказывает. source отличается,
     * чтобы UI мог честно написать «signature not verified».
     */
    return {
      tier: 1,
      source: 'signature_unverified',
      actorKey: `sig:${actorKeyPart(signatureHost)}`,
      displayName: signatureHost,
      claimedName: null,
      operator: signatureHost,
      framework: claims.framework ?? null,
      claims: printable,
    };
  }

  return {
    tier: 0,
    // Claim'ы могли быть (version/framework без id/name), но актора нет:
    // `source='none'` честнее, чем `inferred`, который означает UA-догадку.
    source: 'none',
    actorKey: null,
    displayName: UNKNOWN_AGENT,
    claimedName: null,
    operator: null,
    framework: null,
    claims: hasClaims ? printable : {},
  };
}

/**
 * Актор для upsert в `agentops_agent_actors`. `null` — identity нет, и строку
 * «Unknown agent» создавать нельзя: это не актор, а отсутствие данных.
 */
export function actorInputFor(
  projectId: string,
  identity: AgentOpsResolvedIdentity,
  seenAt: string,
): AgentOpsActorInput | null {
  if (!identity.actorKey) return null;

  return {
    project_id: projectId,
    identity_key: identity.actorKey,
    display_name: identity.displayName.slice(0, 120),
    claimed_name: identity.claimedName ? identity.claimedName.slice(0, 120) : null,
    operator: identity.operator ? identity.operator.slice(0, 160) : null,
    framework: identity.framework ? identity.framework.slice(0, 80) : null,
    trust_tier: identity.tier,
    identity_source: identity.source,
    first_seen_at: seenAt,
    last_seen_at: seenAt,
  };
}
