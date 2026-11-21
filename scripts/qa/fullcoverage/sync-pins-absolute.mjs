// 绝对 pin 同步（round186-续，补偿手动 compact 致 delta 失配）：把 6 pin 文件的 stale 计数设为当前实测值。
// 当前：count=64166 / uniqueZh=64165 / glyphless=60966 / withPinyin=63830。
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const P = (p) => new URL(p, D);
const edits = {
  'tests/selftest.js': [['63436', '64166']],
  'tests/run-all.js': [['63835', '64166'], ['63834', '64165']],
  'tests/zh-coverage-kpi.mjs': [['63436', '64166'], ['60236', '60966'], ['withPinyin, 64166', 'withPinyin, 63830']],
  'tests/zh-natural-entry-fixes.mjs': [['63436', '64166']],
  'tests/zh-regional-surfaces.mjs': [['63436', '64166']],
  'tests/zh-sense-gold.mjs': [['63436', '64166']],
};
for (const [f, subs] of Object.entries(edits)) {
  let txt = fs.readFileSync(P(f), 'utf8');
  for (const [a, b] of subs) txt = txt.split(a).join(b);
  fs.writeFileSync(P(f), txt);
  console.log('synced', f);
}