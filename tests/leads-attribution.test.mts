// Атрибуция лидов (миграция 090): чистые правила без базы и сети.
//
// Сторожит то, что нельзя проверить в api-lead без Supabase:
//  - pathname из Referer отбрасывает query/хост и не пропускает `//evil`;
//  - маппинг сегментных страниц узкий, `/marketplace/*` не выдаёт сегмент;
//  - приоритет источников: форма → страница → оборот → unknown;
//  - product_id резолвится из каталога, а невалидный slug не роняет заявку.

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const {
  normalizePagePath,
  pagePathFrom,
  segmentForPath,
  segmentForTurnover,
  resolveAttribution,
  resolveProductId,
} = await import('../lib/leads/attribution.ts');

/* ------------------------------- pagePathFrom ------------------------------ */

check('absolute referer keeps pathname', pagePathFrom('https://mono.ge/for-mid-market?utm_source=x') === '/for-mid-market');
check('referer drops hash', pagePathFrom('https://mono.ge/for-enterprise#pricing') === '/for-enterprise');
check('relative referer works', pagePathFrom('/for-small-business?x=1') === '/for-small-business');
check('trailing slash is kept', pagePathFrom('https://mono.ge/for-small-business/') === '/for-small-business/');
check('protocol-relative is rejected', pagePathFrom('//evil.example/x') === null);
check('javascript scheme is rejected', pagePathFrom('javascript:alert(1)') === null);
check('empty referer is null', pagePathFrom('') === null);
check('missing referer is null', pagePathFrom(null) === null);

check('normalize strips query', normalizePagePath('/for-mid-market?utm=1') === '/for-mid-market');
check('normalize rejects host', normalizePagePath('https://mono.ge/for-mid-market') === null);
check('normalize rejects double slash', normalizePagePath('//mono.ge/x') === null);
check('normalize rejects relative', normalizePagePath('for-mid-market') === null);
check('normalize caps length', (normalizePagePath(`/${'a'.repeat(500)}`) ?? '').length === 200);

/* -------------------------------- segmentForPath --------------------------- */

check('SMB hub maps to smb', segmentForPath('/for-small-business') === 'smb');
check('SMB hub child maps to smb', segmentForPath('/for-small-business/pricing') === 'smb');
check('EN mid hub maps to mid', segmentForPath('/en/for-mid-market') === 'mid');
check('ENTERPRISE hub maps to enterprise', segmentForPath('/for-enterprise') === 'enterprise');
check('EN enterprise hub maps to enterprise', segmentForPath('/en/for-enterprise/case') === 'enterprise');
check('marketplace product is not a segment', segmentForPath('/marketplace/ax-designer') === null);
check('marketplace index is not a segment', segmentForPath('/marketplace') === null);
check('audit lead-magnet maps to smb', segmentForPath('/audit') === 'smb');
check('audit child maps to smb', segmentForPath('/audit/thanks') === 'smb');
check('EN audit maps to smb', segmentForPath('/en/audit') === 'smb');
check('ai-search lead-magnet maps to smb', segmentForPath('/ai-search') === 'smb');
check('EN ai-search maps to smb', segmentForPath('/en/ai-search') === 'smb');
check('audit-ish path is not a segment', segmentForPath('/auditor') === null);
check('garbage path is null', segmentForPath('/pricing') === null);

/* ------------------------------ segmentForTurnover ------------------------- */

check('100-500k is smb', segmentForTurnover('100-500k') === 'smb');
check('500k-1M is smb', segmentForTurnover('500k-1M') === 'smb');
check('1-3M is mid', segmentForTurnover('1-3M') === 'mid');
check('3-10M is mid', segmentForTurnover('3-10M') === 'mid');
check('10M+ is enterprise', segmentForTurnover('10M+') === 'enterprise');
check('widget marker is not turnover', segmentForTurnover('widget') === null);
check('empty turnover is null', segmentForTurnover('') === null);

/* ------------------------------- resolveAttribution ------------------------ */

check(
  'form wins over page',
  (() => {
    const result = resolveAttribution({ segment: 'smb', pagePath: '/for-enterprise', turnover: '10M+' });
    return result.segment === 'smb' && result.segmentSource === 'form';
  })(),
);
check(
  'page wins over turnover',
  (() => {
    const result = resolveAttribution({ pagePath: '/for-mid-market', turnover: '10M+' });
    return result.segment === 'mid' && result.segmentSource === 'page';
  })(),
);
check(
  'turnover is the fallback',
  (() => {
    const result = resolveAttribution({ turnover: '10M+' });
    return result.segment === 'enterprise' && result.segmentSource === 'turnover';
  })(),
);
check(
  'explicit unknown falls through to page',
  (() => {
    const result = resolveAttribution({ segment: 'unknown', pagePath: '/for-small-business' });
    return result.segment === 'smb' && result.segmentSource === 'page';
  })(),
);
check(
  'nothing known is unknown without provenance',
  (() => {
    const result = resolveAttribution({ segment: 'unknown', pagePath: '/marketplace/ax-designer', turnover: '' });
    return result.segment === 'unknown' && result.segmentSource === null;
  })(),
);
check(
  'invalid form value is ignored',
  (() => {
    const result = resolveAttribution({ segment: 'gov', pagePath: '/for-enterprise' });
    return result.segment === 'enterprise' && result.segmentSource === 'page';
  })(),
);

/* -------------------------------- resolveProductId ------------------------- */

const catalog = [
  { id: 'prod-ax', slug: 'ax-designer' },
  { id: 'prod-aeo', slug: 'aeo-auditor' },
];

check('known slug resolves', resolveProductId('ax-designer', catalog) === 'prod-ax');
check('case is normalised', resolveProductId('  AX-DESIGNER ', catalog) === 'prod-ax');
check('unknown slug is null', resolveProductId('sales-agent', catalog) === null);
check('invalid slug is null', resolveProductId('AX Designer', catalog) === null);
check('empty slug is null', resolveProductId('', catalog) === null);
check('null slug is null', resolveProductId(null, catalog) === null);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
