// Демо/тестовые данные не должны попадать в метрики админки.
//
// Регрессия, которую ловим:
//   • сидовые заявки (`source = 'demo-seed'` и `payload.demo`) считались в
//     «Лидах за 30 дней», в графике и в компоненте роста health score;
//   • демо-кабинет (demo@clinic.ge) и его журнал добавляли аккаунт в
//     знаменатель конверсии, воронку и «активность», а выручка могла поймать
//     его платежи;
//   • при этом настоящий источник `demo` (брони с витрин /demo/*) обязан
//     оставаться в метриках — иначе фильтр выкинет живые заявки.
//
// Тест работает на файловом сторе: `mono` считает Supabase-режимом только при
// наличии SUPABASE_URL/SERVICE_KEY, поэтому env сбрасываем до импорта модулей
// (они читают пути и режим на уровне модуля).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mono-admin-metrics-'));
const leadsFile = join(dir, 'leads.json');
const accountsFile = join(dir, 'accounts.json');
const paymentsFile = join(dir, 'payments.json');
const actionsFile = join(dir, 'admin-actions.json');
const foundFile = join(dir, 'found-chats.json');
const chatDir = join(dir, 'chat');
const agentsDir = join(dir, 'agents');
mkdirSync(chatDir, { recursive: true });
mkdirSync(agentsDir, { recursive: true });

process.env.MONO_LEADS_STORE = leadsFile;
process.env.MONO_ACCOUNT_STORE = accountsFile;
process.env.MONO_PAYMENTS_STORE = paymentsFile;
process.env.MONO_ADMIN_ACTIONS_STORE = actionsFile;
process.env.MONO_FOUND_CHATS_STORE = foundFile;
process.env.MONO_CHAT_DIR = chatDir;
process.env.MONO_AGENTS_STORE_DIR = agentsDir;
// Файловый режим: иначе метрики пойдут в Supabase и тест станет сетевым.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

const now = Date.now();
const minutesAgo = (minutes: number): string => new Date(now - minutes * 60_000).toISOString();
const daysFromNow = (days: number): string => new Date(now + days * 24 * 60 * 60 * 1000).toISOString();

const DEMO_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';
const REAL_ACCOUNT_ID = '00000000-0000-4000-8000-000000000002';

/** Заявка в форме файлового стора (`AdminLead`). */
function lead(id: string, source: string, minutes: number, payload: Record<string, unknown> | null = null) {
  return {
    id,
    accountId: null,
    clientName: null,
    name: `Lead ${id}`,
    phone: '+995555000000',
    service: null,
    goal: null,
    visitDate: null,
    source,
    status: 'new',
    notes: null,
    createdAt: minutesAgo(minutes),
    payload,
  };
}

// 4 настоящие заявки (2 в текущем окне, 2 в прошлом) + 4 демо/тестовые в
// текущем окне. Настоящий источник `demo` (бронь с витрины) обязан считаться.
writeFileSync(
  leadsFile,
  `${JSON.stringify(
    [
      lead('11111111-1111-4111-8111-111111111111', 'landing', 10),
      // Реальная бронь с /demo/*: source='demo' НЕ является демо-данными.
      lead('33333333-3333-4333-8333-333333333333', 'demo', 30),
      lead('44444444-4444-4444-8444-444444444444', 'demo-seed', 40, { demo_seed: true }),
      lead('55555555-5555-4555-8555-555555555555', 'demo-seed', 50, { demo_seed: true }),
      lead('66666666-6666-4666-8666-666666666666', 'test-e2e', 60),
      lead('77777777-7777-4777-8777-777777777777', 'widget-pilot', 70, { demo: true }),
      lead('88888888-8888-4888-8888-888888888888', 'landing', 35 * 24 * 60),
      lead('99999999-9999-4999-8999-999999999999', 'widget', 36 * 24 * 60),
    ],
    null,
    2,
  )}\n`,
  'utf8',
);

// Демо-кабинет с платным тарифом (чтобы доказать: MRR его не видит) и один
// настоящий бесплатный аккаунт.
writeFileSync(
  accountsFile,
  `${JSON.stringify(
    {
      accounts: [
        {
          id: DEMO_ACCOUNT_ID,
          email: 'demo@clinic.ge',
          clinicName: 'Dental House Tbilisi',
          domain: '',
          apiKey: 'sk_live_demo0000000000000000000000000000',
          knowledge: '',
          plan: 'growth',
          createdAt: minutesAgo(120),
          onboarding: { clinicName: true, knowledge: false, snippet: false },
          widgetEnabled: true,
          blocked: false,
          planExpiresAt: daysFromNow(20),
        },
        {
          id: REAL_ACCOUNT_ID,
          email: 'owner@clinic.ge',
          clinicName: 'Real Clinic',
          domain: 'clinic.ge',
          apiKey: 'sk_live_real0000000000000000000000000000',
          knowledge: '',
          plan: 'free',
          createdAt: minutesAgo(180),
          onboarding: { clinicName: true, knowledge: false, snippet: false },
          widgetEnabled: true,
          blocked: false,
          planExpiresAt: null,
        },
      ],
      sessions: {},
      chatLogs: [
        {
          id: 'demo-log',
          clientId: DEMO_ACCOUNT_ID,
          dialogId: 'demo-cleaning',
          role: 'user',
          message: 'Сколько стоит чистка?',
          createdAt: minutesAgo(5),
        },
        {
          id: 'real-log',
          clientId: REAL_ACCOUNT_ID,
          dialogId: 'real-dialog',
          role: 'user',
          message: 'Здравствуйте',
          createdAt: minutesAgo(6),
        },
      ],
    },
    null,
    2,
  )}\n`,
  'utf8',
);

