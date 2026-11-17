import fs from 'node:fs';
import assert from 'node:assert/strict';

// 锁死已核实的角色错标，防止再次被机翻污染。
// 设计要点（采纳第38轮 assertion-design.md）：
// - 用 Object.hasOwn 精确判存在，不用 in（会命中原型链）
// - 键名大小写敏感，不归一化（de.json 存在 Arm/arm、Es/es、Sein/sein 等合法成对变体）
// - 禁用正则或子串匹配（/es/ 几乎命中全表）
// - 只约束这些特定键，不对其他条目设限，避免误伤合法修正
const url = new URL('../data/particles/de.json', import.meta.url);
const pack = JSON.parse(fs.readFileSync(url, 'utf8'));
const p = pack.particles;

// [key, mode, forbiddenRole, why]
const blacklist = [
  ['ist', 'not-role', 'PRON', 'ist 是 sein 的第三人称单数，非代词'],
  ['sei', 'not-role', 'SUB', 'sei 是 Konjunktiv I 形式，非从属连词'],
  ['vor', 'not-role', 'SUB', 'vor 是介词（Wechselpräposition），非从属连词'],
  ['Mai', 'absent', null, 'Mai 是名词「五月」，机翻自英语 may'],
  ['besitzen', 'absent', null, 'besitzen 是实义动词「拥有」，非程度词'],
  ['sein', 'not-role', 'PRON', 'sein 是系词/助动词，非代词'],
  ['es', 'not-role', 'SUB', 'es 是人称代词，非从属连词'],
  ['noch', 'not-role', 'CONJ', 'noch 是焦点/时间小品词，不连接从句'],
];

let passed = 0;
for (const [key, mode, forbidden, why] of blacklist) {
  if (mode === 'absent') {
    assert.equal(Object.hasOwn(p, key), false, `${key} 不应存在于语法词包（${why}）`);
  } else {
    assert(!(Object.hasOwn(p, key) && p[key] === forbidden), `${key} 不得回退为 ${forbidden}（${why}）`);
  }
  passed++;
}

// 结构不变量：size 必须与条目数一致（永不过期）
assert.equal(pack.size, Object.keys(p).length, 'size 与条目数不一致');
passed++;

// 所有角色值必须存在于 roles 词表
const roleSet = new Set(Object.keys(pack.roles));
for (const [w, r] of Object.entries(p)) {
  assert(roleSet.has(r), `未知角色 ${r} 用于 ${w}`);
}
passed++;

// 条目数下限（只防意外大删，不做精确锁定）
// 2026-11-16 第41轮：删除死配置 Uhr 粒子条目后由 158 降为 157，同步下调。
assert(Object.keys(p).length >= 157, '条目数低于下限 157');
passed++;

console.log(JSON.stringify({ passed, total: 11, scope: 'de-particles-role-blacklist', semanticGold: false }));
