// 第三轮：语料里仍是「粒子」、但同族词在其他语言已挂概念的量化词归位。
// 判据只用「本表已有先例」，不做新推断：
//  - tr her      → 2376 each   （ru:каждый=2376、uk:кожен=2376、tr 自身 "her biri"=2376）
//  - tr daha     → 2381 more   （ru:больше=2381、uk:більше=2381、tr 自身 "daha fazla"=2381）
import fs from 'node:fs';
const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));

const MOVES = {
  tr: [
    ['her', 2376, 'ru:каждый / uk:кожен = 2376；本表 "her biri" 已=2376'],
    ['daha', 2381, 'ru:больше / uk:більше = 2381；本表 "daha fazla" 已=2381'],
  ],
};

const styleOf = (raw) => {
  const m = raw.match(/\n([ \t]+)"/);
  return { indent: m ? m[1].length : 2, sizeTwoSpace: /\n  "size":/.test(raw) };
};
const render = (obj, style) => {
  let s = JSON.stringify(obj, null, style.indent) + '\n';
  if (style.sizeTwoSpace && style.indent === 1) s = s.replace(/\n "size":/, '\n  "size":');
  return s;
};

for (const [lang, list] of Object.entries(MOVES)) {
  const sPath = `data/surfaces/${lang}.json`, pPath = `data/particles/${lang}.json`;
  const sRaw = fs.readFileSync(sPath, 'utf8'), pRaw = fs.readFileSync(pPath, 'utf8');
  const S = JSON.parse(sRaw), P = JSON.parse(pRaw);
  for (const [w, id, why] of list) {
    if (!byId.has(id)) { console.log(`BAD-ID ${lang} ${w}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { console.log(`EXISTS ${lang} ${w}=${S.concepts[w]}`); continue; }
    S.concepts[w] = id;
    const had = Object.prototype.hasOwnProperty.call(P.particles, w);
    if (had) delete P.particles[w];
    console.log(`MOVE ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh}) particles:${had ? 'removed' : 'absent'}  ${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, render(S, styleOf(sRaw)), 'utf8');
  fs.writeFileSync(pPath, render(P, styleOf(pRaw)), 'utf8');
  console.log(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
