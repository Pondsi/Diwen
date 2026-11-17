import assert from 'node:assert/strict';
import {
  buildSemiticIndex,
  normalizeArabic,
  normalizePersian,
  resolveSemitic,
  semiticCandidates,
} from '../src/lexicon/semitic.js';

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
};

test('Arabic normalization is idempotent', () => {
  const value = 'وَقْتًا';
  assert.equal(normalizeArabic(normalizeArabic(value)), normalizeArabic(value));
});

test('Persian normalization is idempotent and removes ZWNJ', () => {
  const value = 'می\u200cکند';
  assert.equal(normalizePersian(normalizePersian(value)), normalizePersian(value));
  assert.equal(normalizePersian(value), 'میکند');
});

test('Arabic closed suffixes recover exact stems', () => {
  const concepts = { رمادي: 1, مبلل: 2, ليل: 3, مدير: 4, صديق: 5, يتعلم: 6, وقت: 7, طويل: 8 };
  const cases = new Map([
    ['رمادية', 1], ['مبللة', 2], ['ليلة', 3], ['مديرنا', 4],
    ['صديقتي', 5], ['يتعلمون', 6], ['وقتًا', 7], ['طويلًا', 8],
  ]);
  const index = buildSemiticIndex(concepts, 'ar');
  for (const [word, id] of cases) assert.equal(resolveSemitic(word, 'ar', index)?.id, id, word);
});

test('Persian long suffixes and ZWNJ prefixes recover exact stems', () => {
  const concepts = { مادر: 1, دوست: 2, برادر: 3, کرد: 4, دید: 5, کمر: 6, کند: 7 };
  const cases = new Map([
    ['مادرمان', 1], ['دوستم', 2], ['برادرم', 3], ['کردیم', 4],
    ['دیدیم', 5], ['کمرم', 6], ['می\u200cکند', 7],
  ]);
  const index = buildSemiticIndex(concepts, 'fa');
  for (const [word, id] of cases) assert.equal(resolveSemitic(word, 'fa', index)?.id, id, word);
});

test('False friends and unrelated prefixes do not resolve', () => {
  const ar = buildSemiticIndex({ الأحفوري: 1, 'حفلة موسيقية': 2, العطاء: 3, البحرية: 4, الحالة: 5 }, 'ar');
  for (const word of ['الأحد', 'حفلة', 'العطلة', 'البحر', 'الحافلة']) {
    assert.equal(resolveSemitic(word, 'ar', ar), null, word);
  }
  const fa = buildSemiticIndex({ 'سلام کردن': 11, گیرنده: 12, 'حرکت کنید': 13, کار: 14, بار: 15 }, 'fa');
  for (const word of ['سلامتی', 'گیرند', 'حرکت', 'کارت', 'بارید']) {
    assert.equal(resolveSemitic(word, 'fa', fa), null, word);
  }
});

test('Ambiguous normalized owners are rejected', () => {
  const index = buildSemiticIndex({ قوي: 1, 'قَوِي': 2 }, 'ar');
  assert.equal(index.has('قوي'), false);
  assert.equal(resolveSemitic('قوية', 'ar', index), null);
});

test('Candidates never contain ASCII morphology tails', () => {
  for (const lang of ['ar', 'fa']) {
    for (const candidate of semiticCandidates(lang === 'ar' ? 'مديرنا' : 'مادرمان', lang)) {
      assert.equal(/[A-Za-z]/u.test(candidate.form), false, `${lang}:${candidate.form}`);
    }
  }
});

console.log(`Semitic prototype tests: ${passed} passed`);
