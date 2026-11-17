import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ROUND = path.join(ROOT, 'tmp/research-20261115/round4-1834');
const FROZEN = path.join(ROUND, 'frozen');
const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = read(path.join(ROUND, 'SNAPSHOT.json'));
for (const item of manifest.files) {
  assert.equal(digest(fs.readFileSync(path.join(FROZEN, item.path))), item.sha256, `frozen file changed: ${item.path}`);
}
const current = process.argv.includes('--current');
const codeRoot = current ? ROOT : FROZEN;
const guardFiles = ['src/lexicon/surfaces.js', 'src/lexicon/semitic.js',
  ...['ar', 'fa'].flatMap((lang) => [`data/surfaces/${lang}.json`, `data/particles/${lang}.json`])];
const beforeHashes = Object.fromEntries(guardFiles.map((file) => [file, digest(fs.readFileSync(path.join(codeRoot, file)))]));
const { matchSurfaces } = await import(pathToFileURL(path.join(codeRoot, 'src/lexicon/surfaces.js')).href);
const datasetPath = path.join(FROZEN, 'tmp/research-20261115/language-batch/semitic-heldout-v3.json');
const scriptPath = fileURLToPath(import.meta.url);
const historicalPath = path.join(ROOT, 'tmp/research-20261115/language-batch/semitic-heldout-v3-result.json');
const auxiliaryGuards = [datasetPath, scriptPath, historicalPath];
const auxiliaryHashes = Object.fromEntries(auxiliaryGuards.map((file) => [path.relative(ROOT, file), digest(fs.readFileSync(file))]));
const dataset = read(datasetPath);
const identity = (span) => `${span.start}:${span.end}:${span.id}`;
const tokenRE = /[\p{Script=Arabic}\p{M}\u200C\u200D]+/gu;

function charOwners(text, spans) {
  const owners = new Array(text.length).fill(null);
  for (const span of spans) {
    assert.ok(Number.isInteger(span.start) && span.start >= 0 && span.end <= text.length && span.end > span.start);
    for (let i = span.start; i < span.end; i += 1) {
      assert.equal(owners[i], null, 'overlapping concept spans');
      owners[i] = span.id;
    }
  }
  return owners;
}
function tokenState(spans, start, end) {
  const exact = spans.find((s) => s.start === start && s.end === end);
  if (exact) return { kind: 'full', id: exact.id, via: exact.viaSemitic ?? exact.viaClitic ?? (exact.viaAlias ? 'alias' : exact.viaStem ? 'stem' : 'exact'), span: exact };
  const partial = spans.filter((s) => s.start < end && s.end > start);
  return partial.length ? { kind: 'partial', ambiguousOverlap: partial.length > 1, spans: partial } : { kind: 'miss' }; 
}

