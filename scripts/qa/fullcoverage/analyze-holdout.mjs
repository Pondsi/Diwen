// 分析 holdout 漂移：对比冻结 polysemyDegree 与当前候选库 senses 数。
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const D = new URL('../../../', import.meta.url);
const ho = JSON.parse(fs.readFileSync(new URL('data/zh-sense-gold-holdout.json', D), 'utf8'));
const cand = JSON.parse(fs.readFileSync(new URL('data/zh-sense-candidates.json', D), 'utf8'));
const bySurface = new Map(cand.entries.map((e) => [e.surface, e]));
const surfaces = [...new Set(ho.entries.map((e) => e.surface))];
console.log('holdout surfaces:', surfaces.length);
const drift = [];
for (const s of surfaces) {
  const frozenDeg = ho.entries.find((e) => e.surface === s).polysemyDegree;
  const cur = bySurface.get(s);
  const curDeg = cur ? cur.senses.length : 0;
  if (curDeg !== frozenDeg) drift.push({ surface: s, frozenDeg, curDeg, curKeys: cur ? cur.senses.map((x) => x.sense_key).join(',') : 'MISSING' });
}
console.log('DRIFTED surfaces:', drift.length);
for (const d of drift) console.log(`  ${d.surface}: frozen=${d.frozenDeg} current=${d.curDeg} [${d.curKeys}]`);
// freeze commit
const fc = execSync('git log --format=%h -1 -- data/zh-sense-gold-holdout.json', { cwd: D.pathname.replace(/^\//, '') }).toString().trim();
console.log('freeze commit:', fc);
try {
  const freezeCand = JSON.parse(execSync(`git show ${fc}:data/zh-sense-candidates.json`, { cwd: D.pathname.replace(/^\//, ''), maxBuffer: 1024 * 1024 * 64 }).toString());
  const fBySurface = new Map(freezeCand.entries.map((e) => [e.surface, e]));
  console.log('freeze-time entries:', freezeCand.entries.length);
  let restorable = 0;
  for (const d of drift) {
    const fe = fBySurface.get(d.surface);
    if (fe && fe.senses.length === d.frozenDeg) restorable++;
    console.log(`  ${d.surface}: freeze-time senses=${fe ? fe.senses.length : 'NA'} keys=${fe ? fe.senses.map((x) => x.sense_key).join(',') : 'NA'}`);
  }
  console.log('restorable from freeze commit:', restorable, '/', drift.length);
  fs.writeFileSync(new URL('tmp/fullcoverage/holdout-drift.json', D), JSON.stringify({ freezeCommit: fc, drift }, null, 1) + '\n');
} catch (e) { console.log('freeze cand read err:', String(e.message).slice(0, 100)); }