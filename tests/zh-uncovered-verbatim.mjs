import assert from 'node:assert/strict';
import { mapText, matchSpans, matchRoots } from '../src/mapping/index.js';

// 决策⑬ uncovered/verbatim 契约（主人2026-01-17指令）：
// 迪文无对应概念的自然语（如无法量化的模糊内容）如实指向原文，不得强行映射。
// 契约三条：① surface 原文切片；② 与 spans 不重叠；③ 内容字符恰好被 spans∪uncovered 分割覆盖。
let passed = 0;

const root = (lemma_zh, id) => ({ lemma_zh, s3a: 0, s3b: id });
const lex = { roots: [root('甲甲', 1)] };

// 1) 合成夹具：确定性断言
{
  const r = mapText('甲甲乙丙', lex, { lang: 'zh', segmentZh: false });
  assert.deepEqual(
    r.uncovered.map((u) => [u.start, u.end, u.surface, u.reason]),
    [[2, 4, '乙丙', 'no-concept']],
  );
  passed++;
  assert.deepEqual(r.spans.map((s) => [s.start, s.end]), [[0, 2]]);
  passed++;
}

// 2) 全无命中：整句内容全部 uncovered（不强选迪文）
{
  const r = mapText('乙丙丁戊', lex, { lang: 'zh', segmentZh: false });
  assert.equal(r.spans.length, 0);
  assert.deepEqual(r.uncovered.map((u) => u.surface), ['乙丙丁戊']);
  passed++;
}

// 3) 全命中：uncovered 为空
{
  const r = mapText('甲甲', lex, { lang: 'zh', segmentZh: false });
  assert.equal(r.uncovered.length, 0);
  passed++;
}

// 4) 不变式（真实词表、生产态）：不重叠 + 分割覆盖 + surface 原文切片
const real = [
  '买了很多东西',
  '这个方案大概差不多了',
  '他微微一笑',
  '人口为323人',
  '水 water 都可以',
];
for (const text of real) {
  const r = mapText(text);
  const content = (ch) => /\p{L}/u.test(ch); // 决策3：内容口径扩到 Unicode 字母（与实现同口径）
  const seen = new Set();
  for (const s of r.spans) for (let i = s.start; i < s.end; i += 1) seen.add(i);
  for (const u of r.uncovered) {
    assert.equal(u.surface, text.slice(u.start, u.end), `surface 必须是原文切片: ${u.surface}`);
    for (let i = u.start; i < u.end; i += 1) {
      assert.ok(content(text[i]), `uncovered 只含内容字符: ${text[i]}`);
      assert.ok(!seen.has(i), `spans 与 uncovered 不得重叠 @${i}`);
      seen.add(i);
    }
  }
  for (let i = 0; i < text.length; i += 1) {
    if (content(text[i])) assert.ok(seen.has(i), `内容字符必须被 spans∪uncovered 覆盖 @${i}`);
  }
  passed++;
}

// 5) verbatim 语义：模糊内容不强选迪文（'很多'/'大概' 不得产生伪概念命中）
{
  const r = mapText('大概差不多也许', undefined, { lang: 'zh' });
  const fake = r.spans.filter((s) => ['大', '多', '差'].includes(s.lemma));
  assert.equal(fake.length, 0, `模糊内容不得被强映射为单字伪概念: ${JSON.stringify(fake)}`);
  assert.ok(r.uncovered.length > 0, '模糊内容应进入 uncovered 如实指向原文（也许 为功能词公理④恒 verbatim）');
  passed++;
}

// 6) 决策3（第113轮）：非 ASCII 拉丁字母保真——é 进 uncovered 与覆盖率分母，不再静默丢失
{
  assert.equal(matchRoots('café').contentChars, 4, 'café 内容字符须为4（含é），旧ASCII口径会误算3');
  const r = mapText('中文café');
  assert.ok(r.uncovered.some((u) => u.surface.includes('é')), 'é 须如实保留在 uncovered: ' + JSON.stringify(r.uncovered));
  assert.ok(r.uncovered.some((u) => u.surface.includes('café')), 'café 整体 uncovered');
  passed++;
}

// 7) 决策2（第113轮）：uncovered 双因诊断附加字段（reason 冻结契约不变）
{
  const r = mapText('甲甲乙丙', lex, { lang: 'zh', segmentZh: false });
  assert.equal(r.uncovered[0].reason, 'no-concept', 'reason 冻结契约不得变');
  assert.equal(r.uncovered[0].detail, 'no-lexicon-entry', '乙丙 字形不在词表→可补词');
  const real2 = mapText('大概差不多', undefined, { lang: 'zh' });
  for (const u of real2.uncovered) {
    assert.equal(u.reason, 'no-concept');
    assert.ok(['no-lexicon-entry', 'no-concept-gap'].includes(u.detail), 'detail 须为双因之一: ' + u.detail);
  }
  passed++;
}

// 8) 决策5（第113轮）：显式 segmentZh:false（有意降级）不触发 console.warn
{
  const origWarn = console.warn;
  let warned = 0;
  console.warn = () => { warned += 1; };
  try {
    const r = mapText('他打开了门', undefined, { lang: 'zh', segmentZh: false });
    assert.equal(r.degraded, true);
    assert.equal(warned, 0, '有意降级不得 warn（避免测试输出污染）');
  } finally {
    console.warn = origWarn;
  }
  passed++;
}

console.log(JSON.stringify({ passed, total: passed, role: 'uncovered/verbatim contract (决策⑬) + 决策2/3/5（第113轮）' }));
