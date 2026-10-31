const fs = require('fs'); const zlib = require('zlib');
const paths = [
  process.env.USERPROFILE + '\\.dsh\\sessions\\--C-Users-DELL-Desktop-mono--\\session-80862f94-6894-4f7a-9b67-09a572634c6b\\session.v4.jsonl.zstd',
  process.env.USERPROFILE + '\\.dsh\\sessions\\--C-Users-DELL-Desktop-mono--\\session-99e3b404-8f9c-4112-b5a1-be25adae6d56\\session.v4.jsonl.zstd'
];
for (const p of paths) {
  try {
    const buf = fs.readFileSync(p);
    const text = zlib.zstdDecompressSync(buf).toString('utf8');
    const lines = text.split('\n').filter(Boolean);
    console.log('=====', p.split('\\').slice(-2)[0], 'lines', lines.length);
    for (const line of lines.slice(0, 4)) {
      try { const o = JSON.parse(line); const s = JSON.stringify(o).slice(0, 700); console.log(s); } catch(e) { console.log(line.slice(0,500)); }
    }
  } catch(e) { console.log('ERR', p, e.message); }
}
