// Сегментация лидов (миграция 090): модель, API, стор, админка.
//
// Тест статический и чистый: ни сети, ни Supabase. Сторожит:
//  - канон сегментов один на форму/сервер/фильтр;
//  - старые заявки получают `unknown`, а не выдуманный SMB;
//  - миграция 090 добавляет колонки, CHECK, FK и индексы;
//  - атрибуция (product_id, page_path, segment_source) доходит до API и стора;
//  - админский фильтр уходит на сервер, а не фильтрует уже загруженную страницу.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const { readFileSync } = await import('node:fs');
const {
  LEAD_SEGMENTS,
  LEAD_SEGMENT_SOURCES,
  MAX_AGENT_INTEREST,
  isLeadSegment,
  isLeadSegmentSource,
  normalizeAgentInterest,
  normalizeLeadSegment,
  normalizeSegmentSource,
} = await import('../lib/leads/segments.ts');

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/* --------------------------------- Канон ----------------------------------- */

check('four canonical segments', LEAD_SEGMENTS.join(',') === 'smb,mid,enterprise,unknown');
check('smb is valid', isLeadSegment('smb') === true);
check('enterprise is valid', isLeadSegment('enterprise') === true);
check('SMB in caps is not valid raw', isLeadSegment('SMB') === false);
check('unknown is valid', isLeadSegment('unknown') === true);
check('garbage is not valid', isLeadSegment('vip') === false);

check('empty normalises to unknown', normalizeLeadSegment('') === 'unknown');
check('null normalises to unknown', normalizeLeadSegment(null) === 'unknown');
check('caps normalise to lower', normalizeLeadSegment('  ENTERPRISE ') === 'enterprise');
check('unknown value is preserved', normalizeLeadSegment('unknown') === 'unknown');
check('garbage normalises to unknown', normalizeLeadSegment('vip') === 'unknown');

check(
  'provenance canon',
  LEAD_SEGMENT_SOURCES.join(',') === 'form,page,turnover,manual,import',
);
check('form is a valid source', isLeadSegmentSource('form') === true);
check('garbage provenance is null', normalizeSegmentSource('magic') === null);
check('caps provenance normalises', normalizeSegmentSource(' PAGE ') === 'page');

check('agent interest is trimmed and lowercased', normalizeAgentInterest('  AX-Designer ') === 'ax-designer');
check('empty agent interest is null', normalizeAgentInterest('   ') === null);
check('null agent interest is null', normalizeAgentInterest(null) === null);
check('free text is not a slug', normalizeAgentInterest('AX Designer') === null);
check('underscores are not a slug', normalizeAgentInterest('ax_designer') === null);
check('overlong value is null', normalizeAgentInterest('x'.repeat(MAX_AGENT_INTEREST + 1)) === null);

/* -------------------------------- Миграция --------------------------------- */

const migration = read('supabase/migrations/090_lead_segmentation.sql');
check('migration 090 exists', migration.length > 0);
check('migration adds segment with unknown default', /add column if not exists segment text not null default 'unknown'/.test(migration));
check('migration adds segment_source', migration.includes('add column if not exists segment_source text'));
check('migration adds agent_interest', migration.includes('add column if not exists agent_interest text'));
check(
  'migration adds product_id FK',
  /add column if not exists product_id uuid\s+references public\.marketplace_products \(id\) on delete set null/.test(
    migration.replace(/\r/g, ''),
  ),
);
check('migration adds page_path', migration.includes('add column if not exists page_path text'));
check(
  'segment CHECK lists the canonical values',
  /check \(segment in \('smb', 'mid', 'enterprise', 'unknown'\)\)/.test(migration),
);
check(
  'segment_source CHECK lists provenance values',
  migration.includes("segment_source in ('form', 'page', 'turnover', 'manual', 'import')"),
);
check(
  'agent_interest has a slug CHECK',
  migration.includes("agent_interest ~ '^[a-z0-9][a-z0-9-]{1,62}$'"),
);
check(
  'page_path has a path CHECK',
  migration.includes("page_path like '/%'"),
);
check(
  'segment has an index for the admin filter',
  migration.includes('landing_leads_segment_created_idx'),
);
check(
  'product has a partial index',
  migration.includes('landing_leads_product_created_idx'),
);
check(
  'agent_interest has a partial index',
  migration.includes('landing_leads_agent_interest_idx'),
);
check('migration self-records 090', migration.includes("('090', '090_lead_segmentation')"));
check(
  '042 backfills 090',
  read('supabase/migrations/042_migration_guardian.sql').includes("'090', '090_lead_segmentation'"),
);

/* --------------------------------- API ------------------------------------- */

