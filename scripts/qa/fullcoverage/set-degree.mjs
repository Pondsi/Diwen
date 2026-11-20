// D1 数据层：为程度连续统概念赋内在 degree float64[0,1]（干↔湿轴等），重生成导出。additive。
import fs from 'node:fs';
import { toYaml, toOwl } from '../../../src/lexicon/export.js';
const D = new URL('../../../', import.meta.url);
const roots = JSON.parse(fs.readFileSync(new URL('data/roots.json', D), 'utf8'));
// 湿润度轴（0=极干 → 1=极湿）；程度概念取轴上位置
const DEG = {
  微干: 0.15, 半干: 0.4, 干燥: 0.05,
  微湿: 0.3, 半湿: 0.5, 潮湿: 0.7, 湿润: 0.65, 湿透: 0.95,
  微亮: 0.2, 极暗: 0.05, 朦胧: 0.35, 隐约: 0.25,
};
let n = 0;
for (const r of roots) {
  if (r.lemma_zh in DEG) { r.degree = DEG[r.lemma_zh]; r.degree_axis = 'intensity'; n++; }
}
fs.writeFileSync(new URL('data/roots.json', D), JSON.stringify(roots, null, 1) + '\n');
fs.writeFileSync(new URL('data/roots.yaml', D), toYaml(roots));
fs.writeFileSync(new URL('data/diwen-ontology.owl', D), toOwl(roots));
console.log('degree set on', n, 'concepts; roots', roots.length);