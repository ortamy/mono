// Phase B: срок аддона, follow-up по шагам и клиентские артефакты.
//
// Тест держит три границы, которые легко сломать незаметно:
//   1. истёкший аддон уступает сегменту, но не стирает выданный уровень;
//   2. follow-up не пишется без одобренного предыдущего шага и без Super Smart;
//   3. артефакты читаются только своим аккаунтом, а гейт стоит на сервере.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const { intelligenceExpired, intelligenceLevelOf } = await import('../lib/accounts/types.ts');
const sequence = await import('../lib/outreach/sequence.ts');
const { buildHunterPrompt, hunterSystemPrompt, outreachDedupeKey } =
  await import('../lib/outreach/prompt.ts');

const prospect = {
  id: '11111111-1111-4111-8111-111111111111',
  campaign: 'test',
  companyName: 'Smile Studio',
  city: 'Tbilisi',
  category: 'dental',
  website: 'https://smile.example',
  email: 'owner@smile.example',
  phone: '+995555000000',
  instagram: '@smile',
  locale: 'ru' as const,
  siteTitle: 'Smile Studio',
  siteDescription: 'Стоматология в Тбилиси',
  notes: '',
  status: 'new' as const,
  dedupeKey: 'smile.example',
  createdAt: '2026-01-01T00:00:00.000Z',
  enrichedAt: null,
};

/* ── 1. Срок аддона ───────────────────────────────────────────────────────── */

check('no expiry means the paid level stays', intelligenceLevelOf('mindful', 'smb', null) === 'mindful');
check(
  'a future expiry keeps the paid level',
  intelligenceLevelOf('super-smart', 'smb', '2099-01-01T00:00:00.000Z') === 'super-smart',
);
check(
  'an expired add-on falls back to the segment',
  intelligenceLevelOf('super-smart', 'mid', '2020-01-01T00:00:00.000Z') === 'mindful',
);
check(
  'an expired add-on on Enterprise falls back to super-smart',
  intelligenceLevelOf('mindful', 'enterprise', '2020-01-01T00:00:00.000Z') === 'super-smart',
);
check('empty expiry is not an error', intelligenceExpired('') === false);
check('malformed expiry fails closed', intelligenceExpired('not-a-date') === true);
check(
  'expiry is checked at the given moment',
  intelligenceExpired('2026-01-01T00:00:00.000Z', Date.parse('2025-12-31T23:59:59.000Z')) === false,
);

const migration071 = read('supabase/migrations/071_intelligence_addon_lifecycle.sql');
check('migration 071 adds the expiry column', /intelligence_expires_at timestamptz/.test(migration071));
check('migration 071 creates tenant artifacts', /create table if not exists public\.account_intelligence/.test(migration071));
check('migration 071 indexes follow-up history', /action_queue_prospect_idx/.test(migration071));
check('migration 071 records itself', /values \('071', '071_intelligence_addon_lifecycle'\)/.test(migration071));
check('migration 071 has no JSDoc comments', !migration071.includes('/**'));
check(
  'migration ledger knows 071',
  /071_intelligence_addon_lifecycle/.test(read('supabase/migrations/042_migration_guardian.sql')),
);
check(
  'admin route accepts an expiry',
  /expiresAt/.test(read('app/api/admin/accounts/intelligence/route.ts')),
);
check(
  'settings shows the expiry',
  /intelligenceExpiresAt/.test(read('components/dashboard/settings-panel.tsx')),
);

/* ── 2. Последовательность follow-up ──────────────────────────────────────── */

check('step 1 has a follow-up', sequence.nextOutreachStep(1) === 2);
check('step 2 has a follow-up', sequence.nextOutreachStep(2) === 3);
check('step 3 is final', sequence.nextOutreachStep(3) === null);
check('step validation rejects zero', sequence.isOutreachStep(0) === false);
check('step validation rejects four', sequence.isOutreachStep(4) === false);
check('follow-up delay differs by step', sequence.followUpDelayMs(2) !== sequence.followUpDelayMs(3));
check(
  'step 2 is due after three days',
  sequence.isFollowUpDue('2026-01-01T00:00:00.000Z', 2, Date.parse('2026-01-04T00:00:01.000Z')) === true,
);
check(
  'step 2 is not due after one day',
  sequence.isFollowUpDue('2026-01-01T00:00:00.000Z', 2, Date.parse('2026-01-02T00:00:00.000Z')) === false,
);
check('step 2 key differs from step 1', outreachDedupeKey({ ...prospect }, 2) !== outreachDedupeKey({ ...prospect }, 1));

/* ── 3. Промпт follow-up ──────────────────────────────────────────────────── */

const step1 = hunterSystemPrompt('ru', false, 'super-smart', 1);
const step2 = hunterSystemPrompt('ru', false, 'super-smart', 2);
const step3 = hunterSystemPrompt('ru', false, 'super-smart', 3);
check('step 1 prompt has no follow-up override', !step1.includes('FOLLOW-UP OVERRIDE'));
check('step 2 prompt forbids the first-touch script', step2.includes('FOLLOW-UP OVERRIDE') && step2.includes('does NOT apply'));
check('step 2 prompt asks for one new thing', step2.includes('exactly ONE new thing'));
check('step 2 prompt forbids guilt', step2.includes('No guilt'));
check('step 3 prompt closes the loop', step3.includes('FINAL follow-up'));
check('follow-up prompt keeps the 600 char cap', step2.includes('600 characters'));
check(
  'follow-up prompt keeps the three-language contract',
  step2.includes('All three language blocks are still required') &&
    step2.includes('[GEORGIAN_TRANSLATION_NEEDED]'),
);
check('follow-up prompt forbids a second link', step2.includes('The link belongs to step 1 only'));

