import fs from 'node:fs';
import { loadSurfacePack, matchSurfaces, loadParticlePack } from '../src/lexicon/surfaces.js';

const lang = process.argv[2] ?? 'th';
const corpusPath = process.argv[3] ?? `tmp/m8-samples/${lang}.json`;
const lines = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));

const pack = loadSurfacePack(lang);
const part = loadParticlePack(lang);

let chars = 0, matched = 0, pchars = 0;
const segMap = new Map();
const lineDetail = [];

for (const line of lines) {
  const m = matchSurfaces(line, lang, { pack });
  chars += m.contentChars;
  matched += m.matchedChars;
  pchars += m.particleChars;

  // 未命中字符：charSpans（逐字）。合并成连续片段。
  const marks = new Array(line.length).fill('.');
  for (const sp of m.spans) for (let k = sp.start; k < sp.end; k++) marks[k] = 'M';
  for (const sp of m.particleSpans) for (let k = sp.start; k < sp.end; k++) marks[k] = 'P';

  const segs = [];
  let cur = '';
  for (let i = 0; i <= line.length; i++) {
    if (i < line.length && marks[i] === '.') { cur += line[i]; }
    else { if (cur) { segs.push(cur); cur = ''; } }
  }
  for (const s of segs) segMap.set(s, (segMap.get(s) ?? 0) + 1);
  lineDetail.push({ line, cov: m.contentChars ? m.matchedChars / m.contentChars : 0, segs });
}

const cov = chars ? matched / chars : 0;
const und = chars ? (matched + pchars) / chars : 0;
const out = [];
out.push(`LANG ${lang} lines=${lines.length}`);
out.push(`concept coverage (matched/contentChars) = ${(cov * 100).toFixed(2)}%  (${matched}/${chars})`);
out.push(`understood coverage (+particles)         = ${(und * 100).toFixed(2)}%`);
out.push(`surface entries=${Object.keys(pack.concepts).length}  particle entries=${part ? part.map.size : 0}`);
out.push('');
out.push('=== UNMATCHED SEGMENTS (count, seg, charlen) ===');
const sorted = [...segMap.entries()].sort((a, b) => b[0].length * b[1] - a[0].length * a[1]);
for (const [w, c] of sorted) out.push(`${c}\t${[...w].length}\t${w}`);
out.push('');
out.push('=== LINES WITH GAPS ===');
for (const d of lineDetail) if (d.segs.length) out.push(`${(d.cov * 100).toFixed(0)}%\t${d.line}\t[${d.segs.join(' / ')}]`);
fs.writeFileSync('tmp/_th_audit.txt', out.join('\n'), 'utf8');
console.log('ok', (cov * 100).toFixed(2), 'segments', segMap.size);
