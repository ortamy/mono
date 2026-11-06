// Конкурентный апселл: чистые функции без сети и БД.
//
// Проверяем то, что легко сломать и дорого отлаживать в бою: нормализацию URL
// (ключ кэша и SSRF-поверхность), правило захвата скана (двойной сканер и
// бесконечные ретраи) и сборку сравнения (дельта, общие/уникальные проблемы).
import { readFileSync } from 'node:fs';

import { buildComparison } from '../lib/competitor/scan.ts';
import { isScanClaimable } from '../lib/competitor/reports.ts';
import type { CompetitorReport } from '../lib/competitor/types.ts';
import { isSameSite, normalizeCompetitorUrl, siteLabel } from '../lib/competitor/url.ts';
import type { AuditResponse, AuditTopIssue } from '../lib/aeo-audit/types.ts';
import { COMPETITOR_UPSELL_UI } from '../data/competitor-upsell.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const readMaybe = (rel: string) => {
  try {
    return readFileSync(new URL(rel, import.meta.url), 'utf8');
  } catch {
    return '';
  }
};

/* ------------------------------ нормализация URL --------------------------- */

check(
  'схема добавляется сама',
  normalizeCompetitorUrl('competitor.com') === 'https://competitor.com/',
);
check(
  'http сохраняется',
  normalizeCompetitorUrl('http://competitor.com/pricing') === 'http://competitor.com/pricing',
);
check('хеш отбрасывается', normalizeCompetitorUrl('https://a.com/x#y') === 'https://a.com/x');
check('пустая строка — null', normalizeCompetitorUrl('   ') === null);
check('javascript: не проходит', normalizeCompetitorUrl('javascript:alert(1)') === null);
check('data: не проходит', normalizeCompetitorUrl('data:text/html,x') === null);
check('localhost не проходит', normalizeCompetitorUrl('localhost') === null);
check('внутренний хост без точки не проходит', normalizeCompetitorUrl('intranet') === null);
check(
  'логин/пароль в URL не проходит',
  normalizeCompetitorUrl('https://trusted.com@evil.io') === null,
);
check('слишком длинный URL — null', normalizeCompetitorUrl(`https://a.com/${'x'.repeat(600)}`) === null);

check(
  'тот же сайт распознаётся по origin',
  isSameSite('https://example.com/page', 'http://www.example.com/other') === false &&
    isSameSite('https://example.com/a', 'https://example.com/b'),
);
check(
  'разные сайты не путаются',
  !isSameSite('https://example.com', 'https://example.org'),
);
check('подпись домена без www', siteLabel('https://www.rival.com/pricing') === 'rival.com');
check('подпись домена на мусоре не падает', siteLabel('not a url') === 'not a url');

/* ------------------------------ захват скана ------------------------------- */

const baseReport = (patch: Partial<CompetitorReport> = {}): CompetitorReport => ({
  id: 'rep-1',
  checkoutId: 'chk-1',
  auditSessionId: 'aud-1',
  auditUrl: 'https://mine.com',
  userScore: 64,
  competitorUrl: 'https://rival.com',
  competitorScore: null,
  comparisonData: null,
  scanStatus: 'pending',
  scanAttempts: 0,
  scanError: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  startedAt: null,
  completedAt: null,
  ...patch,
});

const now = new Date('2026-01-01T00:10:00.000Z');
check('новый pending можно взять', isScanClaimable(baseReport(), now, 3));
check(
  'свежий running — чужой воркер',
  !isScanClaimable(
    baseReport({ scanStatus: 'running', startedAt: '2026-01-01T00:09:00.000Z', scanAttempts: 1 }),
    now,
    3,
  ),
);
check(
  'протухший running перехватывается',
  isScanClaimable(
    baseReport({ scanStatus: 'running', startedAt: '2026-01-01T00:00:00.000Z', scanAttempts: 1 }),
    now,
    3,
  ),
);
check(
  'backoff после неудачи держит паузу',
  !isScanClaimable(
    baseReport({ scanStatus: 'pending', startedAt: '2026-01-01T00:09:45.000Z', scanAttempts: 1 }),
    now,
    3,
  ),
);
check(
  'после backoff скан повторяется',
  isScanClaimable(
    baseReport({ scanStatus: 'pending', startedAt: '2026-01-01T00:08:00.000Z', scanAttempts: 1 }),
    now,
    3,
  ),
);
check(
  'исчерпанные попытки не перезапускаются',
  !isScanClaimable(baseReport({ scanAttempts: 3 }), now, 3),
);
check(
  'completed не сканируется повторно',
  !isScanClaimable(baseReport({ scanStatus: 'completed' }), now, 3),
);
check(
  'failed не сканируется повторно',
  !isScanClaimable(baseReport({ scanStatus: 'failed', scanAttempts: 3 }), now, 3),
);

