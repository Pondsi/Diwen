import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const dropZh = new Set(['民','众','群','队','兵','官','师','客','妈','哥','班','职','权','情','意','力','数','色','形','味','界','图','器','机','网','线','板','铁','银','报','指','神','命','性','量']);
const keep = roots.filter((r) => !(String(r.field).startsWith('coreSingle') && dropZh.has(r.lemma_zh)));
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(keep, null, 2) + String.fromCharCode(10), 'utf8');
process.stdout.write('removed=' + (roots.length - keep.length) + ' total=' + keep.length + String.fromCharCode(10));
