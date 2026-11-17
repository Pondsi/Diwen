import fs from 'node:fs';
import { execSync } from 'node:child_process';

for (const lang of ['ru', 'tr']) {
  const head = JSON.parse(execSync(`git show HEAD:data/surfaces/${lang}.json`, { encoding: 'utf8', maxBuffer: 1e8 }));
  const before = JSON.parse(fs.readFileSync(`data/_ru-tr-backup-20261115/${lang}.surfaces.json`, 'utf8'));
  const hk = Object.keys(head.concepts), bk = Object.keys(before.concepts);
  const added = bk.filter((k) => !Object.prototype.hasOwnProperty.call(head.concepts, k));
  const removed = hk.filter((k) => !Object.prototype.hasOwnProperty.call(before.concepts, k));
  const changed = hk.filter((k) => Object.prototype.hasOwnProperty.call(before.concepts, k) && head.concepts[k] !== before.concepts[k]);
  console.log(`== ${lang} HEAD(${hk.length}) vs BEFORE(${bk.length})`);
  console.log(`  +${added.length}`, added.join(', '));
  console.log(`  -${removed.length}`, removed.join(', '));
  console.log(`  changed ${changed.length}`, changed.map((k) => `${k}:${head.concepts[k]}->${before.concepts[k]}`).join(', '));
}
