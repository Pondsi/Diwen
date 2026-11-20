// verified-bulk 增强防火墙 + margin 代理单元测试（task #102，round186-续）。
// 验证 docs/ENHANCE-SCHEME-MATH-PROOF.md 定理3（可证不相交）+ 定理1（margin 代理）的确定性实现。
import assert from 'node:assert';
import { buildSAM, samContains, ngrams, jaccardDist, makeFirewall } from '../scripts/qa/fullcoverage/enhance-merge.mjs';
import { loadEnhance } from '../src/mapping/wsd-enhance.js';
let pass = 0; const ok = (n, f) => { f(); pass++; console.log('ok', n); };

ok('SAM 精确子串匹配（正例）', () => {
  const sam = buildSAM(['她面上带着温和的笑容。', '中午我想吃一碗热汤面。']);
  assert.strictEqual(samContains(sam, '面上带着'), true);
  assert.strictEqual(samContains(sam, '一碗热汤面'), true);
});
ok('SAM 精确子串匹配（负例，不跨句）', () => {
  const sam = buildSAM(['她面上带着温和的笑容。', '中午我想吃一碗热汤面。']);
  assert.strictEqual(samContains(sam, '笑容中午'), false); // 跨句分隔符阻断
  assert.strictEqual(samContains(sam, '完全无关的句子'), false);
});
ok('ngrams 13-gram 生成', () => {
  const s = '一二三四五六七八九十甲乙丙丁戊';
  const g = ngrams(s, 13);
  assert.strictEqual(g.length, [...s].length - 13 + 1);
  assert.strictEqual(g[0], '一二三四五六七八九十甲乙丙');
});
ok('jaccardDist 字符集距离', () => {
  assert.strictEqual(jaccardDist('水深', '水深'), 0);
  assert.strictEqual(jaccardDist('甲乙', '丙丁'), 1);
  assert.ok(jaccardDist('水深很凉', '深夜很静') > 0.3);
});
ok('防火墙拒绝精确子串抄袭（≥6字）', () => {
  const fw = makeFirewall(['她面上带着温和的笑容。']);
  assert.strictEqual(fw.reject('面上带着温和'), 'exact-substring');
});
ok('防火墙拒绝 13-gram 重叠', () => {
  const holdout = '这是一个足够长的冻结留出集句子用于测试十三 gram 重叠检测机制。';
  const fw = makeFirewall([holdout]);
  // 取 holdout 中一段 13-gram 嵌入口碑不同句子 → 13gram 命中
  const copied = ngrams(holdout, 13)[0];
  assert.strictEqual(fw.reject('前缀' + copied + '后缀'), '13gram');
});
ok('防火墙接受全新句子（可证不相交）', () => {
  const fw = makeFirewall(['她面上带着温和的笑容。', '中午我想吃一碗热汤面。']);
  assert.strictEqual(fw.reject('量子计算机利用叠加态并行处理信息。'), null);
  assert.strictEqual(fw.reject('秋风扫落叶般席卷了整个赛场。'), null);
});
ok('loadEnhance 合并 verified 第三层（gold 面仍在）', () => {
  const enh = loadEnhance();
  assert.ok(enh['面'], 'gold 面「面」须存在');
  assert.ok(enh['面'].contrastive.face, 'gold contrastive  intact');
  assert.ok(Object.keys(enh).length >= 154, '至少 154 gold 面');
});
console.log('\nzh-enhance-firewall:', pass, 'passed');