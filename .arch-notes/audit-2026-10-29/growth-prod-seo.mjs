// Read-only SEO probe of production. GET only.
const BASE = 'https://getmono.site';
const URLS = [
  '/', '/concierge/', '/pricing/', '/register/', '/login/', '/agents/', '/blog/',
  '/demo/', '/en/', '/en/concierge/', '/en/pricing/', '/ka/', '/ka/concierge/',
  '/en/register/', '/demo/dentist/', '/demo/dental-house/',
];

const pick = (html, re) => {
  const m = html.match(re);
  return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 300) : null;
};

const out = [];
for (const path of URLS) {
  const url = BASE + path;
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'mono-audit/1.0' } });
    const body = res.status >= 300 && res.status < 400 ? '' : await res.text();
    out.push({
      url, status: res.status, location: res.headers.get('location'),
      title: pick(body, /<title[^>]*>([\s\S]*?)<\/title>/i),
      desc: pick(body, /<meta[^>]+name="description"[^>]+content="([^"]*)"/i),
      canonical: pick(body, /<link[^>]+rel="canonical"[^>]+href="([^"]*)"/i),
      robots: pick(body, /<meta[^>]+name="robots"[^>]+content="([^"]*)"/i),
      ogTitle: pick(body, /<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i),
      ogImage: pick(body, /<meta[^>]+property="og:image"[^>]+content="([^"]*)"/i),
      twCard: pick(body, /<meta[^>]+name="twitter:card"[^>]+content="([^"]*)"/i),
      hreflang: [...body.matchAll(/<link[^>]+hreflang="([^"]+)"[^>]+href="([^"]+)"/gi)].map(m => `${m[1]}=${m[2]}`).join(' | ') || null,
      jsonld: (body.match(/application\/ld\+json/g) || []).length,
      metrika: /mc\.yandex\.ru|ym\(/.test(body),
      h1: (body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || null,
    });
  } catch (e) {
    out.push({ url, status: 'ERR', error: String(e).slice(0, 200) });
  }
}
console.log(JSON.stringify(out, null, 1));

// OG image probe
try {
  const r = await fetch(BASE + '/api/og/', { headers: { 'user-agent': 'mono-audit/1.0' } });
  const buf = Buffer.from(await r.arrayBuffer());
  console.log('OG:', JSON.stringify({ status: r.status, type: r.headers.get('content-type'), bytes: buf.length }));
} catch (e) { console.log('OG ERR', e.message); }

// sitemap + robots
for (const p of ['/sitemap.xml', '/robots.txt']) {
  const r = await fetch(BASE + p);
  const t = await r.text();
  console.log(`\n=== ${p} status=${r.status} type=${r.headers.get('content-type')} len=${t.length} ===`);
  if (p === '/sitemap.xml') {
    const locs = [...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    console.log('URL count:', locs.length);
    console.log('ka/404-ish:', locs.filter(u => /\/ka\//.test(u)).join('\n'));
    const dup = locs.filter((u, i) => locs.indexOf(u) !== i);
    console.log('dupes:', [...new Set(dup)].length);
    console.log(locs.slice(0, 12).join('\n'));
  } else {
    console.log(t.slice(0, 1200));
  }
}
