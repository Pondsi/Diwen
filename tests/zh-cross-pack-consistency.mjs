import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadSurfacePack} from '../src/lexicon/surfaces.js';

// 简繁一致性门禁（2026-11-16 第48轮新增）
// 起因：第43轮为了让概念"可达"，把繁体词形随意指向相邻概念，制造了两组错位：
//   貧困→poor（应 poverty）、貧窮→poverty（应 poor）；伸展→stretch_b（应 stretch）、拉伸→stretch（应 stretch_b）。
// 当时只验证了"可达"，没验证"与简体语义一致"。门禁目的：任何繁简词形改动后，
// 同一词形在两个包中必须指向同一概念 id。
const zh = loadSurfacePack('zh').concepts;
const tw = loadSurfacePack('zh-TW').concepts;

let passed = 0;

// 1) 同形必须同归属
const cross = [];
for (const [word, twId] of Object.entries(tw)) {
  if (!Object.hasOwn(zh, word)) continue;
  if (zh[word] !== twId) cross.push({ word, zhId: zh[word], twId });
}
assert.equal(
  cross.length,
  0,
  '简繁同形不同归属: ' + JSON.stringify(cross),
);
passed++;

// 2) 显式锁定本轮修正的两组近义对（防止回退）
const locked = [
  ['贫困', 'zh', 2927],
  ['贫穷', 'zh', 1080],
  ['貧困', 'zh-TW', 2927],
  ['貧窮', 'zh-TW', 1080],
  ['伸展', 'zh', 2195],
  ['拉伸', 'zh', 3001],
  ['伸展', 'zh-TW', 2195],
  ['拉伸', 'zh-TW', 3001],
];
for (const [word, lang, id] of locked) {
  const pack = lang === 'zh' ? zh : tw;
  assert.equal(pack[word], id, `${lang} ${word} 应为 ${id}`);
  passed++;
}

// 3) 两个包都必须覆盖全部概念
// round264 注：概念合并采用「词形不动、桩经 mergedInto 解引用」口径（防缺陷 #111 词形改指），
// 因此原始覆盖不变式原样成立，不需要存活集改写。
const roots = JSON.parse(fs.readFileSync(new URL('../data/roots.json', import.meta.url), 'utf8'));
const allIds = new Set(roots.map((r) => r.id));
assert.equal(new Set(Object.values(zh)).size, allIds.size, 'zh 覆盖不全');
assert.equal(new Set(Object.values(tw)).size, allIds.size, 'zh-TW 覆盖不全');
passed += 2;

console.log(
  JSON.stringify(
    { passed, total: passed, role: 'cross-pack consistency gate, not semantic gold' },
    null,
    2,
  ),
);
