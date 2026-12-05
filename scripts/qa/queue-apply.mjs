// queue-apply.mjs —— 人工队列精读裁定写回（round271）。
//
//   node scripts/qa/queue-apply.mjs
//
// 汇总 tmp/queue-dispositions-271.json + tmp/qd-b*.json 的逐对裁定，
// 按概念 ID 对（a@b）匹配 data/zh-concept-links.json 并写回 relation + 证据卷。
// 先备份+SHA256。semanticApproval=false；tier=mimo-synthesis（精读合成，非语义批准）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8'));
const CLASSES = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];

// 1) 汇总裁定
const dispFiles = ['tmp/queue-dispositions-271.json', 'tmp/qd-b2.json', 'tmp/qd-b3.json', 'tmp/qd-b4.json', 'tmp/qd-b5.json', 'tmp/qd-b6.json'];
const byIds = new Map();
for (const f of dispFiles) {
  const doc = read(f);
  for (const [key, d] of Object.entries(doc.dispositions || {})) {
    const ids = key.split('@').slice(1).join('@');
    if (!/^\d+@\d+$/.test(ids)) { console.error('键不含 ID 对:', key); process.exit(1); }
    if (!CLASSES.includes(d.relation)) { console.error('非法 relation:', key, d.relation); process.exit(1); }
    if (byIds.has(ids)) { console.error('重复 ID 对:', ids); process.exit(1); }
    byIds.set(ids, { ...d, surfaceKey: key });
  }
}
console.log('裁定汇总:', byIds.size, '对');

// 2) 匹配链接表
const OUTP = path.join(ROOT, 'data', 'zh-concept-links.json');
const linksDoc = read(OUTP);
const matched = new Set();
const links = (linksDoc.links || []).map((l) => {
  const ids = l.a + '@' + l.b;
  const d = byIds.get(ids);
  if (!d) return l;
  if (matched.has(ids)) { console.error('链接表 ID 对重复:', ids); process.exit(1); }
  matched.add(ids);
  return {
    ...l,
    relation: d.relation,
    adjudicated: {
      panel: 'mimo-synthesis',
      tier: 'mimo-synthesis',
      method: '精读合成（定义为准+票面为证+F-S 为参）',
      rationale: d.rationale,
      ...(d.defFlag ? { defFlag: d.defFlag } : {}),
    },
  };
});
if (matched.size !== byIds.size) {
  const missing = [...byIds.keys()].filter((k) => !matched.has(k));
  console.error('裁定未匹配到链接:', missing.join(', '));
  process.exit(1);
}
// 队列外的 uncertain（不应存在——69 全覆盖）
const stillUnc = links.filter((l) => l.relation === 'uncertain');
console.log('写回后仍 uncertain:', stillUnc.length, stillUnc.map((l) => l.surface + '@' + l.a + '@' + l.b).join('、') || '（无）');

// 3) 备份 + 写回
const bakDir = path.join(ROOT, 'tmp', 'mimo-p1-work', 'backup');
fs.mkdirSync(bakDir, { recursive: true });
const bak = path.join(bakDir, 'zh-concept-links.json.' + Date.now() + '.bak');
fs.copyFileSync(OUTP, bak);
const sha = crypto.createHash('sha256').update(fs.readFileSync(OUTP)).digest('hex');
fs.writeFileSync(bak + '.sha256', sha + '  ' + path.basename(bak) + '\n');
console.log('备份:', path.basename(bak), 'sha256=' + sha.slice(0, 16) + '…');

const counts = {};
for (const l of links) counts[l.relation] = (counts[l.relation] || 0) + 1;
fs.writeFileSync(OUTP, JSON.stringify({
  ...linksDoc,
  policy: '双族同判定型；分歧对五裁判终裁（majority3 / plurality+FS）；余对 mimo-synthesis 精读裁定（定义为准、票面为证、F-S 为参）。链接只标注关系，不改任何 ID/词形/义项',
  ts: new Date().toISOString(),
  counts,
  links,
}, null, 1) + '\n');
console.log('关系分布:', JSON.stringify(counts), '→ data/zh-concept-links.json');
const typed = links.filter((l) => l.relation !== 'uncertain').length;
console.log('可用率:', typed + '/' + links.length, '(' + Math.round(typed / links.length * 1000) / 10 + '%)');
