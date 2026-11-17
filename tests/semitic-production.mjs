import assert from 'node:assert/strict';
import { listLanguages, loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';
import { buildSemiticIndex, resolveSemitic } from '../src/lexicon/semitic.js';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`✓ ${name}`); };

const LANGS = listLanguages();

test('Semitic layer is explicit opt-in and does not change other scripts', () => {
  // Every non-arabic language must behave identically with semitic on or off.
  for (const lang of LANGS) {
    const pack = loadSurfacePack(lang);
    if (pack.script === 'arabic') continue;
    const text = 'I drink water and the child is cold';
    const a = matchSurfaces(text, lang, { pack, semitic: true });
    const b = matchSurfaces(text, lang, { pack, semitic: false });
    assert.equal(a.ids.join(','), b.ids.join(','), lang);
  }
});

test('Semitic layer only affects ar and fa', () => {
  for (const lang of ['ar', 'fa']) {
    const pack = loadSurfacePack(lang);
    assert.equal(pack.script, 'arabic', lang);
  }
});

test('Arabic short content words stay resolvable', () => {
  const pack = loadSurfacePack('ar');
  const index = buildSemiticIndex(pack.concepts, 'ar');
  for (const word of ['من', 'ما']) {
    if (!Object.hasOwn(pack.concepts, word)) continue;
    assert.notEqual(resolveSemitic(word, 'ar', index), null, word);
  }
});

test('Known false friends still do not resolve in production path', () => {
  const ar = matchSurfaces('حفلة', 'ar');
  const hit = ar.spans.find((s) => s.surface === 'حفلة');
  if (hit) assert.notEqual(hit.id, 1637, 'must not map to party');
});

test('Experimental Semitic matches carry an explicit provenance field', () => {
  const pack = loadSurfacePack('ar');
  const res = matchSurfaces('مديرنا هنا', 'ar', { pack, semitic: true });
  for (const span of res.spans) {
    assert.ok(!span.viaSemitic || typeof span.viaSemitic === 'string');
  }
});

test('Production path never builds the rough prefix index for arabic', () => {
  const pack = loadSurfacePack('ar');
  const res = matchSurfaces('يتعلمون في المدرسة', 'ar', { pack });
  for (const span of res.spans) {
    assert.notEqual(span.viaPrefix, true, `prefix guess leaked: ${span.surface}`);
  }
});

test('Semitic fallback preserves the existing short clitic base', () => {
  // The normalized unique lookup declines this witnessed token. Preserve the
  // previous exact clitic fallback instead of silently losing its concept.
  const text = 'تحتاج النبتة إلى ماء وضوء كافيين.';
  const off = matchSurfaces(text, 'ar', { semitic: false });
  const on = matchSurfaces(text, 'ar', { semitic: true });
  const previous = off.spans.find((s) => s.surface === 'وضوء');
  assert.ok(previous, 'control must contain the witnessed old clitic hit');
  const current = on.spans.find((s) => s.start === previous.start && s.end === previous.end);
  assert.ok(current, 'new layer swallowed old clitic fallback');
  assert.equal(current.id, previous.id);
  assert.equal(current.viaPrefix, undefined);
  assert.equal(off.contentChars, on.contentChars);
});

console.log(`Semitic production tests: ${passed} passed`);