/* -------------------------------- сравнение -------------------------------- */

const issue = (id: AuditTopIssue['id'], points = 5): AuditTopIssue => ({
  id,
  points,
  severity: 'high',
});

const audit = (
  score: number | null,
  topIssues: AuditTopIssue[],
  band: AuditResponse['band'] = 'watch',
): AuditResponse => ({
  ok: true,
  checkedAt: '2026-01-01T00:00:00.000Z',
  url: { requested: 'https://x.com', final: 'https://x.com' },
  version: 'aeo-readiness-v1',
  readable: true,
  score,
  band,
  categories: [
    { id: 'discovery', weight: 18, points: 10 },
    { id: 'meta', weight: 14, points: 8 },
  ],
  checks: [],
  topIssues,
  meta: { httpStatus: 200, jsRendered: false, truncated: false },
});

const competitorAudit = audit(72, [issue('llms_txt'), issue('jsonld_faq'), issue('title')], 'stable');
const ownAudit = audit(64, [issue('llms_txt'), issue('title')], 'watch');

const comparison = buildComparison({
  own: ownAudit,
  ownScore: 64,
  competitor: competitorAudit,
});

check('дельта считается от баллов', comparison.delta === 8);
check('лидер — конкурент', comparison.leader === 'competitor');
check('общие проблемы найдены', comparison.sharedIssues.map((item) => item.id).join(',') === 'llms_txt,title');
check(
  'уникальная проблема конкурента найдена',
  comparison.competitorOnlyIssues.map((item) => item.id).join(',') === 'jsonld_faq',
);
check('у клиента уникальных проблем нет', comparison.userOnlyIssues.length === 0);
check(
  'категории сопоставлены по id',
  comparison.categories.length === 2 &&
    comparison.categories[0]?.user === 10 &&
    comparison.categories[0]?.competitor === 10,
);
check('версия рубрики записана', comparison.algorithmVersion === 'aeo-readiness-v1');
check('сравнение полное', comparison.note === null);

const userLeads = buildComparison({ own: ownAudit, ownScore: 80, competitor: competitorAudit });
check('отрицательная дельта — клиент впереди', userLeads.delta === -8 && userLeads.leader === 'user');

const tie = buildComparison({ own: ownAudit, ownScore: 72, competitor: competitorAudit });
check('равные баллы — ничья', tie.delta === 0 && tie.leader === 'tie');

const noOwn = buildComparison({ own: null, ownScore: 64, competitor: competitorAudit });
check('без своего скана балл из сессии', noOwn.userScore === 64 && noOwn.delta === 8);
check('без своего скана проблемы помечены как недоступные', noOwn.note === 'own_issues_unavailable');
check('без своего скана категорий нет', noOwn.categories.length === 0);
check(
  'без своего скана все проблемы конкурента — только его',
  noOwn.competitorOnlyIssues.length === 3,
);

const unreadable = buildComparison({
  own: null,
  ownScore: null,
  competitor: audit(72, [], 'stable'),
});
check('без баллов дельты нет', unreadable.delta === null && unreadable.leader === null);
check('без баллов сравнение невозможно', unreadable.note === 'user_unreadable');

/* --------------------------------- файлы ----------------------------------- */

const route = readMaybe('../app/api/competitor-report/route.ts');
check('роут отдаёт comparison только при completed', route.includes('completed ? report.comparisonData : null'));
check('роут не платит за неоплаченный счёт', route.includes('NOT_PAID'));

const scanSource = readMaybe('../lib/competitor/scan.ts');
check('скан идемпотентен через claim', scanSource.includes('claimCompetitorScan'));
check('скан чинит свой сайт best-effort', scanSource.includes('own audit failed'));

