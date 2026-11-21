// 定向移除遮蔽测试 fixtures 的扩张概念（round186-续）。当前：63240「喝水」遮蔽 v7「人喝水」致中日同句概念集不一致。
// 备份+SHA256；从 roots/surfaces zh+zh-TW/bulk 移除；保 v7 零回归。用法：node cleanup-shadow.mjs [id=63240] [lemma=喝水]
import fs from 'node:fs';
import crypto from 'node:crypto';
const D = new URL('../../../', import.meta.url);
const id = parseInt(process.argv[2] || '63240', 10);
const lemma = process.argv[3] || '喝水';
const files = ['data/roots.json', 'data/surfaces/zh.json', 'data/surfaces/zh-TW.json', 'data/zh-sense-candidates-bulk.json'];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const bdir = new URL('tmp/fullcoverage/cleanup-backup-' + stamp + '/', D);
fs.mkdirSync(bdir, { recursive: true });
const sha = {};
for (const f of files) { const b = fs.readFileSync(new URL(f, D)); fs.writeFileSync(new URL(f.replace(/[/\\]/g, '__'), bdir), b); sha[f] = crypto.createHash('sha256').update(b).digest('hex'); }
fs.writeFileSync(new URL('SHA256.json', bdir), JSON.stringify(sha, null, 2));
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(new URL(f, D), 'utf8'));
  if (f.includes('roots')) { const before = j.length; const n = j.filter((x) => x.id !== id); fs.writeFileSync(new URL(f, D), JSON.stringify(n, null, 1) + '\n'); console.log(f, before, '→', n.length); }
  else if (f.includes('surfaces')) { let removed = 0; for (const k of Object.keys(j.concepts || {})) if (j.concepts[k] === id) { delete j.concepts[k]; removed++; } if (j.size != null) j.size = Object.keys(j.concepts).length; fs.writeFileSync(new URL(f, D), JSON.stringify(j, null, 1) + '\n'); console.log(f, '移除', removed, 'size', j.size); }
  else { let removed = 0; if (Array.isArray(j.entries)) { j.entries = j.entries.filter((e) => { if (e.surface === lemma && (e.senses || []).every((s) => s.concept === id)) { removed++; return false; } return true; }); } fs.writeFileSync(new URL(f, D), JSON.stringify(j, null, 1) + '\n'); console.log(f, '移除条目', removed); }
}
console.log('备份', bdir.pathname);