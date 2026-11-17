import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSemiticIndex, resolveSemitic } from '../src/lexicon/semitic.js';
import { listLanguages, loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`通过：${name}`); }

test('原样精确词形优先于规范化同形冲突', () => {
  const hit = resolveSemitic('آباد', 'fa', { آباد: 1, اباد: 2, باد: 3 });
  assert.equal(hit?.id, 1);
  assert.equal(hit?.strip, 'exact');
});
test('整词规范化歧义不得继续剥后缀改指', () => {
  const index = buildSemiticIndex({ آبادم: 1, ابادم: 2, آباد: 3 }, 'fa');
  assert.equal(resolveSemitic('ا\u200cبادم', 'fa', index), null);
});
test('不同剥离候选若属于多个概念则拒绝猜测', () => {
  assert.equal(resolveSemitic('مادرمان', 'fa', { مادر: 1, مادرم: 2 }), null);
});
test('显式morph=true不能为阿语开启粗糙前缀猜测', () => {
  const pack = { format: 'diwen-surface/1', lang: 'ar', script: 'arabic', concepts: { الأحفوري: 1 } };
  for (const semitic of [false, true]) {
    const result = matchSurfaces('الأحد', 'ar', { pack, particles: false, morph: true, semitic });
    assert.deepEqual(result.spans, []);
  }
});
test('非目标语言不能用显式开关启用Semitic词缀层', () => {
  const pack = { format: 'diwen-surface/1', lang: 'xx', script: 'arabic', concepts: { مادر: 1 } };
  assert.deepEqual(matchSurfaces('مادرمان', 'xx', { pack, particles: false, morph: false, semitic: true }).spans, []);
});
test('默认关闭实验层以阻止已知新增语义错配', () => {
  const cases = [
    ['ar', 'تكتب زوجتي قائمة المشتريات كل أسبوع.', 'زوجتي', 1112],
    ['fa', 'دنبال یک پیراهن نخی با اندازه متوسط می‌گردم.', 'گردم', 1249],
    ['fa', 'مغازه را هنگام غروب آفتاب می‌بندیم.', 'بندیم', 1702],
    ['fa', 'دخترک وقتی گربه را می‌بیند می‌خندد.', 'بیند', 2352],
  ];
  for (const [lang, text, surface, wrongId] of cases) {
    const normal = matchSurfaces(text, lang);
    assert.deepEqual(normal, matchSurfaces(text, lang, { semitic: false }));
    assert.equal(normal.spans.some((s) => s.surface === surface && s.id === wrongId), false, surface);
    const experimental = matchSurfaces(text, lang, { semitic: true });
    assert.equal(experimental.spans.some((s) => s.surface === surface && s.id === wrongId), true,
      'witness must still reproduce in explicit experiment: ' + surface);
  }
});

test('所有25个非目标语种在各自自然句上结果逐字段一致', () => {
  let checked = 0;
  for (const lang of listLanguages()) {
    if (['ar', 'fa'].includes(lang)) continue;
    const file = path.join(ROOT, 'tmp/m8-samples', `${lang}.json`);
    assert.ok(fs.existsSync(file), `missing native samples: ${lang}`);
    const samples = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(samples.length >= 3);
    const pack = loadSurfacePack(lang);
    for (const text of samples.slice(0, 3)) {
      assert.deepEqual(matchSurfaces(text, lang, { pack, semitic: true }), matchSurfaces(text, lang, { pack, semitic: false }), lang);
    }
    checked += 1;
  }
  assert.equal(checked, 25);
});
console.log(`Semitic安全测试：${passed}项通过`);
