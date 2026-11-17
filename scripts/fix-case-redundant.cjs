// 清理同一概念下「与其它词形仅大小写不同」的冗余写法
// ---------------------------------------------------------------------------
// 判据（严格，只动纯冗余，不动语言自身的合法大小写区别）：
//   ① 折叠后同组的两个键指向同一个概念 id；
//   ② 该概念还拥有「本身就是小写写法」的键（保证删掉大写形后仍可命中）；
//   ③ 被删键除大小写外与该小写键完全相同。
// 语言自身的实义区别（de Arm/arm、vi Ông/ông、tr Yaprak/yaprak…）不满足 ①，
// 一律不动——引擎侧已改为「大小写精确优先，折叠兜底」，两名都能命中。
//
// 用法: node scripts/fix-case-redundant.cjs [--dry]
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');
const dir = path.join(root, 'data/surfaces');
const countsFile = path.join(root, 'data/surface-counts.json');
const counts = JSON.parse(fs.readFileSync(countsFile, 'utf8').replace(/^\uFEFF/, ''));

let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const lang = f.slice(0, -5);
  const file = path.join(dir, f);
  const raw = fs.readFileSync(file, 'utf8');
  const hasBOM = raw.charCodeAt(0) === 0xfeff;
  const pack = JSON.parse(raw.replace(/^\uFEFF/, ''));
  const o = pack.concepts;

  const fold = new Map();
  for (const [k, v] of Object.entries(o)) {
    const lk = k.toLowerCase();
    if (!fold.has(lk)) fold.set(lk, []);
    fold.get(lk).push([k, v]);
  }

  const drop = [];
  for (const [lk, list] of fold) {
    if (list.length < 2) continue;
    const ids = new Set(list.map(([, v]) => v));
    if (ids.size !== 1) continue; // 语言自身的实义区别，不动
    const id = [...ids][0];
    const lowerKey = list.find(([k]) => k === lk)?.[0];
    if (!lowerKey) continue; // 无小写基准，保守不动
    for (const [k] of list) {
      if (k !== lowerKey && k.toLowerCase() === lowerKey.toLowerCase()) drop.push([k, id, lowerKey]);
    }
  }

  if (!drop.length) continue;
  const out = {};
  const dropSet = new Set(drop.map(([k]) => k));
  for (const [k, v] of Object.entries(o)) if (!dropSet.has(k)) out[k] = v;
  pack.concepts = out;
  pack.size = Object.keys(out).length;
  if (!DRY) fs.writeFileSync(file, (hasBOM ? '\uFEFF' : '') + JSON.stringify(pack, null, 2) + '\n', 'utf8');
  const c = counts.find((x) => x.lang === lang);
  if (c) c.count = pack.size;
  total += drop.length;
  console.log(`== ${lang}  ${Object.keys(o).length} -> ${pack.size}`);
  for (const [k, id, keep] of drop) console.log(`  删除冗余 ${JSON.stringify(k)}（同概念 #${id}，保留 ${JSON.stringify(keep)}）`);
}

if (!DRY) fs.writeFileSync(countsFile, JSON.stringify(counts, null, 2) + '\n', 'utf8');
console.log(`\n合计删除 ${total} 条纯大小写冗余写法`);
