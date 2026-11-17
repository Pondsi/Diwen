import fs from 'node:fs';
import { loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const rootset = new Set(roots.map((r) => r.id));
const S = JSON.parse(fs.readFileSync('data/surfaces/th.json', 'utf8'));
const P = JSON.parse(fs.readFileSync('data/particles/th.json', 'utf8'));

// want=1043, steal=1077, see=21, catch=1187, seek=30, keep=65
const ADD = [
  ['อยาก', 1043, 'want'],
  ['ปราถนา', 2235, 'desire'],
  ['กุม', 1187, 'catch (hold)'],
  ['ขโมย', 1077, 'steal'],
  ['แล', 21, 'see (archaic/compound)'],
  ['ดูแล', null, 'skip: 复合词，靠 ดู+แล'],
  ['ประหยัด', null, 'skip-no-root'],
  ['ออม', null, 'skip-no-root'],
  ['กัน', null, 'skip: 相互助词 → particles'],
  ['วันเสาร์', 541, 'week? no — skip'],
  ['เสาร์', null, 'skip-no-root'],
  ['คณิต', null, 'skip-no-root'],
  ['เลข', 171, 'number'],
  ['ญี่ปุ่น', null, 'skip-no-root'],
  ['อังกฤษ', null, 'skip-no-root'],
  ['โจร', null, 'skip-no-root'],
];

const ADD_P = [
  ['กัน', 'DEG'],
  ['กันเอง', 'DEG'],
  ['อย่างยิ่ง', 'DEG'],
  ['ไว้ใจ', null],
];

let addedS = 0, addedP = 0;
const log = [];
for (const [w, id, note] of ADD) {
  if (id == null) { log.push(`SKIP ${w} (${note})`); continue; }
  if (!rootset.has(id)) { log.push(`BAD-ID ${w} ${id}`); continue; }
  if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`EXISTS ${w}=${S.concepts[w]}`); continue; }
  S.concepts[w] = id; addedS++;
  log.push(`ADD-S ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})`);
}
for (const [w, role] of ADD_P) {
  if (!role) { log.push(`SKIP-P ${w}`); continue; }
  if (Object.prototype.hasOwnProperty.call(P.particles, w)) { log.push(`EXISTS-P ${w}`); continue; }
  if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`CONFLICT ${w}`); continue; }
  P.particles[w] = role; addedP++;
  log.push(`ADD-P ${w} -> ${role}`);
}

S.size = Object.keys(S.concepts).length;
P.size = Object.keys(P.particles).length;
fs.writeFileSync('data/surfaces/th.json', JSON.stringify(S, null, 2) + '\n', 'utf8');
fs.writeFileSync('data/particles/th.json', JSON.stringify(P, null, 2) + '\n', 'utf8');
fs.writeFileSync('tmp/_addlog2.txt', log.join('\n') + `\n---addedS=${addedS} addedP=${addedP} totalS=${S.size} totalP=${P.size}`, 'utf8');
console.log(`addedS=${addedS} addedP=${addedP} totalS=${S.size} totalP=${P.size}`);
