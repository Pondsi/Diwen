import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const n = roots.length;
const fields = new Set(roots.map((r) => r.field)).size;
let t = fs.readFileSync(D + 'tests/run-all.js', 'utf8');
t = t.replace(/词根 \d+ 条', lex\.size === \d+/, "词根 " + n + " 条', lex.size === " + n);
t = t.replace(/语义场 \d+ 个', lex\.fields\(\)\.length === \d+/, "语义场 " + fields + " 个', lex.fields().length === " + fields);
t = t.replace(/id 1\.\.\d+ 连续无缺/, 'id 1..' + n + ' 连续无缺');
t = t.replace(/size === \d+ && new Set\(lex\.roots\.map\(\(r\) => r\.lemma_zh\)\)\.size === \d+/, 'size === ' + n + ' && new Set(lex.roots.map((r) => r.lemma_zh)).size === ' + n);
t = t.replace(/cov\.inventory\.roots === \d+/, 'cov.inventory.roots === ' + n);
t = t.replace(/\d+ 条 \/ \d+ 语义场/g, n + ' 条 / ' + fields + ' 语义场');
if (!t.includes("from './v7.js'")) {
  t = t.replace("import { loadLexicon, validateLexicon } from '../src/lexicon/index.js';", "import { loadLexicon, validateLexicon } from '../src/lexicon/index.js';" + String.fromCharCode(10) + "import { runV7 } from './v7.js';");
}
if (!t.includes('runV7(check, section)')) {
  t = t.replace("console.log(`\\n${'─'.repeat(60)}`);", "runV7(check, section);" + String.fromCharCode(10) + "console.log(`\\n${'─'.repeat(60)}`);");
}
fs.writeFileSync(D + 'tests/run-all.js', t, 'utf8');
let s = fs.readFileSync(D + 'tests/selftest.js', 'utf8');
s = s.replace(/lex\.size === \d+ && lex\.fields\(\)\.length === \d+/, 'lex.size === ' + n + ' && lex.fields().length === ' + fields);
fs.writeFileSync(D + 'tests/selftest.js', s, 'utf8');
process.stdout.write('n=' + n + ' fields=' + fields + ' v7=' + t.includes('runV7') + String.fromCharCode(10));
