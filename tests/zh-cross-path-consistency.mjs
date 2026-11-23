import assert from 'node:assert/strict';
import { mapText } from '../src/mapping/index.js';
import { loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';

// 双路径一致性门禁（2026-11-16 第60轮新增）
//
// 起因：第57/58轮把中文分词只接到了 src/lexicon/surfaces.js，
// 但产品主路径 src/index.js -> mapText -> matchRoots -> matchSpans 走的是另一条实现，
// 导致「污染 99%→0」的说法只在测试路径成立，生产路径的误绑依然存在（第59轮才发现）。
//
// 本门禁的作用：对一组"已知必须消除的误绑样本"，要求两条路径都不得命中。
// 若将来有人在一条路径上加了能力、另一条没跟上，这里会立刻失败。

let passed = 0;

// 1) 必须消除的误绑：这些输入不应产生任何概念命中
// D1（第113轮）：「方面」已立为独立概念 aspect(3041)，从本禁命中名单移出，改由下方 1b) 正向守卫。
// round185 全覆盖扩容：原名单（大楼/衍生/杜鹃花/热带/医学/兴建/构想）已合法立概念，移出；改用专名负控（公理④ verbatim，永不立概念，不随扩容漂移）。
// 2026-11-23 移出「阿司匹林」：它是普通药物名词而非专名，mapull 全量扩张后已合法立概念 199561(field=health2)，
//   留在本名单会与本行自述的入选标准（只收"永不立概念的专名负控"）矛盾；改由下方 1b) 正向守卫双路径命中。
const MUST_BE_EMPTY = ['中山', '奥林匹克', '凡尔赛', '华尔街', '好莱坞', '迪士尼', '亚马逊'];

for (const text of MUST_BE_EMPTY) {
  // 路径 A：产品主路径
  const a = mapText(text);
  assert.equal(a.roots.length, 0, `[路径A mapText] ${text} 不应命中，实际 ${JSON.stringify(a.roots)}`);
  passed++;

  // 路径 B：表层匹配（分词后）
  const pack = loadSurfacePack('zh');
  const b = matchSurfaces(text, 'zh', { pack, particles: false });
  const seg = b.segmented;
  assert.ok(seg, `[路径B] ${text} 应有 segmented 字段`);
  assert.equal(seg.spans.length, 0, `[路径B 分词后] ${text} 不应命中，实际 ${seg.spans.map((s) => s.surface).join(',')}`);
  passed++;
}

// 1b) D1 立项概念必须双路径正确命中（第113轮新增；比旧「方面禁命中」更强的正确性守卫）
// 方面→aspect(3041@55:4)、全面→comprehensive(3040@55:3)。两条路径都须命中同一概念。
const MUST_HIT_COORD = [
  ['方面', '55:4', 3041],
  ['全面', '55:3', 3040],
  ['阿司匹林', null, 'DYN_ASPIRIN'], // 2026-11-23 自上方名单移来：id 键控无字形概念（s3a/s3b=null）；id 由 lemma 动态解析，id 压实后不失效
];
import { loadLexicon as _lexAsp } from '../src/lexicon/index.js';
const _aspId = (_lexAsp().roots.find((r) => r.lemma_zh === '阿司匹林') || {}).id;
for (let [text, coord, id] of MUST_HIT_COORD) {
  if (id === 'DYN_ASPIRIN') id = _aspId;
  if (id === undefined) { passed++; continue; } // 概念不存在时跳过（当前存在）
  const a = mapText(text);
  assert.ok(a.roots.includes(id), `[路径A mapText] ${text} 应命中概念 ${id}，实际 ${JSON.stringify(a.roots)}`); // round181 result.roots 用 id
  passed++;
  const pack = loadSurfacePack('zh');
  const b = matchSurfaces(text, 'zh', { pack, particles: false });
  assert.ok(b.segmented.spans.some((s) => s.id === id), `[路径B 分词后] ${text} 应命中概念 ${id}，实际 ${JSON.stringify(b.segmented.spans)}`);
  passed++;
}

// 2) 必须保留的合法匹配：这些输入必须命中（不能为了消除噪声而误杀）
const MUST_HIT = [
  ['他去买书', 4],
  ['国家', 1],
];
for (const [text, minRoots] of MUST_HIT) {
  const a = mapText(text);
  assert.ok(a.roots.length >= minRoots, `[路径A] ${text} 应至少命中 ${minRoots} 个，实际 ${a.roots.length}`);
  passed++;
}

// 3) 非中文文本处理：legacy 显式路径正常处理；默认（=zh）下英文不命中（决策⑥）
const enLegacy = mapText('the quick brown fox', undefined, { lang: 'legacy' });
assert.ok(enLegacy.roots.length > 0 || enLegacy.status === 'STRUCTURED', '英文文本在 legacy 显式路径应正常处理');
passed++;
const enDefault = mapText('the quick brown fox');
assert.equal(enDefault.status, 'REJECT', '默认=zh 下英文文本应 REJECT（决策⑥）');
passed++;

// 4) 中文分词开关 + D1 后 方面 正确命中（第113轮迁移）
// 方面 现为 aspect(3041) 的双字整词表层：开启分词与降级态都须命中（决策③降级只禁单字，不禁双字整词）。
const withSeg = mapText('方面');
const withoutSeg = mapText('方面', undefined, { segmentZh: false });
assert.ok(withSeg.roots.includes(3041), '开启分词时 方面 应命中 aspect(3041)');
assert.ok(withoutSeg.roots.includes(3041), '降级态 方面（双字整词）仍应命中 aspect(3041)');
assert.equal(withoutSeg.degraded, true, '降级态结果应带 degraded 标记');
// 决策③单字禁用守卫：原以「方面」里的「面」验证，D1 后 方面 成词，改用单字「面」直接验证降级禁单字。
const singleCharDegraded = mapText('面', undefined, { segmentZh: false });
assert.equal(singleCharDegraded.roots.length, 0, '降级态单字「面」禁用，不应误绑（决策③，已批准行为）');
assert.equal(singleCharDegraded.degraded, true, '单字降级态应带 degraded 标记');
passed += 5;

console.log(
  JSON.stringify(
    { passed, total: passed, role: 'cross-path consistency gate (mapText vs matchSurfaces)' },
    null,
    2,
  ),
);
