import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const mine = roots.filter((r) => String(r.field).startsWith('coreSingle'));
mine.forEach((r, i) => { r.field = 'coreSingle' + (Math.floor(i / 20) + 1); });
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(roots, null, 2) + String.fromCharCode(10), 'utf8');
const fields = new Set(roots.map((r) => r.field));
const sizeOk = [...fields].every((f) => { const n = roots.filter((r) => r.field === f).length; return n >= 1 && n <= 20; });
process.stdout.write('roots=' + roots.length + ' fields=' + fields.size + ' sizeOk=' + sizeOk + String.fromCharCode(10));
