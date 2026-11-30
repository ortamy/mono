// WebMCP: контракт инструмента AEO-аудита.
//
// Тест держит ровно те границы, которые в плане названы обязательными:
//   • бюджеты имени/описания/параметров/вывода — из WebMCP tool security;
//   • JSON Schema и zod-схема не расходятся (один набор полей, лишние
//     отклоняются) — иначе агент увидит один контракт, а сервер проверит другой;
//   • в вывод не попадают `checks` (платный слой), PII и сырой HTML;
//   • ошибки инструмента отличимы от отмены: отмена не должна выглядеть как
//     отказ, иначе агент начнёт «чинить» то, что пользователь просто закрыл.
//
// Сеть не мокается на уровне HTTP: обработчик принимает `request` и получает
// готовый `AuditResponse`. Это тот же приём, что в остальных тестах репозитория:
// проверяем контракт и маппинг, а не чужой сервер.
import {
  AEO_AUDIT_ANNOTATIONS,
  AEO_AUDIT_INPUT_SCHEMA,
  AEO_AUDIT_MAX_ISSUES,
  AEO_AUDIT_MAX_OUTPUT_CHARS,
  AEO_AUDIT_TOOL_DESCRIPTION,
  AEO_AUDIT_TOOL_NAME,
  AeoAuditToolError,
  aeoAuditArgsSchema,
  compactAuditResult,
  executeAeoAuditTool,
} from '../lib/webmcp/aeo-audit-tool';
import {
  WebMcpAuditUnavailableError,
  registerAuditRunner,
  requestWidgetAudit,
} from '../lib/webmcp/audit-bridge';
import { webmcpEnabled, webmcpOriginTrialToken } from '../lib/webmcp/enabled';
import type { AuditResponse } from '../lib/aeo-audit/types';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/** Минимальный валидный ответ API: остальное — через overrides. */
function auditResponse(over: Partial<AuditResponse> = {}): AuditResponse {
  return {
    ok: true,
    version: '1.0.0',
    readable: true,
    score: 61,
    band: 'watch',
    categories: [],
    checks: [],
    topIssues: [
      { id: 'llms_txt', points: 8, severity: 'high' },
      { id: 'jsonld_sameas', points: 2, severity: 'medium' },
      { id: 'title', points: 4, severity: 'medium' },
      { id: 'description', points: 3, severity: 'low' },
    ],
    meta: { httpStatus: 200, jsRendered: false, truncated: false },
    checkedAt: '2026-11-21T10:00:00.000Z',
    url: { requested: 'example.com', final: 'https://example.com/' },
    access: 'guest',
    ...over,
  };
}

function parseOutput(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>;
}

async function rejectsWith(
  run: () => Promise<unknown>,
): Promise<unknown> {
  try {
    await run();
    return null;
  } catch (error) {
    return error;
  }
}

/* -------------------------------------------------------------------------- */
/* Контракт                                                                    */
/* -------------------------------------------------------------------------- */

check(
  'tool name is namespaced, ascii and within 30 chars',
  /^mono_[a-z0-9_]+$/.test(AEO_AUDIT_TOOL_NAME) && AEO_AUDIT_TOOL_NAME.length <= 30,
  AEO_AUDIT_TOOL_NAME,
);

check(
  'description is ascii and within 500 chars',
  AEO_AUDIT_TOOL_DESCRIPTION.length <= 500 &&
    /^[\x20-\x7e]+$/.test(AEO_AUDIT_TOOL_DESCRIPTION),
  `${AEO_AUDIT_TOOL_DESCRIPTION.length} chars`,
);

const properties = AEO_AUDIT_INPUT_SCHEMA.properties;
const propertyNames = Object.keys(properties);

check(
  'json schema has a single required url field',
  AEO_AUDIT_INPUT_SCHEMA.type === 'object' &&
    propertyNames.length === 1 &&
    propertyNames[0] === 'url' &&
    AEO_AUDIT_INPUT_SCHEMA.required.length === 1 &&
    AEO_AUDIT_INPUT_SCHEMA.required[0] === 'url',
);

check(
  'json schema rejects extra properties',
  AEO_AUDIT_INPUT_SCHEMA.additionalProperties === false,
);