/* ---------------------------------- UI ------------------------------------- */

const modalSrc = readMaybe('../components/lead-gen/audit-result-modal.tsx');
check(
  'третья кнопка оффера открывает форму конкурента',
  modalSrc.includes("setView('competitor')") && modalSrc.includes('competitorCopy.cta'),
);
check(
  'модалка отдаёт competitorUrl в чекаут',
  modalSrc.includes(
    "competitorUrl={checkoutPlan === 'aeo_competitor' ? competitorUrl : null}",
  ),
);
check(
  'оплата конкурента ведёт на экран сравнения',
  modalSrc.includes('handleCompetitorPaid') &&
    modalSrc.includes("view === 'competitor-result'") &&
    modalSrc.includes('<CompetitorResult'),
);
check(
  'цены апселла берутся из каталога',
  modalSrc.includes("aeoServicePlanById('aeo_competitor')") &&
    modalSrc.includes("aeoServicePlanById('aeo_starter')"),
);
check(
  'шаг сбрасывается при закрытии и возврате',
  modalSrc.includes('resetFlows') &&
    modalSrc.includes('setCompetitorUrl(null)') &&
    modalSrc.includes('setCompetitorToken(null)'),
);

const formSrc = readMaybe('../components/lead-gen/competitor-form.tsx');
check('форма проверяет URL и свой сайт', formSrc.includes('function parseSite') && formSrc.includes('sameSiteError'));
check('форма отправляет нормализованный origin', formSrc.includes('onSubmit(parsed.origin)'));
check(
  'форма показывает цену из каталога',
  formSrc.includes("copy.submit.replace('{price}', priceLabel)"),
);

const resultSrc = readMaybe('../components/lead-gen/competitor-result.tsx');
check(
  'сравнение поллит competitor-report и останавливается',
  resultSrc.includes('/api/competitor-report?t=') &&
    resultSrc.includes("payload.scanStatus === 'completed'") &&
    resultSrc.includes("payload.scanStatus === 'failed'"),
);
check(
  'сравнение рисует две полосы и дельту',
  resultSrc.includes('ScoreBar') &&
    resultSrc.includes('deltaHeadline') &&
    resultSrc.includes('leadCompetitor'),
);
check(
  'сравнение показывает проблемы конкурента',
  resultSrc.includes('competitorOnlyIssues') && resultSrc.includes('meta.pain[lang]'),
);
check(
  'сравнение имеет загрузку, ошибку и повтор',
  resultSrc.includes('LoadingBody') && resultSrc.includes('FailedBody') && resultSrc.includes('onRetry'),
);

const checkoutSrc = readMaybe('../components/lead-gen/checkout-step.tsx');
check(
  'чекаут принимает конкурента и отдаёт токен после оплаты',
  checkoutSrc.includes('competitorUrl?: string | null') &&
    checkoutSrc.includes('onPaid?: (checkoutToken: string) => void') &&
    checkoutSrc.includes('onPaid(invoice.checkoutToken)'),
);
check(
  'чекаут показывает домен конкурента в чеке',
  checkoutSrc.includes('siteLabel(competitorUrl)'),
);

const ruCopy = COMPETITOR_UPSELL_UI.ru;
const enCopy = COMPETITOR_UPSELL_UI.en;
check(
  'копия RU/EN описывает одинаковый набор полей',
  Object.keys(ruCopy).sort().join(',') === Object.keys(enCopy).sort().join(','),
);
check(
  'EN-копия конкурентного апселла без кириллицы',
  !/[А-Яа-яЁё]/.test(JSON.stringify(enCopy)),
);
check(
  'цена в подписях — плейсхолдер, а не хардкод',
  ruCopy.cta.includes('{price}') &&
    enCopy.cta.includes('{price}') &&
    ruCopy.submit.includes('{price}') &&
    ruCopy.fixCta.includes('{price}') &&
    !ruCopy.cta.includes('$'),
);
check(
  'копия знает и лидерство конкурента, и лидерство клиента',
  ruCopy.leadCompetitor.includes('{delta}') &&
    ruCopy.leadUser.includes('{delta}') &&
    enCopy.leadCompetitor.includes('{delta}') &&
    enCopy.leadUser.includes('{delta}'),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
