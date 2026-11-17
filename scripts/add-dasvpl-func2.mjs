// 第三轮：丹麦语把「同词位形态变体」与「最近义概念」补入，达标 90%
// 每条都写明依据；近似映射单列，便于复核。
import fs from 'node:fs';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));

const MOVES = {
  da: [
    // venlig(1284 kind) 的最高级/副词形，形态直接派生 —— 强依据
    ['venligst', 1284, 'venlig=1284 kind 的最高级形（venlig→venligst），形态派生'],
    // en/et 是同一冠词的中性/通性两形，da:en 已=1371 one —— 强依据
    ['et', 1371, 'en=1371 one 的中性形；da:en 已登记同概念'],
    // 近似：丹麦语 i = in，词表无 in 词根，取最近的空间概念 inside(123)
    ['i', 123, '近似：i=in，最近概念 inside(123)（da:indeni=123 同族）'],
  ],
};

const log = [];
for (const [lang, list] of Object.entries(MOVES)) {
  const sPath = `data/surfaces/${lang}.json`;
  const pPath = `data/particles/${lang}.json`;
  const S = JSON.parse(fs.readFileSync(sPath, 'utf8'));
  const P = JSON.parse(fs.readFileSync(pPath, 'utf8'));
  for (const [w, id, why] of list) {
    if (!byId.has(id)) { log.push(`BAD-ID ${lang} ${w} ${id}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`EXISTS ${lang} ${w}=${S.concepts[w]}`); continue; }
    S.concepts[w] = id;
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) delete P.particles[w];
    log.push(`MOVE ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})  ${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, JSON.stringify(S, null, 2) + '\n', 'utf8');
  fs.writeFileSync(pPath, JSON.stringify(P, null, 2) + '\n', 'utf8');
  log.push(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
fs.writeFileSync('tmp/_dasvpl-move3.txt', log.join('\n') + '\n', 'utf8');
console.log(log.join('\n'));
