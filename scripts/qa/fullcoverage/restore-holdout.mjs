// 恢复 holdout 保护面的候选条目至冻结态（修复扩容漂移），重生成候选库。
// 仅恢复漂移面（冻结 polysemyDegree ≠ 当前 senses 数）；概念本身保留在 roots（不删）。
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const D = new URL('../../../', import.meta.url);
const root = process.cwd();
const ho = JSON.parse(fs.readFileSync(new URL('data/zh-sense-gold-holdout.json', D), 'utf8'));
const candPath = new URL('data/zh-sense-candidates.json', D);
const cand = JSON.parse(fs.readFileSync(candPath, 'utf8'));
const fc = execSync('git log --format=%h -1 -- data/zh-sense-gold-holdout.json', { cwd: root }).toString().trim();
const freezeCand = JSON.parse(execSync(`git show ${fc}:data/zh-sense-candidates.json`, { cwd: root, maxBuffer: 1024 * 1024 * 64 }).toString());
const fBySurface = new Map(freezeCand.entries.map((e) => [e.surface, e]));
const surfaces = [...new Set(ho.entries.map((e) => e.surface))];
let restored = 0;
for (const s of surfaces) {
  const frozenDeg = ho.entries.find((e) => e.surface === s).polysemyDegree;
  const idx = cand.entries.findIndex((e) => e.surface === s);
  const cur = idx >= 0 ? cand.entries[idx] : null;
  if (cur && cur.senses.length === frozenDeg) continue; // 未漂移
  const fe = fBySurface.get(s);
  if (!fe || fe.senses.length !== frozenDeg) { console.log('SKIP no freeze match:', s); continue; }
  if (idx >= 0) cand.entries[idx] = fe; else cand.entries.push(fe);
  restored++;
  console.log('restored', s, '→', fe.senses.length, 'senses [' + fe.senses.map((x) => x.sense_key).join(',') + ']');
}
fs.writeFileSync(candPath, JSON.stringify(cand, null, 1) + '\n');
console.log('restored', restored, 'holdout surfaces from freeze commit', fc);