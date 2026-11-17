// 第二轮：把语料里「被判为语法词、但与 5+ 语言先例冲突」的实义词归位到概念。
// 只做一处：ru вместе（一起）—— uk:разом / cs:spolu / pl:razem / sv:tillsammans / nb:sammen /
// da:sammen / it:insieme 全部在 surfaces 里映射到 2356 along；ru 却挂在 particles 的 DEG 位。
import fs from 'node:fs';
const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));

const MOVES = { ru: [['вместе', 2356, 'uk:разом / cs:spolu / pl:razem / sv:tillsammans / nb:sammen / it:insieme 均=2356']] };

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
    const hadP = Object.prototype.hasOwnProperty.call(P.particles, w);
    if (hadP) delete P.particles[w];
    console.log(`MOVE ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh}) particles:${hadP ? 'removed' : 'absent'}  ${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, render(S, styleOf(sRaw)), 'utf8');
  fs.writeFileSync(pPath, render(P, styleOf(pRaw)), 'utf8');
  console.log(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