const withTouch = buildHunterPrompt(prospect, '', null, {
  level: 'super-smart',
  step: 2,
  previousTouch: 'Первое письмо про ChatGPT.',
});
check('super-smart follow-up sees the previous touch', withTouch.user.includes('PREVIOUS_TOUCH'));
check('super-smart follow-up keeps the touch body', withTouch.user.includes('Первое письмо про ChatGPT.'));
const standardFollowUp = buildHunterPrompt(prospect, '', null, {
  level: 'mindful',
  step: 2,
  previousTouch: 'Первое письмо про ChatGPT.',
});
check('mindful follow-up does not see the previous touch', !standardFollowUp.user.includes('Первое письмо про ChatGPT.'));

/* ── 4. Гейт follow-up ────────────────────────────────────────────────────── */

const { draftBatch } = await import('../lib/outreach/hunter.ts');
let gated = false;
try {
  await draftBatch({ followUp: true, level: 'mindful', limit: 1 });
} catch (error) {
  gated = error instanceof Error && /Super Smart/.test(error.message);
}
check('follow-up is refused below Super Smart', gated);

const { formatOutreachSummary, readOutreachRunOptions } = await import('../lib/outreach/admin-run.ts');
check('run options default to no follow-up', readOutreachRunOptions().followUp === false);
const summary = formatOutreachSummary(
  {
    items: [],
    created: 0,
    existing: 0,
    preview: 0,
    failed: 0,
    skipped: 0,
    awaiting: 2,
    notDue: 3,
    completed: 1,
    partial: false,
    stoppedReason: null,
  },
  { ...readOutreachRunOptions(), followUp: true, level: 'super-smart' },
);
check('follow-up summary names the awaiting count', summary.includes('ждут первого одобрения 2'));
check('follow-up summary names the delay count', summary.includes('ещё не по сроку 3'));
check('follow-up summary names the finished sequences', summary.includes('финал уже одобрен 1'));

/* ── 5. Артефакты: нормализация и файловый стор ───────────────────────────── */

const temp = mkdtempSync(join(tmpdir(), 'mono-intel-'));
process.env.MONO_ACCOUNT_INTELLIGENCE_FILE = join(temp, 'artifacts.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const artifacts = await import('../lib/intelligence/artifacts.ts');
const normalized = artifacts.normalizeCompetitors([
  { name: '  Clinic A ', website: 'https://a.example/', finding: 'Находится первым в ChatGPT' },
  { name: '', finding: 'мусор' },
  { name: 'B', website: 'javascript:alert(1)', finding: 'Второй ответ' },
]);
check('competitor names are trimmed', normalized[0]?.name === 'Clinic A');
check('broken competitor is dropped', normalized.length === 2);
check('javascript URL is dropped', normalized[1]?.website === '');
check(
  'competitors are capped at six',
  artifacts.normalizeCompetitors(
    Array.from({ length: 9 }, (_, index) => ({ name: `C${index}`, finding: 'f' })),
  ).length === 6,
);

const audit = artifacts.normalizeVisualAudit({
  capturedAt: '2026-01-01T00:00:00.000Z',
  sourceUrl: 'https://clinic.example/',
  findings: ['Нет записи на первом экране', '  ', 'Телефон не виден'],
  signals: ['Нет чат-виджета'],
  error: null,
});
check('audit findings are cleaned', audit?.findings.length === 2 && audit.findings[0] === 'Нет записи на первом экране');
check('audit source URL survives', audit?.sourceUrl === 'https://clinic.example/');

await artifacts.saveVisualAudit('11111111-1111-4111-8111-111111111111', audit);
await artifacts.saveCompetitors('11111111-1111-4111-8111-111111111111', normalized);
const stored = await artifacts.readArtifacts('11111111-1111-4111-8111-111111111111');
check('audit round-trips through the file store', stored.visualAudit?.findings.length === 2);
check('competitors round-trip through the file store', stored.competitors.length === 2);
const other = await artifacts.readArtifacts('22222222-2222-4222-8222-222222222222');
check('artifacts are scoped to one account', other.visualAudit === null && other.competitors.length === 0);

rmSync(temp, { recursive: true, force: true });

/* ── 6. Роуты и UI ────────────────────────────────────────────────────────── */

const dashboardRoute = read('app/api/dashboard/intelligence/route.ts');
check('client route takes the account from the session', dashboardRoute.includes('accountByToken'));
check('client route ignores an accountId from the query', !/searchParams\.get\('accountId'\)/.test(dashboardRoute));
check('client route gates the visual audit', /featureUnlocked\(level, 'visual-audit'\)/.test(dashboardRoute));
check('client route gates competitors', /featureUnlocked\(level, 'competitor-analysis'\)/.test(dashboardRoute));

const adminArtifactsRoute = read('app/api/admin/accounts/intelligence/artifacts/route.ts');
check('admin artifacts route requires the admin session', adminArtifactsRoute.includes('adminRequestLogin'));
check('admin audit route is level-gated', /featureUnlocked\(level, 'visual-audit'\)/.test(adminArtifactsRoute));
check('admin audit route never stores shots', /persistShots/.test(read('lib/intelligence/visual-audit.ts')));

const dashboardPanel = read('components/dashboard/intelligence-artifacts.tsx');
check('dashboard panel renders findings and competitors', dashboardPanel.includes('intelligenceFindings') && dashboardPanel.includes('intelligenceCompetitors'));
check('settings panel includes the artifacts component', read('components/dashboard/settings-panel.tsx').includes('<IntelligenceArtifacts />'));
check('admin drawer has the audit button', read('components/admin/account-drawer.tsx').includes('runAdminVisualAudit'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
