// Read-only: status of every sitemap URL + internal href existence check.
const BASE = 'https://getmono.site';
const sm = await (await fetch(BASE + '/sitemap.xml')).text();
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const results = [];
const chunk = 8;
for (let i = 0; i < locs.length; i += chunk) {
  const part = locs.slice(i, i + chunk);
  const res = await Promise.all(
    part.map(async (u) => {
      try {
        const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'mono-audit/1.0' } });
        return `${r.status}\t${u}`;
      } catch (e) {
        return `ERR\t${u}`;
      }
    }),
  );
  results.push(...res);
}
const bad = results.filter((r) => !r.startsWith('200'));
console.log('TOTAL', results.length, 'NON-200', bad.length);
console.log(bad.join('\n'));
// priority dump for ka
const blocks = sm.match(/<url>[\s\S]*?<\/url>/g) || [];
const ka = blocks.filter((b) => /<loc>[^<]*\/ka\//.test(b)).map((b) => {
  const loc = (b.match(/<loc>([^<]+)<\/loc>/) || [])[1];
  const pr = (b.match(/<priority>([^<]+)<\/priority>/) || [])[1];
  return `${pr}\t${loc}`;
});
console.log('\nKA PRIORITIES:\n' + ka.join('\n'));
const demo = blocks.filter((b) => /\/demo/.test(b)).map((b) => (b.match(/<loc>([^<]+)<\/loc>/) || [])[1]);
console.log('\nDEMO IN SITEMAP:', demo.join('\n') || 'none');
const blog = blocks.filter((b) => /\/blog\/./.test(b)).length;
console.log('\nBLOG POSTS IN SITEMAP:', blog);
