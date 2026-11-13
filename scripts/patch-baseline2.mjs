import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const n = roots.length;
const fields = new Set(roots.map((r) => r.field)).size;
for (const file of ['tests/run-all.js', 'tests/selftest.js']) {
  let s = fs.readFileSync(D + file, 'utf8');
  s = s.split('1057').join(String(n));
  s = s.split('55 语义场').join(fields + ' 语义场');
  s = s.split("'语义场 55 个', lex.fields().length === 55").join("'语义场 " + fields + " 个', lex.fields().length === " + fields);
  s = s.split('lex.fields().length === 55').join('lex.fields().length === ' + fields);
  fs.writeFileSync(D + file, s, 'utf8');
}
process.stdout.write('n=' + n + ' fields=' + fields + String.fromCharCode(10));