check(
  'parameter description is within 150 chars',
  properties.url.description.length <= 150,
  `${properties.url.description.length} chars`,
);

check(
  'annotations: read-only and untrusted content, no consequential action',
  AEO_AUDIT_ANNOTATIONS.readOnlyHint === true &&
    AEO_AUDIT_ANNOTATIONS.untrustedContentHint === true &&
    AEO_AUDIT_ANNOTATIONS.consequentialHint === false,
);

/**
 * Схема и валидатор не должны разойтись: агент получает описание полей из
 * JSON Schema, а сервер проверяет zod. Расхождение — это либо «агент шлёт поле,
 * которого нет», либо «сервер молча теряет поле, которое описано».
 */
check(
  'json schema and zod agree on field names',
  JSON.stringify(propertyNames) === JSON.stringify(Object.keys(aeoAuditArgsSchema.shape)),
);

/* -------------------------------------------------------------------------- */
/* Валидация аргументов                                                        */
/* -------------------------------------------------------------------------- */

check('accepts a bare domain', aeoAuditArgsSchema.safeParse({ url: 'example.com' }).success);
check(
  'trims surrounding spaces',
  aeoAuditArgsSchema.safeParse({ url: '  example.com  ' }).data?.url === 'example.com',
);
check('rejects empty url', !aeoAuditArgsSchema.safeParse({ url: '' }).success);
check('rejects url longer than 500 chars', !aeoAuditArgsSchema.safeParse({ url: 'https://' + 'a'.repeat(500) }).success);
check(
  'rejects an extra field (no free-form arguments)',
  !aeoAuditArgsSchema.safeParse({ url: 'example.com', profile: 'b2a-readiness' }).success,
);
check('rejects a non-string url', !aeoAuditArgsSchema.safeParse({ url: 42 }).success);

/* -------------------------------------------------------------------------- */
/* Формат вывода                                                               */
/* -------------------------------------------------------------------------- */

const compact = compactAuditResult(auditResponse());
const compactJson = parseOutput(compact);

check('output is valid json within the 1.5k budget', compact.length <= AEO_AUDIT_MAX_OUTPUT_CHARS);
check('output carries score, band and url', compactJson.score === 61 && compactJson.band === 'watch' && compactJson.url === 'https://example.com/');
check(
  'output caps issues at three and keeps machine ids',
  Array.isArray(compactJson.issues) &&
    (compactJson.issues as unknown[]).length === AEO_AUDIT_MAX_ISSUES &&
    (compactJson.issues as Array<{ check: string }>)[0].check === 'llms_txt',
);
check(
  'output never carries the paid checks layer',
  !('checks' in compactJson) && !compact.includes('"checks"'),
);
check(
  'output never carries raw html or pii fields',
  !compact.includes('<') && !compact.includes('phone') && !compact.includes('name'),
);

const unreadable = parseOutput(compactAuditResult(auditResponse({ readable: false, score: null, band: null })));
check(
  'unreadable site reports a note instead of a fake zero',
  unreadable.readable === false && typeof unreadable.note === 'string' && unreadable.score === null,
);

const hugeUrl = 'https://example.com/' + 'x'.repeat(4000);
const capped = parseOutput(compactAuditResult(auditResponse({ url: { requested: hugeUrl, final: hugeUrl } })));
check(
  'long final url is capped in the output',
  typeof capped.url === 'string' && capped.url.length <= 301 && capped.url.endsWith('…'),
  `${String(capped.url).length} chars`,
);

// Патологический случай для страховки бюджета: поле, которое не влезет в вывод
// (сегодняшние поля так не умеют, но новые — смогут). Вывод обязан остаться
// валидным JSON, а не обрезанной строкой.
const pathological = compactAuditResult(
  auditResponse({
    topIssues: [{ id: ('x'.repeat(2000) as unknown) as never, points: 1, severity: 'high' }],
  }),
);
check(
  'oversized payload degrades to a valid object, not cut-off json',
  pathological.length <= AEO_AUDIT_MAX_OUTPUT_CHARS && parseOutput(pathological).truncated === true,
);

/* -------------------------------------------------------------------------- */
/* Обработчик                                                                  */
/* -------------------------------------------------------------------------- */

