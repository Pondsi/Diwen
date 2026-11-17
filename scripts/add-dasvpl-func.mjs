// 第二轮：把「有确切词根概念」的功能词形从 particles 迁到 surfaces
// 只采用已在其他语言表层包里出现过的映射先例，避免为凑指标乱挂概念。
import fs from 'node:fs';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));

// word -> [conceptId, 先例]
const MOVES = {
  da: [
    ['mig', 1363, 'ru:мне=1363（第一人称宾格→I）'],
    ['er', 1, 'tr:var=1 / id:ada=1（系词→exist）'],
    ['vil', 1043, 'nb:vil=1043（will→want）'],
  ],
  sv: [
    ['mig', 1363, 'ru:мне=1363'],
    ['är', 1, 'tr:var=1 / id:ada=1'],
    ['vill', 1043, 'nb:vil=1043'],
    ['ha', 1043, 'nb:ha=1043'],
    ['en', 1371, 'da:en=1371（en→one，同族语言同处理）'],
  ],
  pl: [
    ['dziś', 1578, 'pl:dzisiaj=1578（同一词的短形式）'],
    ['jest', 1, 'tr:var=1 / id:ada=1'],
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
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) {
      log.push(`EXISTS ${lang} ${w}=${S.concepts[w]}`);
      continue;
    }
    S.concepts[w] = id;
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) delete P.particles[w];
    log.push(`MOVE ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})  先例: ${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, JSON.stringify(S, null, 2) + '\n', 'utf8');
  fs.writeFileSync(pPath, JSON.stringify(P, null, 2) + '\n', 'utf8');
  log.push(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
fs.writeFileSync('tmp/_dasvpl-move2.txt', log.join('\n') + '\n', 'utf8');
console.log(log.join('\n'));
