#!/usr/bin/env node
// eval-semitic-heldout-v3.mjs
//
// Read-only evaluation on the second independent ar/fa heldout set.
// Compares:
//   A) production baseline: matchSurfaces() from src/lexicon/surfaces.js (packs untouched)
//   B) prototype: exact, uniquely-owned surface resolution only, via
//      buildSemiticIndex() + resolveSemitic() from src/lexicon/semitic.js
//
// Reports per span: NEW (prototype only), WRONG (both but different concept),
// LOST (baseline only). Never writes to src/ or data/; writes only the result JSON.
// The heldout sentences must not be used to tune rules afterwards.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';
import { buildSemiticIndex, resolveSemitic } from '../../src/lexicon/semitic.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const BATCH_REL = path.join('tmp', 'research-20261115', 'language-batch');
const DATASET = path.join(ROOT, BATCH_REL, 'semitic-heldout-v3.json');
const RESULT = path.join(ROOT, BATCH_REL, 'semitic-heldout-v3-result.json');
const M8_REL = path.join('tmp', 'm8-samples');
const BLIND = path.join(ROOT, BATCH_REL, 'blind-baseline.json');

const LANGS = ['ar', 'fa'];
const TOKEN_RE = /[\p{Script=Arabic}\p{M}\u200C\u200D]+/gu;
const MARK_RE = /[\u064B-\u0652\u0670\u0640\u200C\u200D]/g;

