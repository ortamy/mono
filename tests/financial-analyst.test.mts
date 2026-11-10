// «AI Financial Analyst» (`ai-financial-analyst`, миграция 098): продаваемая
// роль витрины, системный промпт, бриф вводных и HITL-черновик в Action Queue.
//
// Сеть и Supabase не нужны: `MONO_AGENTS_STORE_DIR` смотрит в temp-каталог,
// поэтому `draftAction`/`executeAction` работают на файловом сторе.
//
// Проверяется то, что ломается молча:
//   1. дрейф текстов между кодом, миграцией 098 и файловым сидом витрины;
//   2. контракт ответа: без P&L, Cash Flow, Unit Economics и резюме для
//      инвестора модель нельзя отдавать партнёру, а без вводных — нельзя считать;
//   3. HITL: черновик создаётся, партнёр его правит, Approve ничего не
//      отправляет клиенту, а авто-одобрение запрещено кодом и БД.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const dir = mkdtempSync(join(tmpdir(), 'mono-financial-analyst-'));
process.env.MONO_AGENTS_STORE_DIR = dir;
process.env.MONO_PROMPTBOOKS_STORE_DIR = dir;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.VIBECODE_API_KEY;

const read = (rel: string): string =>
  readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

try {
  const role = await import('../lib/agents/prompts/financial-analyst.ts');
  const registry = await import('../lib/agents/prompts/index.ts');
  const types = await import('../lib/agents/types.ts');
  const briefs = await import('../lib/agents/briefs.ts');
  const actionTypes = await import('../lib/agents/action-types.ts');
  const actionPolicy = await import('../lib/agents/action-policy.ts');
  const toolBoundary = await import('../lib/agents/tool-boundary.ts');
  const actionTools = await import('../lib/agents/tools/action-tools.ts');
  const marketplaceSeed = await import('../data/marketplace.ts');

  const migration = read('../supabase/migrations/098_ai_financial_analyst.sql');
  const ledger = read('../supabase/migrations/042_migration_guardian.sql');
  const runRoute = read('../app/api/admin/agents/run/route.ts');
  const queueRoute = read('../app/api/admin/action-queue/route.ts');
  const approvalsRoute = read('../app/api/dashboard/approvals/route.ts');

  const validBrief = {
    business:
      'Сервис записи в грузинские клиники: пациент выбирает клинику и время, клиника платит подписку за календарь и CRM.',
    numbers: 'MRR $12 000, 40 клиник, ARPU $300, CAC $900, burn $9 000/мес, cash $60 000, churn 2%/мес.',
    currency: 'USD' as const,
    horizonMonths: 12,
    note: 'Готовим модель для pre-seed раунда на $400 000.',
  };

  /* --------------------------- реестр ролей ------------------------------- */

  check(
    'role is registered in ROLE_SEEDS',
    registry.ROLE_SEEDS.some((seed) => seed.slug === types.FINANCIAL_ANALYST_SLUG),
  );
  const spec = registry.rolePromptFor(types.FINANCIAL_ANALYST_SLUG);
  check(
    'role prompt has a 4 800-token budget and low temperature',
    spec !== null && spec.maxTokens === 4_800 && spec.temperature === 0.2,
  );
  check(
    'role description fits the 400-char one-line budget',
    role.FINANCIAL_ANALYST_DESCRIPTION.length <= 400,
    String(role.FINANCIAL_ANALYST_DESCRIPTION.length),
  );
  check(
    'task instruction fits the 1 000-char config limit',
    role.FINANCIAL_ANALYST_INSTRUCTION.length <= 1_000,
    String(role.FINANCIAL_ANALYST_INSTRUCTION.length),
  );
  check(
    'role is not orchestratable: the plan has no brief',
    (types.NON_ORCHESTRATABLE_AGENT_SLUGS as readonly string[]).includes(
      types.FINANCIAL_ANALYST_SLUG,
    ),
  );

  /* ------------------------------ промпт ---------------------------------- */

  const withBrief = role.buildFinancialAnalystPrompt({
    agent: {
      id: 'agent-1',
      slug: types.FINANCIAL_ANALYST_SLUG,
      name: role.FINANCIAL_ANALYST_NAME,
      description: role.FINANCIAL_ANALYST_DESCRIPTION,
      category: 'client',
    } as never,
    taskName: role.FINANCIAL_ANALYST_TASK_NAME,
    role: role.FINANCIAL_ANALYST_DESCRIPTION,
    instruction: role.FINANCIAL_ANALYST_INSTRUCTION,
    brief: validBrief as never,
    tenant: null,
    data: null,
  });

  for (const section of [
    '## Паспорт модели',
    '## Допущения',
    '## P&L',
    '## Cash Flow',
    '## Unit Economics',
    '## Сценарии',
    '## Риски и проверки',
    '## Резюме для инвестора',
    '## Handoff',
    '## Ограничения',
  ]) {
    check(`system prompt requires ${section}`, withBrief.system.includes(section));
  }
  for (const tagged of ['[ВВОД]', '[ИСТОРИЯ]', '[РАСЧЁТ]', '[ОЦЕНКА]']) {
    check(`system prompt requires the ${tagged} source tag`, withBrief.system.includes(tagged));
  }
  check(
    'system prompt forbids sending the result to the client',
    withBrief.system.includes('ничего не отправляешь') &&
      withBrief.system.includes('Action Queue') &&
      withBrief.system.includes('партнёр'),
  );
  check(
    'system prompt forbids inventing numbers',
    withBrief.system.includes('Не выдумывай') || withBrief.system.includes('не выдумывай'),
  );
  check(
    'brief goes into the user message as untrusted data',
    withBrief.user.includes('BRIEF_START') &&
      withBrief.user.includes('MRR $12 000') &&
      withBrief.user.includes('pre-seed'),
  );
  check(
    'brief data never leaks into the system prompt',
    !withBrief.system.includes('MRR $12 000'),
  );

  const withoutBrief = role.buildFinancialAnalystPrompt({
    agent: { slug: types.FINANCIAL_ANALYST_SLUG } as never,
    taskName: role.FINANCIAL_ANALYST_TASK_NAME,
    role: role.FINANCIAL_ANALYST_DESCRIPTION,
    instruction: role.FINANCIAL_ANALYST_INSTRUCTION,
    brief: null,
    tenant: null,
    data: null,
  });
  check(
    'without a brief the role asks for inputs instead of inventing a business',
    withoutBrief.user.includes('Нужны вводные данные'),
  );
  check(
    'fallback client context is reported, not silently replaced by the studio',
    (() => {
      const withFallbackTenant = role.buildFinancialAnalystPrompt({
        agent: { slug: types.FINANCIAL_ANALYST_SLUG } as never,
        taskName: '',
        role: role.FINANCIAL_ANALYST_DESCRIPTION,
        instruction: '',
        brief: validBrief as never,
        tenant: { accountId: null, businessName: '', websiteUrl: 'https://getmono.site', knowledge: '', source: 'fallback' },
        data: null,
      });
      return (
        withFallbackTenant.user.includes('CLIENT_CONTEXT_START') &&
        withFallbackTenant.user.includes('Клиент не выбран')
      );
    })(),
  );

  /* ------------------------- страховка полноты ---------------------------- */

  const complete = [
    '## Паспорт модели',
    '## Допущения',
    '## P&L',
    '## Cash Flow',
    '## Unit Economics',
    '## Сценарии',
    '## Риски и проверки',
    '## Резюме для инвестора',
    '## Handoff',
    '## Ограничения',
  ].join('\n');
  check(
    'complete model is left untouched',
    role.ensureFinancialAnalystSections(complete) === complete,
  );
  const truncated = role.ensureFinancialAnalystSections('## Паспорт модели\n\n## P&L\n\n42');
  check(
    'truncated model is flagged before it reaches the partner',
    truncated.startsWith('> ⚠️ Модель неполная') && truncated.includes('«## Cash Flow»'),
  );
  check('empty answer is not flagged', role.ensureFinancialAnalystSections('   ') === '');

  /* ------------------------------- бриф ----------------------------------- */

  check(
    'valid brief parses for the role',
    briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, validBrief).ok === true,
  );
  check(
    'brief without numbers is rejected',
    briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, {
      ...validBrief,
      numbers: '12',
    }).ok === false,
  );
  check(
    'brief with an unknown currency is rejected',
    briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, {
      ...validBrief,
      currency: 'BTC',
    }).ok === false,
  );
  check(
    'brief horizon is bounded to 3..24 months',
    briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, { ...validBrief, horizonMonths: 2 })
      .ok === false &&
      briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, {
        ...validBrief,
        horizonMonths: 25,
      }).ok === false &&
      briefs.parseBriefForAgent(types.FINANCIAL_ANALYST_SLUG, {
        ...validBrief,
        horizonMonths: 18,
      }).ok === true,
  );
  check(
    'brief guard rejects a foreign brief shape',
    types.isFinancialAnalystBrief({ industry: 'dental', city: 'Tbilisi' }) === false &&
      types.isFinancialAnalystBrief(validBrief) === true,
  );

  /* --------------------------- вид действия ------------------------------- */

  check(
    'ACTION_TYPES includes publish_financial_model',
    (actionTypes.ACTION_TYPES as readonly string[]).includes('publish_financial_model'),
  );
  const mapped = actionTypes.ACTION_TYPES.map(
    (type) => toolBoundary.assertExternalWriteAction(type).actionType,
  );
  check(
    'every action type is registered as external_write exactly once',
    mapped.length === actionTypes.ACTION_TYPES.length &&
      new Set(mapped).size === actionTypes.ACTION_TYPES.length,
  );
  check(
    'financial model is a high-risk approval_required action',
    actionPolicy.riskForAction('publish_financial_model') === 'high' &&
      actionPolicy.policyForAction('publish_financial_model') === 'approval_required',
  );
  check(
    'auto-approval is forbidden for the signed model',
    actionPolicy.isAutoApprovableAction('publish_financial_model') === false &&
      actionTypes.requiresManualSignature('publish_financial_model') === true,
  );
  check(
    'drafting an auto-approved model throws',
    (() => {
      try {
        actionPolicy.assertPolicyAllowsDraft('publish_financial_model', 'auto_approved');
        return false;
      } catch {
        return true;
      }
    })(),
  );
  check(
    'model is not in the destructive list (it sends nothing)',
    !(actionTypes.DESTRUCTIVE_ACTION_TYPES as readonly string[]).includes(
      'publish_financial_model',
    ),
  );

  const validPayload = {
    kind: 'publish_financial_model' as const,
    business: 'Сервис записи в клиники',
    currency: 'USD' as const,
    horizonMonths: 12,
    report: `${complete}\n\nМодель на 12 месяцев. `.padEnd(400, 'Данные таблицы. '),
  };
  const parsedPayload = actionTypes.parseActionPayload('publish_financial_model', validPayload);
  check(
    'valid financial model payload parses',
    parsedPayload.ok === true && parsedPayload.payload.kind === 'publish_financial_model',
  );
  check(
    'payload rejects a report shorter than the model minimum',
    actionTypes.parseActionPayload('publish_financial_model', {
      ...validPayload,
      report: 'Нужны вводные данные: описание бизнеса и текущие цифры.',
    }).ok === false,
  );
  check(
    'payload rejects an unknown currency',
    actionTypes.parseActionPayload('publish_financial_model', { ...validPayload, currency: 'BTC' })
      .ok === false,
  );
  check(
    'payload rejects a fractional or out-of-range horizon',
    actionTypes.parseActionPayload('publish_financial_model', {
      ...validPayload,
      horizonMonths: 12.5,
    }).ok === false &&
      actionTypes.parseActionPayload('publish_financial_model', {
        ...validPayload,
        horizonMonths: 36,
      }).ok === false,
  );
  check(
    'payload rejects an oversized business label',
    actionTypes.parseActionPayload('publish_financial_model', {
      ...validPayload,
      business: 'x'.repeat(actionTypes.MAX_FINANCIAL_BUSINESS + 1),
    }).ok === false,
  );
  check(
    'payload accepts the demo seed marker',
    actionTypes.parseActionPayload('publish_financial_model', {
      ...validPayload,
      seed: 'demo',
    }).ok === true,
  );

  if (parsedPayload.ok) {
    const diff = actionPolicy.buildActionDiff('publish_financial_model', parsedPayload.payload);
    check(
      'diff names the business, currency and horizon',
      diff.summary.includes('Сервис записи в клиники') &&
        diff.summary.includes('USD') &&
        diff.summary.includes('12 мес.'),
      diff.summary,
    );
    const after = diff.after as Record<string, unknown>;
    check(
      'diff carries a preview instead of the whole document',
      after.target === 'financial_model' &&
        typeof after.preview === 'string' &&
        (after.preview as string).length <= 600,
    );
  }

  /* ----------------------------- HITL-очередь ----------------------------- */

  const draft = await actionTools.draftAction(
    '11111111-1111-4111-8111-111111111111',
    null,
    'publish_financial_model',
    validPayload,
    { dedupeKey: 'finmodel:test-run-1' },
  );
  check(
    'draft is pending with approval_required and high risk',
    draft.status === 'pending' &&
      draft.policy === 'approval_required' &&
      draft.risk === 'high' &&
      draft.actionType === 'publish_financial_model',
  );
  const repeated = await actionTools.draftAction(
    '11111111-1111-4111-8111-111111111111',
    null,
    'publish_financial_model',
    validPayload,
    { dedupeKey: 'finmodel:test-run-1' },
  );
  check('repeat run reuses the pending draft', repeated.id === draft.id);

  const editedText = `${validPayload.report}\n\nПроверено партнёром: runway 6.7 мес.`;
  const editedPayload = { ...validPayload, report: editedText };
  check(
    'edited payload still validates',
    actionTypes.parseActionPayload('publish_financial_model', editedPayload).ok === true,
  );

  const executed = await actionTools.executeAction(draft.id, 'test');
  check('approval executes the signature action', executed.ok === true);
  check(
    'approval never claims delivery: channel is db, not telegram/email',
    executed.ok === true && executed.channel === 'db',
  );
  check(
    'approved draft is closed as approved',
    executed.ok === true && executed.action.status === 'approved' && executed.action.executedAt !== null,
  );

  const agentActor = await actionTools.executeAction(draft.id, 'agent:ai-financial-analyst');
  check(
    'a machine actor cannot sign the model',
    agentActor.ok === false && agentActor.code === 'NOT_HUMAN',
  );

  /* ------------------------- миграция и витрина --------------------------- */

  check(
    'migration 098 registers the role, the task and the product',
    migration.includes("'ai-financial-analyst'") &&
      migration.includes("'Финансовая модель и аудит бизнеса'") &&
      migration.includes('public.marketplace_products') &&
      migration.includes('public.marketplace_tiers'),
  );
  check(
    'migration 098 extends the action_type check constraint',
    /publish_financial_model[\s\S]*?check \(action_type in \(/.test(migration) &&
      migration.includes("'publish_financial_model'"),
  );
  check(
    'migration 098 forbids auto-approving the model at the DB level',
    migration.includes('action_queue_financial_model_manual_check') &&
      migration.includes("policy = 'approval_required'"),
  );
  check(
    'migration 098 keeps the price ladder: 299 standard, mindful ×3.5, super custom',
    migration.includes("'Standard', 299") && migration.includes('1046.50'),
  );
  check(
    'migration copy matches the owner-required description and 48-hour SLA',
    migration.includes('под контролем профессионального экономиста') &&
      migration.includes('Срок: 48 часов'),
  );
  check(
    'migration uses the ops category label, not the raw operations key',
    migration.includes("'ops',") && !migration.includes("'operations',"),
  );
  check(
    'migration logs itself in applied_migrations',
    migration.includes("values ('098', '098_ai_financial_analyst')"),
  );
  check(
    'migration 098 is backfilled in ledger 042',
    ledger.includes("'098_ai_financial_analyst'"),
  );
  check(
    'task instruction in SQL matches the code constant',
    migration.includes(role.FINANCIAL_ANALYST_INSTRUCTION),
  );
  check(
    'role description in SQL matches the code constant',
    migration.includes(role.FINANCIAL_ANALYST_DESCRIPTION),
  );

  const product = marketplaceSeed.MARKETPLACE_SEED.find(
    (item: { slug: string }) => item.slug === 'ai-financial-analyst',
  );
  check('file seed has the marketplace card', product !== undefined);
  if (product) {
    check(
      'card is draft until the brief form, ops, not featured, after sales-outreach',
      product.category === 'ops' &&
        product.status === 'draft' &&
        product.featured === false &&
        product.sortOrder === 100 &&
        product.agentSlug === 'ai-financial-analyst',
    );
    check(
      'card carries the owner-required copy and the 48-hour SLA',
      product.copy.ru.summary.includes('под контролем профессионального экономиста') &&
        product.copy.ru.summary.includes('Срок: 48 часов') &&
        product.copy.ru.description.includes('48 часов') &&
        product.copy.en.summary.includes('professional economist') &&
        product.copy.en.summary.includes('Delivery: 48 hours') &&
        product.copy.en.description.includes('partner economist') &&
        product.copy.en.description.includes('48 hours'),
    );
    check(
      'both locales are complete (name, summary, description, features)',
      product.copy.ru.name.length > 0 &&
        product.copy.ru.summary.length > 0 &&
        product.copy.ru.features.length >= 4 &&
        product.copy.en.name.length > 0 &&
        product.copy.en.summary.length > 0 &&
        product.copy.en.features.length >= 4,
    );

    const standard = product.tiers.find((tier: { tier: string }) => tier.tier === 'standard');
    const mindful = product.tiers.find((tier: { tier: string }) => tier.tier === 'mindful');
    const superSmart = product.tiers.find(
      (tier: { tier: string }) => tier.tier === 'super-smart',
    );
    check('standard tier is $299 with 15 credits', standard?.priceUsd === 299 && standard?.limits.creditsPerMonth === 15);
    check('mindful tier follows the ×3.5 rule', mindful?.priceUsd === 1046.5);
    check('super-smart tier is custom (0)', superSmart?.priceUsd === 0);
    check(
      'all tiers keep the 4 800-token ceiling: the model must not be truncated',
      product.tiers.every((tier: { limits: { maxOutputTokens?: number | null } }) => tier.limits.maxOutputTokens === 4800),
    );
    check(
      'mindful and super-smart credit ladders are ×4 and ×10',
      mindful?.limits.creditsPerMonth === 60 && superSmart?.limits.creditsPerMonth === 150,
    );
  }

  /* --------------------------- проводка путей ----------------------------- */

  check(
    'admin run route creates the model draft for the role',
    runRoute.includes('FINANCIAL_ANALYST_SLUG') &&
      runRoute.includes("'publish_financial_model'") &&
      runRoute.includes('ensureFinancialAnalystSections'),
  );
  check(
    'drafts are keyed per run, not per role',
    runRoute.includes('finmodel:${run.id}'),
  );
  check(
    'queue route edits only the model report',
    queueRoute.includes('export async function PATCH') &&
      queueRoute.includes("draft.actionType !== 'publish_financial_model'") &&
      queueRoute.includes('report: parsed.data.report'),
  );
  check(
    'client dashboard never shows or approves the partner-signed model',
    approvalsRoute.includes("draft.actionType !== 'publish_financial_model'") &&
      approvalsRoute.includes("if (draft.actionType === 'publish_financial_model')"),
  );
} catch (error) {
  console.error(error);
  fail += 1;
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