const report = {
  schema: 'diwen-semitic-paired-regression/1',
  at: new Date().toISOString(),
  provenance: {
    snapshot: path.relative(ROOT, path.join(ROUND, 'SNAPSHOT.json')),
    datasetHash: digest(fs.readFileSync(path.join(FROZEN, 'tmp/research-20261115/language-batch/semitic-heldout-v3.json'))),
    codeAndLexicons: current ? 'same current files for both arms, hashes guarded during run' : 'same frozen files for both arms',
    hashes: beforeHashes,
    auxiliaryHashes,
    control: 'matchSurfaces(text, lang, {pack, particles, semitic:false})',
    treatment: 'matchSurfaces(text, lang, {pack, particles, semitic:true})',
    unit: 'UTF-16 offsets for character accounting; full token requires exact boundaries',
    role: 'regression-only; v3 has already informed debugging; not an independent holdout',
    semantics: 'no gold: new hits and ID differences are candidates for review, not accuracy',
  },
  languages: {},
};
for (const lang of ['ar', 'fa']) {
  const pack = read(path.join(codeRoot, `data/surfaces/${lang}.json`));
  const particlePack = read(path.join(codeRoot, `data/particles/${lang}.json`));
  const particles = { pack: particlePack, map: new Map(Object.entries(particlePack.particles).map(([k, v]) => [k.toLowerCase(), v])) };
  const sums = { sentences: 0, denominator: 0, controlConceptChars: 0, treatmentConceptChars: 0,
    controlUnderstoodChars: 0, treatmentUnderstoodChars: 0, newConceptChars: 0, lostConceptChars: 0,
    changedConceptChars: 0, stableConceptChars: 0, newStrictSpans: 0, removedStrictSpans: 0,
    controlFullTokens: 0, treatmentFullTokens: 0, controlPartialTokens: 0, treatmentPartialTokens: 0,
    controlMultiSpanTokens: 0, treatmentMultiSpanTokens: 0, changedParticleOwnershipChars: 0 }; 
  const rows = [];
  for (const text of dataset.langs[lang].sentences) {
    const before = JSON.stringify({ pack, particlePack });
    const off = matchSurfaces(text, lang, { pack, particles, semitic: false });
    const on = matchSurfaces(text, lang, { pack, particles, semitic: true });
    assert.equal(JSON.stringify({ pack, particlePack }), before, 'matcher mutated input packs');
    assert.equal(off.contentChars, on.contentChars, 'denominator changed between arms');
    const a = charOwners(text, off.spans), b = charOwners(text, on.spans);
    const pa = charOwners(text, off.particleSpans.map((s) => ({ ...s, id: s.role })));
    const pb = charOwners(text, on.particleSpans.map((s) => ({ ...s, id: s.role })));
    const diff = { newConceptChars: 0, lostConceptChars: 0, changedConceptChars: 0, stableConceptChars: 0,
      changedParticleOwnershipChars: 0 };
    for (let i = 0; i < text.length; i += 1) {
      if (a[i] === null && b[i] !== null) diff.newConceptChars += 1;
      else if (a[i] !== null && b[i] === null) diff.lostConceptChars += 1;
      else if (a[i] !== null && a[i] !== b[i]) diff.changedConceptChars += 1;
      else if (a[i] !== null) diff.stableConceptChars += 1;
      if (pa[i] !== pb[i]) diff.changedParticleOwnershipChars += 1;
    }
    const keysOff = new Set(off.spans.map(identity)), keysOn = new Set(on.spans.map(identity));
    const added = on.spans.filter((s) => !keysOff.has(identity(s)));
    const removed = off.spans.filter((s) => !keysOn.has(identity(s)));
    const tokens = [...text.matchAll(tokenRE)].map((m) => {
      const control = tokenState(off.spans, m.index, m.index + m[0].length);
      const treatment = tokenState(on.spans, m.index, m.index + m[0].length);
      sums.controlFullTokens += Number(control.kind === 'full');
      sums.treatmentFullTokens += Number(treatment.kind === 'full');
      sums.controlPartialTokens += Number(control.kind === 'partial');
      sums.treatmentPartialTokens += Number(treatment.kind === 'partial');
      sums.controlMultiSpanTokens += Number(control.ambiguousOverlap === true);
      sums.treatmentMultiSpanTokens += Number(treatment.ambiguousOverlap === true);
      let verdict = 'missBoth';
      if (control.kind === 'partial' || treatment.kind === 'partial') verdict = 'partial';
      else if (control.kind === 'full' && treatment.kind === 'full') verdict = control.id === treatment.id ? 'same' : 'repointed';
      else if (control.kind === 'full') verdict = 'removed';
      else if (treatment.kind === 'full') verdict = 'added';
      return { text: m[0], start: m.index, end: m.index + m[0].length, control, treatment, verdict }; 
    });
    sums.sentences += 1; sums.denominator += off.contentChars;
    sums.controlConceptChars += off.matchedChars; sums.treatmentConceptChars += on.matchedChars;
    sums.controlUnderstoodChars += off.understoodChars; sums.treatmentUnderstoodChars += on.understoodChars;
    sums.newStrictSpans += added.length; sums.removedStrictSpans += removed.length;
    for (const key of Object.keys(diff)) sums[key] += diff[key];
    assert.equal(on.matchedChars - off.matchedChars, diff.newConceptChars - diff.lostConceptChars);
    assert.equal(diff.changedConceptChars, 0, 'existing concept IDs changed');
    assert.equal(diff.changedParticleOwnershipChars, 0, 'grammar ownership changed');
    if (current) assert.equal(diff.lostConceptChars, 0, 'current safety layer lost existing concept chars');
    rows.push({ text, ...diff, added, removed, tokens });
  }
  assert.equal(sums.treatmentConceptChars - sums.controlConceptChars, sums.newConceptChars - sums.lostConceptChars);
  report.languages[lang] = { ...sums, controlCharacterCoverage: sums.controlConceptChars / sums.denominator,
    treatmentCharacterCoverage: sums.treatmentConceptChars / sums.denominator, rows };
}
for (const file of guardFiles) assert.equal(digest(fs.readFileSync(path.join(codeRoot, file))), beforeHashes[file], `input changed during run: ${file}`);
for (const file of auxiliaryGuards) assert.equal(digest(fs.readFileSync(file)), auxiliaryHashes[path.relative(ROOT, file)], `auxiliary input changed during run: ${file}`);
report.provenance.frozenDuringRun = true;
report.provenance.checkedFileCount = guardFiles.length + auxiliaryGuards.length;
report.provenance.historicalReportUnchanged = true;
const out = path.join(ROUND, `paired-regression-${current ? 'current-' : 'frozen-'}${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
for (const [lang, { rows, ...summary }] of Object.entries(report.languages)) console.log(lang, JSON.stringify(summary));
console.log('report', out);
