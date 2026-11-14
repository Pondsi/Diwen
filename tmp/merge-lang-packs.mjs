// 合并 27 语言翻译文件 → data/surfaces/<lang>.json
// 输入: tmp/lang/<lang>.json {lang,script,rtl,words:{en:翻译},count}
//       tmp/lang-core-words.json [{id,en,zh,field}]
// 输出: data/surfaces/<lang>.json {format:'diwen-surface/1',lang,script,size,concepts:{表面词:rootId}}
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const LANG_DIR = join(ROOT, 'tmp', 'lang');
const SURF_DIR = join(ROOT, 'data', 'surfaces');
const FORMAT = 'diwen-surface/1';

const core = JSON.parse(readFileSync(join(ROOT, 'tmp', 'lang-core-words.json'), 'utf8'));
const enToId = new Map();
for (const c of core) enToId.set(c.en, c.id);
console.log('核心词表:', core.length, '词, en→id 映射', enToId.size);

const files = readdirSync(LANG_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('audit') && !f.startsWith('meta'));
const report = [];
for (const f of files) {
  const lang = f.slice(0, -5);
  const t = JSON.parse(readFileSync(join(LANG_DIR, f), 'utf8'));
  const newConcepts = {};
  const missing = [];
  let empty = 0;
  for (const [en, tr] of Object.entries(t.words)) {
    const id = enToId.get(en);
    if (id == null) { missing.push(en); continue; }
    if (!tr) { empty++; continue; }
    newConcepts[tr] = id;
  }
  // 与现有包合并：现有优先（保护已核对词形）
  let concepts = {};
  const existingPath = join(SURF_DIR, lang + '.json');
  if (existsSync(existingPath)) {
    const ex = JSON.parse(readFileSync(existingPath, 'utf8'));
    concepts = { ...newConcepts, ...ex.concepts };
  } else {
    concepts = newConcepts;
  }
  const pack = { format: FORMAT, lang, script: t.script, size: Object.keys(concepts).length, concepts };
  writeFileSync(join(SURF_DIR, lang + '.json'), JSON.stringify(pack, null, 1), 'utf8');
  report.push({ lang, words: Object.keys(t.words).length, newKeys: Object.keys(newConcepts).length, total: pack.size, missing: missing.length, empty });
}

console.log('\n=== 合并结果 ===');
for (const r of report) {
  console.log(`${r.lang.padEnd(6)} words=${String(r.words).padStart(4)} new=${String(r.newKeys).padStart(4)} total=${String(r.total).padStart(5)} missing=${r.missing} empty=${r.empty}`);
}
const missingAny = report.filter((r) => r.missing > 0 || r.empty > 0);
console.log('\n缺失/空值文件:', missingAny.length ? missingAny.map((r) => r.lang).join(', ') : '无');
console.log('输出目录:', SURF_DIR);