const { buildAdminMetrics } = await import('../lib/admin/metrics.ts');
const { listLeadsFiltered, countNewLeads } = await import('../lib/leads/server.ts');
const { isDemoLead, isDemoLeadSource } = await import('../lib/leads/demo.ts');
const { isDemoAccountEmail } = await import('../lib/accounts/demo.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// --- 1. Предикаты ----------------------------------------------------------
check('isDemoLeadSource: demo-seed', isDemoLeadSource('demo-seed') === true);
check('isDemoLeadSource: test-e2e', isDemoLeadSource('test-e2e') === true);
check('isDemoLeadSource: пусто', isDemoLeadSource('') === false);
check('isDemoLeadSource: null', isDemoLeadSource(null) === false);
check('source=demo — реальная бронь, не демо', isDemoLeadSource('demo') === false);
check('source=widget-pilot без payload — реальный', isDemoLeadSource('widget-pilot') === false);
check(
  'payload.demo помечает заявку',
  isDemoLead({ source: 'widget-pilot', payload: { demo: true } }) === true,
);
check('isDemoAccountEmail: demo@clinic.ge', isDemoAccountEmail('demo@clinic.ge') === true);
check('isDemoAccountEmail: регистр не важен', isDemoAccountEmail(' DEMO@clinic.ge ') === true);
check('isDemoAccountEmail: живой клиент', isDemoAccountEmail('owner@clinic.ge') === false);

// --- 2. Счётчики заявок ---------------------------------------------------
// За 24 часа: одна настоящая (10 минут назад) + одна бронь с витрины /demo.
const realLeads24h = await countNewLeads(24);
check('countNewLeads не считает демо/тест', realLeads24h === 2, String(realLeads24h));
const allLeads24h = await countNewLeads(24, null, { includeDemo: true });
check('countNewLeads(includeDemo) видит все 6', allLeads24h === 6, String(allLeads24h));

// --- 3. Таблица заявок остаётся полной (демо видно, но помечено) -----------
const tableRows = await listLeadsFiltered({ limit: 50 });
check('таблица заявок показывает демо-строки', tableRows.length === 8, String(tableRows.length));
const demoRowsInTable = tableRows.filter((row) => isDemoLead(row));
check('в таблице ровно 4 помеченные строки', demoRowsInTable.length === 4, String(demoRowsInTable.length));

// --- 4. Метрики -----------------------------------------------------------
const metrics = await buildAdminMetrics();

check('kpi.leads не считает демо/тест', metrics.kpi.leads.current === 2, String(metrics.kpi.leads.current));
check(
  'kpi.leads сравнивает с прошлым окном',
  metrics.kpi.leads.previous === 2 && metrics.kpi.leads.deltaPct === 0,
  `${metrics.kpi.leads.previous}/${metrics.kpi.leads.deltaPct}`,
);
check(
  'excludedDemoLeads показывает вычтенное',
  metrics.excludedDemoLeads === 4,
  String(metrics.excludedDemoLeads),
);
const seriesLeads = metrics.series.leads.reduce((total, point) => total + point.value, 0);
check('график лидов не считает демо/тест', seriesLeads === 2, String(seriesLeads));
check('демо-кабинет не в MRR', metrics.kpi.mrr.current === 0, String(metrics.kpi.mrr.current));
check(
  'демо-кабинет не в платных клиентах',
  metrics.kpi.paidClients.current === 0,
  String(metrics.kpi.paidClients.current),
);
check(
  'демо-кабинет не в знаменателе конверсии',
  metrics.kpi.paidClients.conversionPct === 0,
  String(metrics.kpi.paidClients.conversionPct),
);
check('totalAccounts без демо-кабинета', metrics.health.totalAccounts === 1, String(metrics.health.totalAccounts));
check('воронка без демо-кабинета', metrics.funnel[0]?.count === 1, String(metrics.funnel[0]?.count));
check(
  'диалоги демо-кабинета не считаются',
  metrics.kpi.dialogs.current === 1,
  String(metrics.kpi.dialogs.current),
);
check(
  'активные аккаунты без демо-кабинета',
  metrics.kpi.activeAccounts.current === 1,
  String(metrics.kpi.activeAccounts.current),
);

// Если бы демо-лиды попадали в расчёт, текущее окно было бы 6 против 2 в
// прошлом (+200%) и lead-компонент дал бы 100 → growth 75. По реальным лидам
// динамика нулевая → 50, и это доказывает, что фильтр дошёл до health score.
const growth = metrics.health.components.find((component) => component.id === 'growth');
check('growth считается по реальным лидам', growth?.score === 50, String(growth?.score));
check('growth не помечен как неполный', growth?.insufficientData === false);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
