// Read-only dead-code scan: builds a lightweight import graph of the repo.
// Writes nothing except stdout. Run: node .arch-notes/audit-2026-10-29/deadcode-scan.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['app', 'components', 'lib', 'scripts', 'tests', 'utils', 'wbgen/src'];
const EXTS = ['.ts', '.tsx', '.mjs', '.mts', '.js', '.jsx'];
const SKIP = /(node_modules|\.next|^out\/|out\.bak|tmp-|\.arch-notes|screenshots|wbgen\/output)/;

const files = [];
function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(ROOT, p).replaceAll('\\', '/');
    if (SKIP.test(rel)) continue;
    if (e.isDirectory()) walk(p);
    else if (EXTS.includes(path.extname(e.name))) files.push(p);
  }
}
for (const d of SCAN_DIRS) walk(path.join(ROOT, d));

const contents = new Map();
for (const f of files) contents.set(f, fs.readFileSync(f, 'utf8'));

function resolveSpec(fromFile, spec) {
  let base;
  if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const candidates = [];
  if (path.extname(base)) candidates.push(base);
  for (const ext of [...EXTS, '/index.ts', '/index.tsx', '/index.mjs']) candidates.push(base + ext);
  for (const c of candidates) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  return null;
}

const inbound = new Map(files.map((f) => [f, 0]));
const importRe = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
for (const [f, src] of contents) {
  importRe.lastIndex = 0;
  let m;
  while ((m = importRe.exec(src))) {
    const target = resolveSpec(f, m[1]);
    if (target && inbound.has(target) && target !== f) inbound.set(target, inbound.get(target) + 1);
  }
}

// String-reference fallback (dynamic imports, registry maps, docs).
for (const [f, src] of contents) {
  for (const [g] of inbound) {
    if (f === g) continue;
    const base = path.basename(g, path.extname(g));
    if (src.includes(base) || src.includes(path.basename(g))) inbound.set(g, inbound.get(g) + 1);
  }
}

const rows = [...inbound.entries()]
  .map(([f, n]) => ({ rel: path.relative(ROOT, f).replaceAll('\\', '/'), n }))
  .sort((a, b) => a.n - b.n || a.rel.localeCompare(b.rel));

console.log('FILES SCANNED: ' + files.length);
console.log('\n== ZERO INBOUND (candidates) ==');
for (const r of rows.filter((x) => x.n === 0)) console.log(r.rel);

// Named exports with no external usage (rough, only for lib/ and components/).
console.log('\n== EXPORTS NEVER REFERENCED OUTSIDE THEIR FILE ==');
const exportRe = /export\s+(?:async\s+)?(?:function|const|class|type|interface)\s+([A-Za-z0-9_]+)|export\s*\{([^}]+)\}/g;
const hits = [];
const allText = [...contents.values()].join('\n');
for (const [f, src] of contents) {
  const rel = path.relative(ROOT, f).replaceAll('\\', '/');
  if (!/^(lib|components|utils)\//.test(rel)) continue;
  exportRe.lastIndex = 0;
  let m;
  const names = [];
  while ((m = exportRe.exec(src))) {
    if (m[1]) names.push(m[1]);
    else if (m[2]) for (const part of m[2].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop().trim();
      if (/^[A-Za-z0-9_]+$/.test(n)) names.push(n);
    }
  }
  for (const n of names) {
    if (n.length < 4) continue;
    const occurrences = allText.split(new RegExp(`\\b${n}\\b`, 'g')).length - 1;
    if (occurrences <= 1) hits.push(`${rel}  ->  ${n}`);
  }
}
for (const h of hits.sort()) console.log(h);
