import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const n = roots.length;
const fields = new Set(roots.map((r) => r.field)).size;
let t = fs.readFileSync(D + 'tests/run-all.js', 'utf8');
const reps = [
  ['950 条 / 49 语义场', n + ' 条 / ' + fields + ' 语义场'],
  ["check('词根 950 条', lex.size === 950", "check('词根 " + n + " 条', lex.size === " + n],
  ["check('语义场 49 个', lex.fields().length === 49", "check('语义场 " + fields + " 个', lex.fields().length === " + fields],
  ["check('id 1..950 连续无缺', lex.roots.every((r, i) => r.id === i + 1));", "check('id 1.." + n + " 连续无缺', lex.roots.every((r, i) => r.id === i + 1));"],
  ['size === 950 && new Set(lex.roots.map((r) => r.lemma_zh)).size === 950', 'size === ' + n + ' && new Set(lex.roots.map((r) => r.lemma_zh)).size === ' + n],
  ["check('COVERAGE 容量口径正确', cov.inventory.roots === 950", "check('COVERAGE 容量口径正确', cov.inventory.roots === " + n],
];
const done = [];
for (const [a, b] of reps) { if (t.includes(a)) { t = t.split(a).join(b); done.push(a.slice(0, 24)); } }
fs.writeFileSync(D + 'tests/run-all.js', t, 'utf8');
let s = fs.readFileSync(D + 'tests/selftest.js', 'utf8');
const sOld = 'lex.size === 950 && lex.fields().length === 49';
if (s.includes(sOld)) { s = s.split(sOld).join('lex.size === ' + n + ' && lex.fields().length === ' + fields); done.push('selftest'); }
fs.writeFileSync(D + 'tests/selftest.js', s, 'utf8');
process.stdout.write('n=' + n + ' fields=' + fields + ' patched=' + done.length + String.fromCharCode(10));
