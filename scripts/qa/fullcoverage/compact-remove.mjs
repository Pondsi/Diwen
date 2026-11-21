// 移除遮蔽测试 fixture 的概念 + id 压实（round186-续）：移除 id=63240「喝水」，>63240 全部 -1 保 id 连续不变量。
// 更新 roots/surfaces(zh/zh-TW)/bulk(+verified) 引用；备份+SHA256。之后跑 merge 重生成 export+pin。
// 用法：node compact-remove.mjs [id=63240] [lemma=喝水]
import fs from 'node:fs';
import crypto from 'node:crypto';
const D = new URL('../../../', import.meta.url);
const GID = parseInt(process.argv[2] || '63240', 10);
const LEMMA = process.argv[3] || '喝水';
const files = ['data/roots.json', 'data/surfaces/zh.json', 'data/surfaces/zh-TW.json', 'data/zh-sense-candidates-bulk.json', 'data/zh-sense-candidates-verified.json'];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const bdir = new URL('tmp/fullcoverage/compact-backup-' + stamp + '/', D);
fs.mkdirSync(bdir, { recursive: true });
const sha = {};
const remap = (c) => (c == null ? c : (c === GID ? null : (c > GID ? c - 1 : c)));
for (const f of files) {
  if (!fs.existsSync(new URL(f, D))) continue;
  const buf = fs.readFileSync(new URL(f, D));
  fs.writeFileSync(new URL(f.replace(/[/\\]/g, '__'), bdir), buf);
  sha[f] = crypto.createHash('sha256').update(buf).digest('hex');
  const j = JSON.parse(buf.toString('utf8'));
  if (f.includes('roots') && Array.isArray(j)) {
    const before = j.length;
    const out = [];
    for (const r of j) { if (r.id === GID) continue; r.id = remap(r.id); out.push(r); }
    fs.writeFileSync(new URL(f, D), JSON.stringify(out, null, 1) + '\n'); console.log(f, before, '→', out.length, '(移除1+压实)');
  } else if (f.includes('surfaces')) {
    let del = 0, dec = 0;
    for (const k of Object.keys(j.concepts || {})) { const v = j.concepts[k]; if (v === GID) { delete j.concepts[k]; del++; } else if (v > GID) { j.concepts[k] = v - 1; dec++; } }
    if (j.size != null) j.size = Object.keys(j.concepts).length;
    fs.writeFileSync(new URL(f, D), JSON.stringify(j, null, 1) + '\n'); console.log(f, '删', del, '压实', dec, 'size', j.size);
  } else if (Array.isArray(j.entries)) {
    let delS = 0, remapS = 0, delEntry = 0;
    j.entries = j.entries.filter((e) => {
      e.senses = (e.senses || []).filter((s) => { if (s.concept === GID) { delS++; return false; } if (s.concept > GID) { s.concept -= 1; remapS++; } return true; });
      if (e.senses.length === 0) { delEntry++; return false; }
      return true;
    });
    fs.writeFileSync(new URL(f, D), JSON.stringify(j, null, 1) + '\n'); console.log(f, '删义', delS, '压实义', remapS, '删空条目', delEntry);
  }
}
fs.writeFileSync(new URL('SHA256.json', bdir), JSON.stringify(sha, null, 2));
console.log('备份', bdir.pathname);