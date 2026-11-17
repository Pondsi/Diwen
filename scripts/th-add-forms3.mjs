import fs from 'node:fs';

// 泰语常用同义词/近义词补形：只补语义确凿的（同概念）
const ADD = [
  ['ดิน', 1065],
  ['หิน', 536],
  ['พูดคุย', 1559],
  ['บอก', 1005],
  ['มอง', 1010],
  ['เห็น', 21],
  ['ฟัง', 22],
  ['ได้ยิน', 22],
  ['เดินทาง', 831],
  ['ตอนเช้า', 544],
  ['ตอนบ่าย', 545],
  ['ตอนเย็น', 546],
  ['กลางคืน', 148],
  ['วันนี้', 1578],
  ['มาก', 2381],
  ['ทั้งหมด', 6],
  ['โทรศัพท์', 481],
  ['คอมพิวเตอร์', 482],
  ['หนังสือ', 255],
  ['โรงเรียน', 254],
  ['โรงพยาบาล', 338],
  ['ตลาด', 275],
  ['ร้าน', 373],
];

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const S = JSON.parse(fs.readFileSync('data/surfaces/th.json', 'utf8'));
const P = JSON.parse(fs.readFileSync('data/particles/th.json', 'utf8'));
const log = [];
let n = 0;
for (const [w, id] of ADD) {
  if (!byId.has(id)) { log.push(`BAD-ID ${w} ${id}`); continue; }
  if (S.concepts[w] !== undefined) { log.push(`EXISTS-S ${w}=${S.concepts[w]}`); continue; }
  if (P.particles[w] !== undefined) { log.push(`IN-PARTICLES ${w}=${P.particles[w]}`); continue; }
  S.concepts[w] = id; n++;
  log.push(`ADD ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})`);
}
S.size = Object.keys(S.concepts).length;
fs.writeFileSync('data/surfaces/th.json', JSON.stringify(S, null, 2) + '\n', 'utf8');
fs.writeFileSync('tmp/_addlog3.txt', log.join('\n') + `\n---added=${n} total=${S.size}`, 'utf8');
console.log('added', n, 'total', S.size);