const leadRoute = read('app/api/lead/route.ts');
check('lead API imports the segment canon', leadRoute.includes("from '@/lib/leads/segments'"));
check('lead API imports attribution', leadRoute.includes("from '@/lib/leads/attribution'"));
check('lead API imports product lookup', leadRoute.includes("from '@/lib/leads/product-link'"));
check('lead API accepts segment', leadRoute.includes('segment: z.enum(LEAD_SEGMENTS)'));
check('lead API accepts agent_interest', leadRoute.includes('agent_interest: z.string()'));
check('lead API accepts page_path', leadRoute.includes('page_path: z.string()'));
check('lead API resolves attribution', leadRoute.includes('resolveAttribution('));
check('lead API resolves product id', leadRoute.includes('lookupProductId('));
check('lead API writes segment', leadRoute.includes('segment: attribution.segment'));
check('lead API writes provenance', leadRoute.includes('segment_source: attribution.segmentSource'));
check('lead API writes agent_interest', leadRoute.includes('agent_interest: agentInterest'));
check('lead API writes product_id', leadRoute.includes('product_id: productId'));
check('lead API writes page_path', leadRoute.includes('page_path: pagePath'));

const designRoute = read('app/api/design-lead/route.ts');
check('design API imports attribution', designRoute.includes("from '@/lib/leads/attribution'"));
check('design API accepts segment', designRoute.includes('segment: z.enum(LEAD_SEGMENTS)'));
check('design API writes product_id', designRoute.includes('product_id: input.productId'));
check('design API writes page_path', designRoute.includes('page_path: input.pagePath'));

/* --------------------------------- Стор ------------------------------------ */

const leadsServer = read('lib/leads/server.ts');
check('LeadInput carries segment', leadsServer.includes('segment?: LeadSegment'));
check('LeadInput carries provenance', leadsServer.includes('segmentSource?: LeadSegmentSource | null'));
check('LeadInput carries productId', leadsServer.includes('productId?: string | null'));
check('LeadInput carries pagePath', leadsServer.includes('pagePath?: string | null'));
check('AdminLead exposes segment', leadsServer.includes('segment: LeadSegment'));
check('AdminLead exposes agentInterest', leadsServer.includes('agentInterest: string | null'));
check('AdminLead exposes productId', leadsServer.includes('productId: string | null'));
check('AdminLead exposes pagePath', leadsServer.includes('pagePath: string | null'));
check('file store normalises old rows', leadsServer.includes('function normalizeFileLead'));
check('DB query filters by segment', leadsServer.includes(".eq('segment', segment)"));
check('DB query filters by product', leadsServer.includes(".eq('product_id', productId)"));
check('file filter honours segment', leadsServer.includes('lead.segment !== segment'));
check('file filter honours product', leadsServer.includes('lead.productId !== productId'));
check('saveLead writes segment', leadsServer.includes('segment: normalizeLeadSegment(input.segment)'));
check('saveLead writes provenance', leadsServer.includes('segment_source: normalizeSegmentSource(input.segmentSource)'));
check('saveLead writes product_id', leadsServer.includes('product_id: input.productId ?? null'));
check('saveLead writes page_path', leadsServer.includes('page_path: normalizePagePath(input.pagePath)'));

/* ------------------------------- Админка ---------------------------------- */

const adminRoute = read('app/api/admin/leads/route.ts');
check('admin API validates segment filter', adminRoute.includes('segment: z.enum(LEAD_SEGMENTS).optional()'));
check('admin API validates product filter', adminRoute.includes('productId: z.string().uuid().optional()'));
check('admin API returns products for the filter', adminRoute.includes('leads: rows, products'));
check('admin API uses the shared row mapper', adminRoute.includes('toAdminLeadRow'));

const adminUpdate = read('app/api/admin/leads/update/route.ts');
check('admin update uses the shared row mapper', adminUpdate.includes('toAdminLeadRow'));

const adminTypes = read('lib/admin/types.ts');
check('AdminLeadRow has segment', adminTypes.includes('segment: LeadSegment'));
check('AdminLeadRow has agentInterest', adminTypes.includes('agentInterest: string'));
check('AdminLeadRow has productId', adminTypes.includes('productId: string | null'));
check('AdminLeadRow has pagePath', adminTypes.includes('pagePath: string'));
check('AdminLeadProductOption exists', adminTypes.includes('interface AdminLeadProductOption'));

const panel = read('components/admin/leads-panel.tsx');
check('panel has a segment filter', panel.includes('admin-leads-segment'));
check('panel has a product filter', panel.includes('admin-leads-product'));
check('panel fetches by segment', panel.includes('segment ? { segment }'));
check('panel fetches by product', panel.includes('productId ? { productId }'));
check('panel shows the segment-agent column', panel.includes('t.ops.leads.thSegmentAgent'));
check('panel renders a segment badge', panel.includes('function SegmentBadge'));
check('panel shows a product label', panel.includes('function productLabelFor'));

const ops = read('lib/admin-i18n-ops.ts');
check('RU labels include thSegmentAgent', ops.includes("thSegmentAgent: 'Сегмент · Агент'"));
check('EN labels include thSegmentAgent', ops.includes("thSegmentAgent: 'Segment · Agent'"));
check('RU product filter exists', ops.includes("productAll: 'Все агенты'"));
check('EN product filter exists', ops.includes("productAll: 'All agents'"));
check('RU segment labels exist', ops.includes("unknown: 'Не определён'"));
check('EN segment labels exist', ops.includes("unknown: 'Unknown'"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
