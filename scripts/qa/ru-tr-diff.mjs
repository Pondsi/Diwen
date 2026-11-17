import fs from 'node:fs';
const pairs = [
  ['data/_ru-tr-backup-20261115/ru.surfaces.json', 'data/surfaces/ru.json'],
  ['data/_ru-tr-backup-20261115/ru.particles.json', 'data/particles/ru.json'],
  ['data/_ru-tr-backup-20261115/tr.surfaces.json', 'data/surfaces/tr.json'],
  ['data/_ru-tr-backup-20261115/tr.particles.json', 'data/particles/tr.json'],
];
for (const [b, c] of pairs) {
  const B = JSON.parse(fs.readFileSync(b, 'utf8'));
  const C = JSON.parse(fs.readFileSync(c, 'utf8'));
  const bk = B.concepts ? Object.keys(B.concepts) : Object.keys(B.particles);
  const ck = C.concepts ? Object.keys(C.concepts) : Object.keys(C.particles);
  const fold = (ks) => ks.map((k) => k.toLowerCase());
  const bd = fold(bk).length - new Set(fold(bk)).size;
  const cd = fold(ck).length - new Set(fold(ck)).size;
  const added = ck.filter((k) => !bk.includes(k));
  const removed = bk.filter((k) => !ck.includes(k));
  const changed = bk.filter((k) => ck.includes(k) && JSON.stringify((B.concepts ?? B.particles)[k]) !== JSON.stringify((C.concepts ?? C.particles)[k]));
  console.log(`${c}: folddup ${bd} -> ${cd} | +${added.length}(${added.join(',')}) -${removed.length}(${removed.join(',')}) changed=${changed.length} [${changed.join(',')}]`);
  // order check: baseline keys must appear in the same relative order
  const idx = new Map(ck.map((k, i) => [k, i]));
  let prev = -1, ordered = true;
  for (const k of bk) { const i = idx.get(k); if (i === undefined) continue; if (i < prev) { ordered = false; break; } prev = i; }
  console.log(`   key order preserved: ${ordered}`);
}
