// verified-bulk 增强陪审应用（task #102，定理4）：读 jury-mimo.json 裁定，从 wsd-enhance-verified.json 剔除 unfaithful 面。
// 仅保留跨家族陪审判 faithful 的面（构造诚实性+忠实原义+可区分）；unfaithful 面诚实剔除待复审，不发布。
// 用法：node scripts/qa/fullcoverage/enhance-jury-apply.mjs
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const writeJ = (p, o) => fs.writeFileSync(new URL(p, D), JSON.stringify(o, null, 1) + '\n');
const enhPath = 'data/wsd-enhance-verified.json';
const enh = readJ(enhPath);
const entries = enh.entries || enh;
const juryPath = 'tmp/enhance-gen/jury-mimo.json';
if (!fs.existsSync(new URL(juryPath, D))) { console.log('无陪审裁定，跳过'); process.exit(0); }
const jury = readJ(juryPath);
const verdicts = jury.verdicts || {};
const kept = {}, dropped = [];
for (const [sf, e] of Object.entries(entries)) {
  const v = verdicts[sf];
  if (v && v.verdict === 'unfaithful') { dropped.push({ surface: sf, issue: v.issue }); continue; }
  // 未判面保守保留（机械门已过；陪审增量续跑覆盖）；已判 faithful 保留。
  kept[sf] = v ? { ...e, jury: 'faithful' } : e;
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.mkdirSync(new URL('tmp/enhance-gen/backup-' + stamp + '/', D), { recursive: true });
fs.writeFileSync(new URL('tmp/enhance-gen/backup-' + stamp + '/wsd-enhance-verified.json', D), JSON.stringify(enh, null, 1) + '\n');
writeJ(enhPath, { ...enh, n: Object.keys(kept).length, entries: kept, juryApplied: { family: 'mimo', judged: Object.keys(verdicts).length, dropped: dropped.length } });
writeJ('tmp/enhance-gen/jury-dropped.json', { dropped });
console.log('jury apply: kept', Object.keys(kept).length, '| dropped(unfaithful)', dropped.length, '| judged', Object.keys(verdicts).length, '/', Object.keys(entries).length);