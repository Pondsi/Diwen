import fs from 'node:fs';
import { loadSurfacePack, matchSurfaces, loadParticlePack } from '../src/lexicon/surfaces.js';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const rootset = new Set(roots.map((r) => r.id));

const S = JSON.parse(fs.readFileSync('data/surfaces/th.json', 'utf8'));
const P = JSON.parse(fs.readFileSync('data/particles/th.json', 'utf8'));

// 概念表面词形补充：每个都要求 roots.json 有确切概念
const ADD = [
  ['อร่อย', 1238, 'taste'],
  ['เที่ยว', 831, 'travel'],
  ['ท่องเที่ยว', 831, 'travel'],
  ['หา', 30, 'seek'],
  ['คุย', 1559, 'talk'],
  ['ดึก', 148, 'night'],
  ['สงบ', 1269, 'quiet'],
  ['เมื่อวาน', 547, 'yesterday'],
  ['บาน', 1604, 'bloom'],
  ['งาม', 1282, 'beautiful'],
  ['ทั้ง', 2377, 'both'],
  ['เมล์', 466, 'email'],
  ['ดูแล', null, 'skip-no-root'],
  ['ประหยัด', null, 'skip-no-root'],
  ['โจร', null, 'skip-no-root'],
  ['จับกุม', null, 'skip-no-root'],
  ['ญี่ปุ่น', null, 'skip-no-root'],
  ['อังกฤษ', null, 'skip-no-root'],
  ['คณิตศาสตร์', null, 'skip-no-root'],
];

// 词形补充：泰语常用固定搭配；同概念 id
const ADD_PHRASES = [
  ['เฉลิมฉลอง', 1632, 'festival'],
  ['ยีราฟ', null, 'skip'],
];

// 语法词补充（roles 见 data/particles/th.json）
const ADD_P = [
  ['แห่งใหม่', 'DET'],
  ['หน่อย', 'DEG'],
  ['สักหน่อย', 'DEG'],
  ['อย่าง', 'DEG'],
  ['ความ', 'PART'],
  ['ผู้', 'PART'],
  ['อัน', 'DET'],
  ['ใบ', 'DET'],
  ['คัน', 'DET'],
  ['ตัว', 'DET'],
  ['กี่', 'Q'],
  ['จน', 'SUB'],
  ['ก็', 'PART'],
  ['ที่ว่า', 'SUB'],
  ['เท่า', 'DEG'],
  ['เท่านั้น', 'DEG'],
  ['เอง', 'PART'],
  ['ด้วย', 'PREP'],
];

let addedS = 0, addedP = 0;
const log = [];
for (const [w, id, note] of [...ADD, ...ADD_PHRASES]) {
  if (id == null) { log.push(`SKIP ${w} (${note})`); continue; }
  if (!rootset.has(id)) { log.push(`BAD-ID ${w} ${id}`); continue; }
  if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`EXISTS ${w}=${S.concepts[w]}`); continue; }
  S.concepts[w] = id; addedS++;
  log.push(`ADD-S ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})`);
}
for (const [w, role] of ADD_P) {
  if (Object.prototype.hasOwnProperty.call(P.particles, w)) { log.push(`EXISTS-P ${w}=${P.particles[w]}`); continue; }
  if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`CONFLICT ${w} already in surfaces`); continue; }
  P.particles[w] = role; addedP++;
  log.push(`ADD-P ${w} -> ${role}`);
}

S.size = Object.keys(S.concepts).length;
P.size = Object.keys(P.particles).length;
fs.writeFileSync('data/surfaces/th.json', JSON.stringify(S, null, 2) + '\n', 'utf8');
fs.writeFileSync('data/particles/th.json', JSON.stringify(P, null, 2) + '\n', 'utf8');
fs.writeFileSync('tmp/_addlog.txt', log.join('\n') + `\n---\naddedS=${addedS} addedP=${addedP} totalS=${S.size} totalP=${P.size}`, 'utf8');
console.log(`addedS=${addedS} addedP=${addedP} sizeS=${S.size} sizeP=${P.size}`);