function nfcPunct(s) {
  return String(s).normalize('NFC').replace(/\p{P}+/gu, '').replace(/\s+/gu, ' ').trim();
}
function dedupKey(s) {
  return nfcPunct(s).replace(/\s+/gu, '');
}
function looseKey(s) {
  return dedupKey(s).replace(MARK_RE, '');
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function tokenize(text) {
  const out = [];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    out.push({ surface: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function bestSpan(spans, start, end) {
  let best = null;
  let bestOv = 0;
  for (const sp of spans) {
    const ov = Math.min(end, sp.end) - Math.max(start, sp.start);
    if (ov > bestOv) {
      bestOv = ov;
      best = sp;
    }
  }
  if (!best) return null;
  return {
    id: best.id,
    partial: bestOv < end - start,
    viaStem: Boolean(best.viaStem),
    viaClitic: best.viaClitic || null,
    surface: best.surface,
  };
}

function loadOldSets(lang) {
  const entries = [];
  const m8 = path.join(ROOT, M8_REL, lang + '.json');
  if (fs.existsSync(m8)) {
    const arr = readJson(m8);
    for (const s of arr) entries.push({ text: s, source: 'm8-samples' });
  }
  if (fs.existsSync(BLIND)) {
    const blind = readJson(BLIND);
    const block = blind.languages && blind.languages[lang];
    const arr = block && Array.isArray(block.sentences) ? block.sentences : [];
    for (const s of arr) entries.push({ text: s, source: 'blind-baseline' });
  }
  return entries;
}

const dataset = readJson(DATASET);
const problems = [];
const dedupReport = {};

for (const lang of LANGS) {
  const block = dataset.langs[lang];
  const sentences = block && Array.isArray(block.sentences) ? block.sentences : [];
  if (sentences.length !== 30) problems.push(lang + ': expected 30 sentences, got ' + sentences.length);

  const oldEntries = loadOldSets(lang);
  const oldDedup = new Map();
  const oldLoose = new Map();
  for (const e of oldEntries) {
    oldDedup.set(dedupKey(e.text), e);
    oldLoose.set(looseKey(e.text), e);
  }

  const seen = new Map();
  const seenLoose = new Map();
  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i];
    if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(s)) problems.push(lang + '[' + i + ']: contains digits');
    if (/[A-Za-z\u0400-\u04FF]/.test(s)) problems.push(lang + '[' + i + ']: contains latin/cyrillic letters');
    if (!s.trim()) problems.push(lang + '[' + i + ']: empty');
    const k = dedupKey(s);
    const lk = looseKey(s);
    if (oldDedup.has(k)) problems.push(lang + '[' + i + ']: duplicate of ' + oldDedup.get(k).source);
    if (oldLoose.has(lk)) problems.push(lang + '[' + i + ']: loose-duplicate of ' + oldLoose.get(lk).source);
    if (seen.has(k)) problems.push(lang + '[' + i + ']: internal duplicate of #' + seen.get(k));
    if (seenLoose.has(lk)) problems.push(lang + '[' + i + ']: internal loose-duplicate of #' + seenLoose.get(lk));
    seen.set(k, i);
    seenLoose.set(lk, i);
  }

  dedupReport[lang] = {
    oldSetSize: oldEntries.length,
    checked: sentences.length,
    exactCollisions: 0,
    looseCollisions: 0,
  };
}

if (problems.length) {
  console.error('DATASET REJECTED:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}

// Frozen-input guard: the prototype and lexicons must be unchanged by this run.
const GUARDED = [
  path.join(ROOT, 'src', 'lexicon', 'semitic.js'),
  path.join(ROOT, 'src', 'lexicon', 'surfaces.js'),
  path.join(ROOT, 'data', 'surfaces', 'ar.json'),
  path.join(ROOT, 'data', 'surfaces', 'fa.json'),
  path.join(ROOT, 'data', 'particles', 'ar.json'),
  path.join(ROOT, 'data', 'particles', 'fa.json'),
];
const before = new Map();
for (const f of GUARDED) if (fs.existsSync(f)) before.set(f, sha256(f));

const report = {
  spec: {
    name: 'semitic-heldout-v3-result',
    dataset: path.relative(ROOT, DATASET),
    baseline: 'matchSurfaces() with production surface/particle packs',
    prototype: 'buildSemiticIndex() + resolveSemitic() exact unique ownership only',
    spanUnit: 'whitespace-delimited word (arabic script)',
    kinds: {
      agree: 'baseline and prototype resolve the token to the same concept',
      new: 'prototype resolves, baseline does not',
      wrong: 'both resolve, concepts differ (misdirection)',
      lost: 'baseline resolves, prototype does not',
      bothMiss: 'neither resolves',
    },
    note: 'Heldout sentences are evaluation-only. Rules and lexicons were not modified after seeing them.',
    generatedAt: new Date().toISOString(),
  },
  dedup: dedupReport,
  langs: {},
  summary: {},
};

for (const lang of LANGS) {
  const pack = loadSurfacePack(lang);
  const particles = loadParticlePack(lang);
  const index = buildSemiticIndex(pack.concepts, lang);
  const sentences = dataset.langs[lang].sentences;

  const totals = {
    tokens: 0,
    agree: 0,
    new: 0,
    wrong: 0,
    lost: 0,
    bothMiss: 0,
    baselineChars: 0,
    prototypeChars: 0,
    tokenChars: 0,
  };
  const rows = [];

  for (let i = 0; i < sentences.length; i += 1) {
    const text = sentences[i];
    const base = matchSurfaces(text, lang, { pack, particles });
    const tokens = tokenize(text);
    const per = { tokens: 0, agree: 0, new: 0, wrong: 0, lost: 0, bothMiss: 0 };
    const notable = [];

    for (const tk of tokens) {
      const b = bestSpan(base.spans, tk.start, tk.end);
      const p = resolveSemitic(tk.surface, lang, index);
      let kind;
      if (b && p) kind = b.id === p.id ? 'agree' : 'wrong';
      else if (b && !p) kind = 'lost';
      else if (!b && p) kind = 'new';
      else kind = 'bothMiss';

      per.tokens += 1;
      per[kind] += 1;
      totals.tokens += 1;
      totals[kind] += 1;
      totals.tokenChars += tk.end - tk.start;
      if (b) totals.baselineChars += tk.end - tk.start;
      if (p) totals.prototypeChars += tk.end - tk.start;

      if (kind !== 'agree') {
        notable.push({
          kind,
          surface: tk.surface,
          start: tk.start,
          end: tk.end,
          baselineId: b ? b.id : null,
          baselinePartial: b ? b.partial : null,
          baselineViaStem: b ? b.viaStem : null,
          baselineViaClitic: b ? b.viaClitic : null,
          prototypeId: p ? p.id : null,
          prototypeForm: p ? p.form : null,
          prototypeStrip: p ? p.strip : null,
        });
      }
    }

    rows.push({
      index: i,
      text,
      baseline: {
        spans: base.spans.length,
        particles: base.particleSpans.length,
        coverage: Number(base.coverage.toFixed(4)),
        understoodCoverage: Number(base.understoodCoverage.toFixed(4)),
        contentChars: base.contentChars,
        matchedChars: base.matchedChars,
      },
      prototype: {
        tokenCoverage: per.tokens ? Number((per.agree + per.new) === 0 ? 0 : (per.tokens - per.bothMiss - per.lost) / per.tokens) : 0,
      },
      counts: per,
      notable,
    });
  }

  report.langs[lang] = {
    packConcepts: Object.keys(pack.concepts).length,
    uniqueOwnedForms: index.size,
    totals,
    charCoverage: {
      baseline: totals.tokenChars ? Number((totals.baselineChars / totals.tokenChars).toFixed(4)) : 0,
      prototype: totals.tokenChars ? Number((totals.prototypeChars / totals.tokenChars).toFixed(4)) : 0,
    },
    sentences: rows,
  };
}

for (const lang of LANGS) {
  const t = report.langs[lang].totals;
  report.summary[lang] = {
    tokens: t.tokens,
    agree: t.agree,
    new: t.new,
    wrong: t.wrong,
    lost: t.lost,
    bothMiss: t.bothMiss,
    precisionVsBaseline: t.agree + t.wrong ? Number((t.agree / (t.agree + t.wrong)).toFixed(4)) : null,
    baselineTokenCoverage: Number((t.agree + t.wrong + t.lost) / t.tokens),
  };
}

const after = new Map();
for (const f of GUARDED) if (fs.existsSync(f)) after.set(f, sha256(f));
const changed = [...before.keys()].filter((f) => before.get(f) !== after.get(f));
report.summary.frozenInputs = {
  checked: before.size,
  changed,
  ok: changed.length === 0,
};

fs.writeFileSync(RESULT, JSON.stringify(report, null, 2) + '\n', 'utf8');

for (const lang of LANGS) {
  const s = report.summary[lang];
  console.log(
    lang +
      ': tokens=' + s.tokens +
      ' agree=' + s.agree +
      ' new=' + s.new +
      ' wrong=' + s.wrong +
      ' lost=' + s.lost +
      ' miss=' + s.bothMiss,
  );
}
console.log('frozen inputs ok=' + report.summary.frozenInputs.ok);
console.log('result: ' + path.relative(ROOT, RESULT));
