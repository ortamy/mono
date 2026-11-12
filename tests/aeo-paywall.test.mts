// Пейволл технического отчёта: тир доступа, обрезка `checks` и ключ кэша.
//
// Контракт — чистые функции в `lib/aeo-audit/paywall.ts`, без сети и БД.
// Доказываем три вещи, ради которых он существует:
//   • гость не получает 24 проверки, но получает бизнес-слой (оценка, полоса,
//     категории, топ-проблемы) — бесплатная вкладка должна работать;
//   • админ получает всё: пейволл не имеет права урезать владельца;
//   • кэш аудита не может отдать админский ответ гостю — ключ включает тир.
import { CHECKS } from '../lib/aeo-audit/rubric.ts';
import {
  auditAccessOf,
  auditCacheKey,
  isAdminAccess,
  withAuditAccess,
} from '../lib/aeo-audit/paywall.ts';
import type { AuditCheckResult, AuditResponse } from '../lib/aeo-audit/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/** Полный ответ сканера: 24 настоящие проверки рубрики и бизнес-слой. */
function fullResponse(): AuditResponse {
  const checks: AuditCheckResult[] = CHECKS.map((definition) => ({
    id: definition.id,
    category: definition.category,
    weight: definition.weight,
    points: definition.weight,
    status: 'pass',
    evidence: `${definition.id} ok`,
  }));

  return {
    ok: true,
    version: '2026.11',
    readable: true,
    score: 84,
    band: 'strong',
    categories: [{ id: 'meta', weight: 10, points: 8 }],
    checks,
    topIssues: [{ id: 'title', points: 3, severity: 'high' }],
    meta: { httpStatus: 200, jsRendered: false, truncated: false },
    checkedAt: '2026-11-12T02:00:00.000Z',
    url: { requested: 'https://clinic.ge', final: 'https://clinic.ge/' },
    visibility: null,
  };
}

/* -------------------------------- тир ----------------------------------- */

check('тир: безлимит сканера — админ', auditAccessOf(true) === 'admin');
check('тир: обычный посетитель — гость', auditAccessOf(false) === 'guest');

/* -------------------------------- кэш ----------------------------------- */

const origin = 'https://clinic.ge';
const adminKey = auditCacheKey(origin, 'admin');
const guestKey = auditCacheKey(origin, 'guest');
check(
  'кэш: ключи админа и гостя не совпадают и оба привязаны к origin',
  adminKey !== guestKey &&
    adminKey.startsWith(origin) &&
    guestKey.startsWith(origin) &&
    adminKey.includes('admin') &&
    guestKey.includes('guest'),
  `${adminKey} / ${guestKey}`,
);
const b2aKey = auditCacheKey(origin, 'guest', 'b2a-readiness');
check(
  'кэш: профиль входит в ключ, B2A не смешивается с AEO',
  b2aKey !== guestKey &&
    b2aKey.startsWith(origin) &&
    b2aKey.includes('guest') &&
    b2aKey.includes('b2a-readiness'),
  `${b2aKey} / ${guestKey}`,
);

/* ------------------------------ обрезка --------------------------------- */

const full = fullResponse();
check('исходный ответ: 24 проверки', full.checks.length === 24, `${full.checks.length} checks`);

const adminView = withAuditAccess(full, 'admin');
check(
  'админ: все 24 проверки и тир в ответе',
  adminView.access === 'admin' &&
    adminView.checks.length === 24 &&
    adminView.checks.every((item, index) => item.id === full.checks[index]?.id),
  `${adminView.checks.length} checks`,
);

const guestView = withAuditAccess(full, 'guest');
check(
  'гость: проверок нет, тир guest',
  guestView.access === 'guest' && guestView.checks.length === 0,
  `${guestView.checks.length} checks`,
);
check(
  'гость: бизнес-слой остаётся целым',
  guestView.score === full.score &&
    guestView.band === full.band &&
    guestView.readable === full.readable &&
    guestView.version === full.version &&
    guestView.checkedAt === full.checkedAt &&
    guestView.meta.httpStatus === full.meta.httpStatus &&
    guestView.url.final === full.url.final &&
    guestView.categories.length === full.categories.length &&
    guestView.topIssues.length === full.topIssues.length &&
    guestView.topIssues[0]?.id === full.topIssues[0]?.id,
);
check(
  'обрезка не мутирует исходный ответ',
  full.checks.length === 24 && full.access === undefined,
);
check(
  'обрезка возвращает новый объект, а не тот же самый',
  guestView !== full && adminView !== full,
);

/* ------------------------- доверие к непривычному ------------------------ */

// `access` приходит из сети и необязателен. Админ — только точное `'admin'`:
// старый ответ, прокси или подделанный JSON не должны открывать платный слой.
check(
  'клиент: админ только по точному значению',
  isAdminAccess('admin') === true &&
    isAdminAccess('guest') === false &&
    isAdminAccess(undefined) === false &&
    isAdminAccess(null) === false &&
    isAdminAccess(true) === false &&
    isAdminAccess('TRUE') === false &&
    isAdminAccess('Admin') === false,
);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
