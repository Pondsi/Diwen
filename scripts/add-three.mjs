import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const used = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
let id = Math.max(...roots.map((r) => r.id));
for (const [e, z, t] of [['road','路','Object'],['money','钱','Object'],['mother','母亲','Object']]) {
  if (roots.some((r) => r.lemma_en === e)) continue;
  let pair = null;
  for (let a = 0; a <= 59 && !pair; a += 1) for (let b = 0; b <= 24; b += 1) if (!used.has(a + ':' + b)) { pair = [a, b]; break; }
  used.add(pair[0] + ':' + pair[1]); id += 1;
  roots.push({ id, s3a: pair[0], s3b: pair[1], field: 'universal4', lemma_en: e, lemma_zh: z, bfo_type: t, place: [{ role: 'C', type: t }], nsm: ['SOMETHING'] });
}
roots.forEach((r, i) => { r.id = i + 1; });
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(roots, null, 2) + String.fromCharCode(10), 'utf8');
process.stdout.write('total=' + roots.length + String.fromCharCode(10));