const calls: Array<{ url: string; signal?: AbortSignal }> = [];
const ok = await executeAeoAuditTool(
  { url: 'example.com' },
  {
    request: async (url, options) => {
      calls.push({ url, signal: options?.signal });
      return auditResponse();
    },
  },
);
check('handler calls the widget with the requested url', calls.length === 1 && calls[0].url === 'example.com');
check('handler returns the compact output', parseOutput(ok).score === 61);

const invalidArgs = await rejectsWith(() =>
  executeAeoAuditTool({ url: '' }, { request: async () => auditResponse() }),
);
check(
  'invalid arguments become a typed tool error',
  invalidArgs instanceof AeoAuditToolError && invalidArgs.code === 'invalid_arguments',
);

const failed = await rejectsWith(() =>
  executeAeoAuditTool(
    { url: 'example.com' },
    {
      request: async () => {
        throw new Error('Слишком много запросов. Попробуйте через несколько минут.');
      },
    },
  ),
);
check(
  'audit failure keeps the api message for the agent',
  failed instanceof AeoAuditToolError &&
    failed.code === 'audit_failed' &&
    failed.message.includes('Слишком много запросов'),
);

const aborted = new DOMException('cancelled', 'AbortError');
const abortResult = await rejectsWith(() =>
  executeAeoAuditTool(
    { url: 'example.com' },
    {
      request: async () => {
        throw aborted;
      },
    },
  ),
);
check(
  'cancellation is rethrown as-is, not wrapped as a failure',
  abortResult === aborted,
);

/* -------------------------------------------------------------------------- */
/* Мост                                                                        */
/* -------------------------------------------------------------------------- */

const missing = await rejectsWith(() => requestWidgetAudit('example.com'));
check(
  'bridge without a mounted widget fails with a clear error',
  missing instanceof WebMcpAuditUnavailableError,
);

const unregister = registerAuditRunner('aeo-audit-url', async () => auditResponse());
const bridged = await requestWidgetAudit('example.com');
check('bridge returns the widget result', bridged.score === 61);

unregister();
const afterUnregister = await rejectsWith(() => requestWidgetAudit('example.com'));
check('unregister removes the runner', afterUnregister instanceof WebMcpAuditUnavailableError);

// Отмена агентом: промис должен отклониться и не ждать таймаут.
const unregisterSlow = registerAuditRunner(
  'aeo-audit-url',
  () => new Promise<AuditResponse>(() => {}),
);
const controller = new AbortController();
const pending = rejectsWith(() => requestWidgetAudit('example.com', { signal: controller.signal }));
controller.abort();
const abortOutcome = await pending;
check(
  'agent cancellation rejects with AbortError instead of hanging',
  abortOutcome instanceof DOMException && abortOutcome.name === 'AbortError',
);
unregisterSlow();

/* -------------------------------------------------------------------------- */
/* Флаг                                                                        */
/* -------------------------------------------------------------------------- */

const savedFlag = process.env.WEBMCP_ENABLED;
const savedToken = process.env.WEBMCP_ORIGIN_TRIAL_TOKEN;

process.env.WEBMCP_ENABLED = 'true';
check('flag on when env is true', webmcpEnabled());

process.env.WEBMCP_ENABLED = '1';
check('flag is strict: only the literal "true" enables it', !webmcpEnabled());

delete process.env.WEBMCP_ENABLED;
check('flag off by default', !webmcpEnabled());

process.env.WEBMCP_ORIGIN_TRIAL_TOKEN = '  token-value  ';
check('origin trial token is trimmed', webmcpOriginTrialToken() === 'token-value');

delete process.env.WEBMCP_ORIGIN_TRIAL_TOKEN;
check('missing origin trial token is an empty string, not undefined', webmcpOriginTrialToken() === '');

if (savedFlag === undefined) delete process.env.WEBMCP_ENABLED;
else process.env.WEBMCP_ENABLED = savedFlag;
if (savedToken === undefined) delete process.env.WEBMCP_ORIGIN_TRIAL_TOKEN;
else process.env.WEBMCP_ORIGIN_TRIAL_TOKEN = savedToken;

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
