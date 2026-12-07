// P11：链接表 relationTaxonomy 预留枚举（round273，只记账不产出边）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const p = 'data/zh-concept-links.json';
const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
if (doc.relationTaxonomy) { console.log('relationTaxonomy 已存在，跳过'); process.exit(0); }

// 备份 + SHA256
const bakDir = path.join('tmp', 'mimo-p1-work', 'backup');
fs.mkdirSync(bakDir, { recursive: true });
const bak = path.join(bakDir, 'zh-concept-links.json.' + Date.now() + '.bak');
fs.copyFileSync(p, bak);
const sha = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
fs.writeFileSync(bak + '.sha256', sha + '  ' + path.basename(bak) + '\n');

// 统计当前实际关系分布，作为 active 的依据
const counts = doc.counts || {};
const active = Object.keys(counts);
const reserved = [
  { id: 'influences', status: 'reserved', note: 'A 影响 B（功能/因果边）；无证据不产出' },
  { id: 'generates', status: 'reserved', note: 'A 生成/导致 B' },
  { id: 'stabilizes', status: 'reserved', note: 'A 稳定/支撑 B' },
  { id: 'contradicts', status: 'reserved', note: 'A 与 B 语义相斥' },
  { id: 'extends', status: 'reserved', note: 'A 是 B 的扩展（功能扩展，非包含）' },
  { id: 'abstracts', status: 'reserved', note: 'A 是 B 的抽象' },
];
doc.relationTaxonomy = {
  active,
  reserved,
  policy: 'active = 有证据的关系类型；reserved = genesis-scope 语义地图提示的功能/因果类型——仅占位，任何 reserved 边不得写入 links（semanticApproval=false：无证据即伪造）。',
  note: '覆盖率定义：|有证据的边| / |候选对|；reserved 六类当前覆盖率 0，诚实不产出。',
};
doc.ts = new Date().toISOString();
fs.writeFileSync(p, JSON.stringify(doc, null, 1) + '\n');
console.log('relationTaxonomy 已写入；active =', active.join(','));
