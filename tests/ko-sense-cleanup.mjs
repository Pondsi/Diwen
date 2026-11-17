import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';
const ko = loadSurfacePack('ko');
const suffixes = ['를', '는', '가', '에', '에서', '에게', '의', '와', '로'];
const removed = ['축하', '축하하다', '축하합니다', '새해',
  ...suffixes.map((suffix) => '축하합니다' + suffix),
  ...suffixes.map((suffix) => '새해' + suffix)];
assert.equal(removed.length, 22);
for (const word of removed) assert.equal(Object.hasOwn(ko.concepts, word), false, word);
assert.equal(ko.concepts['공휴일'], 1579);
assert.equal(ko.concepts['축제'], 1632);
assert.equal(ko.concepts['정당'], 1637);
assert.equal(ko.concepts['축복'], 1967);
assert.equal(new Set(Object.values(ko.concepts)).size, 3039);
assert.equal(ko.size, Object.keys(ko.concepts).length);
const holiday = matchSurfaces('공휴일', 'ko');
const festival = matchSurfaces('축제', 'ko');
assert.ok(holiday.ids.includes(1579));
assert.ok(festival.ids.includes(1632));
for (const word of ['새해', '축하합니다']) {
  const result = matchSurfaces(word, 'ko');
  assert.equal(result.ids.includes(1579) || result.ids.includes(1632), false, 'wrong semantic fallback: ' + word);
}
const counts = JSON.parse(fs.readFileSync(new URL('../data/surface-counts.json', import.meta.url), 'utf8'));
assert.equal(counts.find((r) => r.lang === 'ko').count, ko.size);
console.log('韩语清理门禁通过：22旧键移除、4正确义项保留、3039概念覆盖、计数同步与错误回退拦截。');
