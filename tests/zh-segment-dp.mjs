import assert from 'node:assert/strict';
import {
  segmenterAvailable,
  segmentWithBounds,
  dpMaxCoverage,
  alignToTokens,
} from '../src/lexicon/segment-zh.mjs';

let passed = 0;

// 1) 分词器可用
assert.equal(segmenterAvailable(), true, 'jieba 应可用');
passed++;

// 2) 分词质量：关键区分
const cases = [
  ['他提出兴建人文大楼', ['人文', '大楼']],
  ['杜鹃花为温带植物，台北在亚热带', ['杜鹃花', '台北']],
  ['他去买书', ['他', '去', '买', '书']],
];
for (const [text, expects] of cases) {
  const bounds = segmentWithBounds(text);
  const words = bounds.map((b) => b.text);
  for (const e of expects) {
    assert.ok(words.includes(e), `${text} 应切出 ${e}，实际 ${words.join('/')}`);
    passed++;
  }
}

// 3) DP 最优性：构造反例，证明 DP 优于贪心
// 词表 {abc, ab, ca}，输入 abca：
//   贪心 → abc + (a未登录) = 覆盖 3
//   DP   → ab + ca = 覆盖 4
const matchers = [
  { surface: 'abc', id: 1 },
  { surface: 'ab', id: 2 },
  { surface: 'ca', id: 3 },
];
const dp = dpMaxCoverage('abca', matchers);
assert.equal(dp.coveredChars, 4, 'DP 应取得最大覆盖 4');
assert.equal(dp.spanCount, 2, 'DP 应选出 2 个 span');
passed += 2;

// 对照：贪心会得到 3
function greedy(text, ms) {
  const sorted = [...ms].sort((a, b) => b.surface.length - a.surface.length);
  let i = 0, covered = 0, count = 0;
  while (i < text.length) {
    let hit = null;
    for (const m of sorted) if (text.startsWith(m.surface, i)) { hit = m; break; }
    if (hit) { covered += hit.surface.length; count++; i += hit.surface.length; }
    else i++;
  }
  return { covered, count };
}
const g = greedy('abca', matchers);
assert.equal(g.covered, 3, '贪心在此例只覆盖 3');
assert.ok(dp.coveredChars > g.covered, 'DP 必须严格优于贪心');
passed++;

// 4) 边界对齐判定
const b = segmentWithBounds('他开始说话');
assert.equal(alignToTokens({ start: 0, end: 1 }, b), true, '单字若独立成词则对齐');
passed++;

// 5) 无分词器时不做过滤（向后兼容路径）
assert.equal(alignToTokens({ start: 0, end: 5 }, null), true, 'bounds 为 null 时不过滤');
passed++;

console.log(JSON.stringify({ passed, total: passed, role: 'DP optimality + segmentation alignment unit test' }, null, 2));
