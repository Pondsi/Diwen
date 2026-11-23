// 场标签溯源分级（发布口径要公布的数）。机械重算，不依赖计划文件。
// 家族票定义：
//   本地家族 = 共识期粗标签 field-map.json；若概念是策展当时自标入库，则其自标就是当前 field ⇒ 本地票取 a ?? 当前 field。
//   云端家族 = field-map-mimo*.json 合集（mimo-v2.6-flash）。第三家族 = field-map-agent.json（子代理票）。
// 已写场分档：T1 双家族一致(经共识) / T1' 双家族一致(策展自标被云端独立复核) / T1b 第三票裁决 /
//   无第二意见 / 本地胜(云端否决) / 云端胜(本地否决) / 两票皆不同。
// abstract1 池分档：双家族同判 abstract / 分歧已有第三票 / 分歧缺第三票 / 无云端第二意见。
import fs from 'node:fs';
import path from 'node:path';
const ROOT = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const FIELD_MAP = { tech: 'technology', technology: 'technology', food: 'food2', emotion: 'emotion2', social: 'social', body: 'health2', health: 'health2', nature: 'space', abstract: 'abstract1', education: 'education', commerce: 'commerce', transport: 'city', city: 'city', media: 'media2', speech: 'speech', perception: 'perception', time: 'time', space: 'space', quantity: 'quantity', evaluation: 'evaluation', governance: 'governance', office: 'office', everyday: 'everyday2a', family: 'social', animal: 'animal3', plant: 'plant1' };
const map = (x) => (x ? FIELD_MAP[x] || 'abstract1' : null);
// roots.json 可能正被监督合并写盘（writeFileSync 非原子）→ 解析失败重试
function readJson(f, tries = 8) {
  for (let i = 0; ; i++) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (i >= tries) throw e; const t = Date.now(); while (Date.now() - t < 1500) { /* 等待 */ } } }
}
const roots = readJson(D('roots.json'));
const local = readJson(T('field-map.json'));
const cloud = {}; for (const f of ['field-map-mimo.json', 'field-map-mimo2.json', 'field-map-mimo3.json']) { try { Object.assign(cloud, readJson(T(f))); } catch (e) { console.log('缺云端文件', f); } }
const agent = (() => { try { return readJson(T('field-map-agent.json')); } catch (e) { return {}; } })();
const dw = new Set(Object.keys(readJson(T('drafts-mapull.json')).results));
const inScope = roots.filter((r) => dw.has(r.lemma_zh));

const cnt = {};
const bump = (k) => { cnt[k] = (cnt[k] || 0) + 1; };
for (const r of inScope) {
  const w = r.lemma_zh, a = map(local[w]), cv = map(cloud[w]), av = map(agent[w]);
  const lv = a || r.field;                     // 本地家族票（自标即当前 field）
  const sfx = r.field === 'abstract1' ? '·未验证池' : '·已写场';
  if (!cv) { bump('无云端第二意见' + sfx); continue; }
  if (cv === lv && cv === r.field) { bump((a ? 'T1双家族一致(共识写)' : "T1'双家族一致(自标+云端复核)") + sfx); continue; }
  if (av === r.field) { bump('T1b第三票裁决' + sfx); continue; }
  if (av) { bump('三票各异·留原样' + sfx); continue; }
  if (r.field === lv) bump('本地胜·云端否决' + sfx);
  else if (r.field === cv) bump('云端胜·本地否决' + sfx);
  else bump('两票皆不同于当前field' + sfx);
}
const keys = Object.keys(cnt).sort();
const sumAll = keys.reduce((s, k) => s + cnt[k], 0);
const written = inScope.filter((r) => r.field !== 'abstract1').length;
const pool = inScope.length - written;
const add = (suf) => keys.filter((k) => k.endsWith(suf)).reduce((s, k) => s + cnt[k], 0);
console.log('机械一致性: 分档和', sumAll, 'vs 在域概念', inScope.length, sumAll === inScope.length ? 'OK' : 'MISMATCH',
  '| 已写场', add('·已写场'), 'vs', written, add('·已写场') === written ? 'OK' : 'MISMATCH',
  '| 未验证池', add('·未验证池'), 'vs', pool, add('·未验证池') === pool ? 'OK' : 'MISMATCH');
for (const k of keys) console.log(' ', k, cnt[k], (cnt[k] / inScope.length * 100).toFixed(2) + '%');
const agree = (cnt["T1'双家族一致(自标+云端复核)·已写场"] || 0), contestedW = keys.filter((k) => k.endsWith('·已写场') && /否决|各异|不同于/.test(k)).reduce((s, k) => s + cnt[k], 0);
console.log(JSON.stringify({
  roots: roots.length, 在mapull域概念: inScope.length, abstract1全域: roots.filter((r) => r.field === 'abstract1').length,
  已写场: written, 未验证池: pool,
  有云端第二意见_已写场: written - (cnt['无云端第二意见·已写场'] || 0),
  自标获云端复核一致: agree, 自标被云端否决: contestedW,
  本地自标精度代理: (agree / (agree + contestedW)).toFixed(4),
}, null, 1));
