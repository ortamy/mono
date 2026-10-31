const fs = require('fs'); const zlib = require('zlib');
const p = process.env.USERPROFILE + '\\.dsh\\sessions\\--C-Users-DELL-Desktop-mono--\\session-80862f94-6894-4f7a-9b67-09a572634c6b\\session.v4.jsonl.zstd';
const r = fs.createReadStream(p); const d = zlib.createZstdDecompress(); let out = '';
r.pipe(d); d.on('data', c => { if (out.length < 6000) out += c.toString('utf8'); }); d.on('error', e => console.log('ERR', e.message)); d.on('end', () => { console.log('LEN', out.length); console.log(out.slice(0, 5000)); });
