import fs from 'node:fs';

const TAGS = new Set(['v','n','t','q','c','m','o','r','h','a','p','x','w','g','b','s','l','f','e','in','out','up','off','on','no','for','at','same']);
const base = (s) => { const i = s.lastIndexOf('_'); if (i < 1) return null; const b = s.slice(0, i), t = s.slice(i + 1); return TAGS.has(t) && b ? b : null; };

function audit(sPath, pPath, label) {
  const S = JSON.parse(fs.readFileSync(sPath, 'utf8'));
  const P = JSON.parse(fs.readFileSync(pPath, 'utf8'));
  const sk = Object.keys(S.concepts), pk = Object.keys(P.particles);
  const pset = new Set(pk);
  const cross = sk.filter((k) => pset.has(k));
  const aliasClash = [];
  for (const k of sk) {
    const b = base(k);
    if (b && pset.has(b.toLowerCase()) && !Object.prototype.hasOwnProperty.call(S.concepts, b)) aliasClash.push(`${k} -> ${b}`);
  }
  const dead = pk.filter((k) => !/[\p{L}\p{M}]/u.test(k));
  console.log(`${label}: A(cross)=${cross.length} [${cross.join(',')}]`);
  console.log(`${label}: B(alias clash)=${aliasClash.length} [${aliasClash.join(',')}]`);
  console.log(`${label}: dead keys=${dead.length} [${dead.join(',')}]`);
}

audit('data/_ru-tr-backup-20261115/ru.surfaces.json', 'data/_ru-tr-backup-20261115/ru.particles.json', 'ru BEFORE');
audit('data/surfaces/ru.json', 'data/particles/ru.json', 'ru AFTER ');
audit('data/_ru-tr-backup-20261115/tr.surfaces.json', 'data/_ru-tr-backup-20261115/tr.particles.json', 'tr BEFORE');
audit('data/surfaces/tr.json', 'data/particles/tr.json', 'tr AFTER ');
