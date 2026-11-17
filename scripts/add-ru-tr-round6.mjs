// 第六轮：再修两个词干猜测错挂的常用实义动词
import fs from 'node:fs';
const roots = new Map(JSON.parse(fs.readFileSync('data/roots.json', 'utf8')).map((r) => [r.id, r]));
const ADD = {
  tr: [
    ['yiyor', 999, '词干猜错 351:food → 修 eat 999'],
    ['içerim', 1036, '词干猜错 123:inside → 修 drink 1036'],
  ],
};
const styleOf = (raw) => { const m = raw.match(/\n([ \t]+)"/); return { indent: m ? m[1].length : 2, sizeTwoSpace: /\n  "size":/.test(raw) }; };
const render = (obj, st) => { let s = JSON.stringify(obj, null, st.indent) + '\n'; if (st.sizeTwoSpace && st.indent === 1) s = s.replace(/\n "size":/, '\n  "size":'); return s; };
for (const [lang, list] of Object.entries(ADD)) {
  const sp = `data/surfaces/${lang}.json`, pp = `data/particles/${lang}.json`;
  const sRaw = fs.readFileSync(sp, 'utf8'), pRaw = fs.readFileSync(pp, 'utf8');
  const S = JSON.parse(sRaw), P = JSON.parse(pRaw);
  for (const [w, id, why] of list) {
    if (!roots.has(id)) { console.log('BAD-ID', lang, w, id); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { console.log('EXISTS', lang, w, S.concepts[w]); continue; }
    S.concepts[w] = id;
    const had = Object.prototype.hasOwnProperty.call(P.particles, w);
    if (had) delete P.particles[w];
    console.log(`ADD-S ${lang} ${w} -> ${id} (${roots.get(id).lemma_en}) ${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sp, render(S, styleOf(sRaw)), 'utf8');
  fs.writeFileSync(pp, render(P, styleOf(pRaw)), 'utf8');
  console.log(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
