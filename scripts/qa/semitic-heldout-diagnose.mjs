// Read-only diagnosis aligned with eval-semitic-heldout-v3.mjs.
// Uses the same bestSpan() overlap rule so the "lost" set matches exactly.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadParticlePack, loadSurfacePack, matchSurfaces } from '../../src/lexicon/surfaces.js';
import { buildSemiticIndex, resolveSemitic } from '../../src/lexicon/semitic.js';

const root = resolve(import.meta.dirname, '..', '..');
const batchDir = resolve(root, 'tmp', 'research-20261115', 'language-batch');
const dataset = JSON.parse(readFileSync(resolve(batchDir, 'semitic-heldout-v3.json'), 'utf8'));

const isWordChar = (ch) => /[\p{L}\p{N}\p{M}]/u.test(ch);
function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    if (!isWordChar(text[i])) { i += 1; continue; }
    let j = i;
    while (j < text.length && isWordChar(text[j])) j += 1;
    out.push({ start: i, end: j, surface: text.slice(i, j) });
    i = j;
  }
  return out;
}
function bestSpan(spans, start, end) {
  let best = null;
  for (const s of spans) {
    if (s.end <= start || s.start >= end) continue;
    const overlap = Math.min(s.end, end) - Math.max(s.start, start);
    if (overlap <= 0) continue;
    if (!best || overlap > best.overlap) best = { ...s, overlap };
  }
  return best;
}

const report = {};
for (const lang of ['ar', 'fa']) {
  const pack = loadSurfacePack(lang);
  const particles = loadParticlePack(lang);
  const index = buildSemiticIndex(pack.concepts, lang);
  const sentences = dataset.langs[lang].sentences;
  const kinds = { shortFloor: 0, particleRole: 0, morphologyLoss: 0, exactWouldKeep: 0, other: 0 };
  const rows = [];

  for (const text of sentences) {
    const base = matchSurfaces(text, lang, { pack, particles });
    for (const tk of tokenize(text)) {
      const b = bestSpan(base.spans, tk.start, tk.end);
      const p = resolveSemitic(tk.surface, lang, index);
      if (!b || p) continue; // we only classify lost
      const chars = [...tk.surface].length;
      let kind;
      if (Object.hasOwn(pack.concepts, tk.surface)) kind = 'exactWouldKeep';
      else if (chars < 3) kind = 'shortFloor';
      else if (particles?.map?.has(tk.surface.toLowerCase())) kind = 'particleRole';
      else if (b.viaStem || b.viaClitic || b.partial) kind = 'morphologyLoss';
      else kind = 'other';
      kinds[kind] += 1;
      rows.push({
        surface: tk.surface,
        chars,
        baselineId: b.id,
        baselineVia: b.viaClitic ? 'clitic' : b.viaStem ? 'stem' : b.partial ? 'partial' : 'exact',
        kind,
        sentence: text,
      });
    }
  }
  report[lang] = { counts: kinds, totalLost: rows.length, lost: rows };
}

const out = resolve(batchDir, 'semitic-heldout-v3-diagnosis.json');
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
for (const lang of ['ar', 'fa']) console.log(lang, JSON.stringify(report[lang].counts));
console.log('written', out);
