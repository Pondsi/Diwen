// 追加 48 个超基础核心词（代词/数词/动词等）到 roots.json —— 只追加不重排 id，安全
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(root, 'data', 'roots.json');
const base = JSON.parse(readFileSync(path, 'utf8'));
const byEn = new Map(base.map((r) => [r.lemma_en, r]));
const byZh = new Map(base.map((r) => [r.lemma_zh, r]));
const used = new Set(base.map((r) => r.s3a + ':' + r.s3b));
let id = Math.max(...base.map((r) => r.id));
const OBJ = 'Object', PROC = 'Process', QUAL = 'Quality';

const list = [
  // 代词
  ['I', '我', OBJ], ['you', '你', OBJ], ['he', '他', OBJ], ['she', '她', OBJ], ['we', '我们', OBJ], ['they', '他们', OBJ], ['who', '谁', OBJ], ['what', '什么', OBJ],
  // 数词
  ['one', '一', OBJ], ['two', '二', OBJ], ['three', '三', OBJ], ['four', '四', OBJ], ['five', '五', OBJ], ['ten', '十', OBJ],
  // 自然补充
  ['lightning', '闪电', OBJ],
  // 身体补充
  ['breast', '乳房', OBJ],
  // 动物补充
  ['cow', '母牛', OBJ], ['wing', '翅膀', OBJ], ['horn', '角', OBJ], ['tail', '尾巴', OBJ],
  // 植物/食物补充
  ['apple', '苹果', OBJ], ['bread', '面包', OBJ],
  // 动词补充
  ['come', '来', PROC], ['go', '去', PROC], ['finish', '完成', PROC], ['hide', '藏', PROC], ['show', '显示', PROC],
  // 属性补充
  ['short', '短', QUAL], ['high', '高', QUAL], ['low', '低', QUAL], ['many', '多', QUAL], ['few', '少', QUAL],
  // 抽象/社会补充
  ['home', '家', OBJ], ['daughter', '女儿', OBJ], ['language', '语言', OBJ],
  ['life', '生命', OBJ], ['death', '死亡', OBJ], ['god', '神', OBJ], ['spirit', '精神', OBJ], ['soul', '灵魂', OBJ], ['mind', '心智', OBJ], ['dream', '梦', OBJ],
  ['pain', '疼痛', OBJ], ['hunger', '饥饿', OBJ], ['thirst', '口渴', OBJ], ['sickness', '疾病', OBJ],
  ['baby', '婴儿', OBJ], ['man', '男人', OBJ], ['boy', '男孩', OBJ], ['girl', '女孩', OBJ],
];

const added = [], skipped = [];
for (const [e, z, t] of list) {
  if (byEn.has(e) || byZh.has(z)) { skipped.push(e); continue; }
  let pair = null;
  outer:
  for (let a = 0; a <= 59; a += 1) for (let b = 0; b <= 24; b += 1) {
    if (!used.has(a + ':' + b)) { pair = [a, b]; break outer; }
  }
  if (!pair) { skipped.push(e + '(no pair)'); continue; }
  used.add(pair[0] + ':' + pair[1]); id += 1;
  const rec = {
    id, s3a: pair[0], s3b: pair[1], field: 'corePron' + (Math.floor(added.length / 20) + 1),
    lemma_en: e, lemma_zh: z, bfo_type: t,
    place: [{ role: 'C', type: t }], nsm: [t === PROC ? 'DO' : 'SOMETHING'],
  };
  base.push(rec); byEn.set(e, rec); byZh.set(z, rec); added.push(e);
}
writeFileSync(path, JSON.stringify(base, null, 2) + '\n', 'utf8');
console.log('added=' + added.length + ' skipped=' + skipped.length + ' total=' + base.length);
console.log('skipped: ' + skipped.join(','));
console.log('added: ' + added.join(','));