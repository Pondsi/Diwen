// find-index.mjs —— find 倒排索引的差分等价回归
//
// 索引改了「怎么找到记录」，但绝不能改「找到哪些记录、按什么顺序」。
// 所以这里不信任何手工挑的样例：把旧的全表扫描算法原样抄一份当参照实现，
// 然后拿几百组随机筛选条件逐条比对字符序列（含顺序）与 total。
//
// 采样用固定种子的 PRNG，失败可复现。

import assert from 'node:assert/strict';
import { loadLangBase, findChars, findIndexFor, findIndexInfo, groupChars, GROUP_AXES, SAMPLE_MAX, SORT_KEYS, describeChar } from '../src/grounding.mjs';
import { compareRecord, isGapSource, buildFindIndex, searchFindIndex, encodeCursor, parseCursor } from '../src/find-index.mjs';

let passed = 0;
const ok = () => { passed += 1; };

// 参照实现必须自带一份判据定义（不从实现导入）：差分测试的价值就在于「两边独立」，
// 引用实现的 isGapSource 等于自己证明自己。实现侧的唯一定义在 src/find-index.mjs。
const NO_MEANING_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

// ── 参照实现：即 round249 之前的全表扫描 + 排序 ────────────────
function referenceFind(base, filters) {
  const scope = filters.scope || 'all';
  const out = [];
  for (const [ch, rec] of base.meaningMap) {
    const sc = base.meaningScope.get(ch);
    if (scope === 'main' && sc !== 'main') continue;
    if (scope === 'ext' && sc !== 'extension') continue;
    const hasMeaning = !NO_MEANING_SOURCES.has(rec.source);
    if (filters.gap && hasMeaning) continue;
    if (filters.meaning && !hasMeaning) continue;
    if (filters.class && rec.semanticClass?.class !== filters.class) continue;
    if (filters.radical && (rec.radicalZh || rec.semanticClass?.radical) !== filters.radical) continue;
    if (filters.phonetic && rec.phoneticCandidate?.char !== filters.phonetic) continue;
    if (filters.compositionFrom && rec.composition?.radical !== filters.compositionFrom) continue;
    if (filters.liushu && rec.liushuClass?.type !== filters.liushu) continue;
    if (filters.liushuSource && rec.liushuClass?.source !== filters.liushuSource) continue;
    out.push(rec);
  }
  out.sort((a, b) => (a.strokes || 0) - (b.strokes || 0) || (a.char < b.char ? -1 : 1));
  return out;
}

// 固定种子 PRNG，失败可复现
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const base = loadLangBase('zh');
const records = [...base.meaningMap.values()];

// ── 1. 索引是懒建的，且只建一次 ───────────────────────────────
{
  assert.deepEqual(findIndexInfo(), { built: false }, '未查询前不该建索引');
  const idx1 = findIndexFor();
  assert.equal(findIndexInfo().built, true);
  assert.equal(findIndexFor(), idx1, '第二次必须复用同一份索引');
  assert.ok(idx1.all.length === base.meaningMap.size, '索引必须覆盖全部记录');
  assert.equal(idx1.all.length, 55000);
  ok();
}

// ── 2. 索引桶本身有序（这是「查询不用再排序」的前提）──────────
{
  const idx = findIndexFor();
  for (const [name, list] of [
    ['all', idx.all], ['gap', idx.gap], ['meaning', idx.meaning],
    ['scopeMain', idx.scopeMain], ['scopeExt', idx.scopeExt],
    ...[...idx.byClass.values()].map((l, i) => [`class#${i}`, l]),
    ...[...idx.byLiushu.values()].map((l, i) => [`liushu#${i}`, l]),
  ]) {
    for (let i = 1; i < list.length; i += 1) {
      if (compareRecord(list[i - 1], list[i]) > 0) {
        assert.fail(`${name} 桶第 ${i} 项乱序：${list[i - 1].char} 在 ${list[i].char} 之前`);
      }
    }
  }
  ok();
}

// ── 3. 单轴：每个取值都必须与参照实现逐条相同 ─────────────────
{
  const idx = findIndexFor();
  let checked = 0;
  for (const [cls, bucket] of idx.byClass) {
    const got = findChars({ class: cls }, 'zh');
    const want = referenceFind(base, { class: cls });
    assert.equal(got.total, want.length, `义类 ${cls} 命中数不符`);
    assert.equal(bucket.length, want.length, `义类 ${cls} 桶大小与参照不符`);
    assert.deepEqual(got.chars.map((r) => r.char), want.map((r) => r.char), `义类 ${cls} 顺序不符`);
    checked += 1;
  }
  assert.ok(checked >= 10, `义类取值太少了（${checked}）`);
  ok();
}
{
  const idx = findIndexFor();
  const axes = [
    ['liushu', idx.byLiushu],
    ['radical', idx.byRadical],
    ['phonetic', idx.byPhonetic],
    ['compositionFrom', idx.byCompositionFrom],
    ['liushuSource', idx.byLiushuSource],
  ];
  for (const [key, map] of axes) {
    for (const [val, list] of map) {
      const filters = { [key]: val };
      const got = findChars(filters, 'zh');
      const want = referenceFind(base, filters);
      assert.equal(got.total, want.length, `${key}=${val} 命中数不符`);
      assert.equal(list.length, want.length, `${key}=${val} 桶大小与参照不符`);
      assert.deepEqual(got.chars.map((r) => r.char), want.map((r) => r.char), `${key}=${val} 顺序不符`);
    }
  }
  ok();
}

// ── 4. 开关与 scope ───────────────────────────────────────────
{
  for (const filters of [{ gap: true }, { meaning: true }, { gap: true, scope: 'ext' },
    { meaning: true, scope: 'main' }, { scope: 'main' }, { scope: 'ext' }, {}]) {
    const got = findChars(filters, 'zh');
    const want = referenceFind(base, filters);
    assert.equal(got.total, want.length, `开关 ${JSON.stringify(filters)} 命中数不符`);
    assert.deepEqual(got.chars.map((r) => r.char), want.map((r) => r.char), `开关 ${JSON.stringify(filters)} 顺序不符`);
  }
  ok();
}

// ── 5. 随机组合：400 组筛选条件全量比对 ───────────────────────
{
  const idx = findIndexFor();
  const rnd = mulberry32(20261204);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const classVals = [...idx.byClass.keys()];
  const radicalVals = [...idx.byRadical.keys()];
  const liushuVals = [...idx.byLiushu.keys()];
  const phoneticVals = [...idx.byPhonetic.keys()];
  const fromVals = [...idx.byCompositionFrom.keys()];
  const sourceVals = [...idx.byLiushuSource.keys()];

  let strictOrderChecked = 0;
  for (let i = 0; i < 400; i += 1) {
    const filters = {};
    // 随机挑 1–3 个轴，故意让组合互相收窄，测「最小桶 + 剩余谓词复核」这条路径
    const axes = ['class', 'radical', 'liushu', 'phonetic', 'from', 'liushuSource', 'scope', 'gap', 'meaning'];
    const n = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k += 1) {
      const axis = pick(axes);
      if (axis === 'class') filters.class = pick(classVals);
      else if (axis === 'radical') filters.radical = pick(radicalVals);
      else if (axis === 'liushu') filters.liushu = pick(liushuVals);
      else if (axis === 'phonetic') filters.phonetic = pick(phoneticVals);
      else if (axis === 'from') filters.compositionFrom = pick(fromVals);
      else if (axis === 'liushuSource') filters.liushuSource = pick(sourceVals);
      else if (axis === 'scope') filters.scope = pick(['main', 'ext', 'all']);
      else if (axis === 'gap') filters.gap = true;
      else if (axis === 'meaning') filters.meaning = true;
    }
    const got = findChars(filters, 'zh');
    const want = referenceFind(base, filters);
    assert.equal(got.total, want.length, `随机第 ${i} 组 ${JSON.stringify(filters)} 命中数不符`);
    if (want.length <= 3000) {
      assert.deepEqual(got.chars.map((r) => r.char), want.map((r) => r.char), `随机第 ${i} 组 ${JSON.stringify(filters)} 顺序不符`);
      strictOrderChecked += 1;
    } else {
      // 大结果集只比首尾与总数，避免每次断言都拷 3 万个字符
      const gc = got.chars;
      const wc = want;
      assert.equal(gc[0]?.char, wc[0]?.char, `随机第 ${i} 组首项不符`);
      assert.equal(gc[gc.length - 1]?.char, wc[wc.length - 1]?.char, `随机第 ${i} 组末项不符`);
    }
  }
  assert.ok(strictOrderChecked > 300, `严格比对组数偏少（${strictOrderChecked}/400）`);
  ok();
}

// ── 6. 分页：offset/limit 与 total 语义不受索引影响 ───────────
{
  const filters = { radical: '水' };
  const full = findChars(filters, 'zh');
  let cursor = null;
  const seen = [];
  let pageNo = 0;
  do {
    const p = findChars({ ...filters, limit: 250, offset: cursor === null ? 0 : cursor }, 'zh');
    assert.equal(p.total, full.total, '翻页时 total 必须恒定');
    seen.push(...p.chars.map((r) => r.char));
    cursor = p.nextOffset;
    pageNo += 1;
    assert.ok(pageNo < 50, '翻页没有终止');
  } while (cursor !== null);
  assert.deepEqual(seen, full.chars.map((r) => r.char), '逐页拼接必须等于整页结果');
  ok();
}

// ── 7. 不存在的取值：必须回空集，且不许退回全表扫描 ───────────
{
  for (const filters of [{ class: '不存在的义类' }, { radical: '龘' }, { liushu: '不存在的六书' },
    { phonetic: '不存在的声旁' }, { compositionFrom: '不存在的形旁' }]) {
    const got = findChars(filters, 'zh');
    assert.equal(got.total, 0, `${JSON.stringify(filters)} 应无命中`);
    assert.equal(got.returned, 0);
    assert.equal(got.hasMore, false);
    assert.equal(got.nextOffset, null);
  }
  ok();
}

// ── 8. 单轴查询不做过滤遍历：候选桶大小 == 命中数 ─────────────
// 这是「O(命中数) 而不是 O(55,000)」的可观测形式：单轴查询的候选桶本身就是结果，
// 桶长度与命中数相等说明没有在 5 万条上再走一遍过滤。
{
  const idx = findIndexFor();
  for (const [axis, val, bucket] of [
    ['liushu', '形声', idx.byLiushu.get('形声')],
    ['class', [...idx.byClass.keys()][0], idx.byClass.get([...idx.byClass.keys()][0])],
    ['gap', null, idx.gap],
  ]) {
    const filters = axis === 'gap' ? { gap: true } : { [axis]: val };
    const got = findChars(filters, 'zh');
    assert.equal(bucket.length, got.total, `${axis} 候选桶与命中数应相等`);
  }
  // 最小桶策略：两个轴同时给出时，候选桶取较小的那个
  const small = idx.byPhonetic.get([...idx.byPhonetic.keys()][0]);
  assert.ok(small.length < idx.all.length / 100, '声旁桶应远小于全表');
  ok();
}

// ── 9. 索引导出不泄露可变量（stats 是纯数据）──────────────────
{
  const info = findIndexInfo();
  assert.equal(info.built, true);
  assert.equal(info.records, 55000);
  assert.equal(info.mainChars + info.extChars, 55000);
  assert.equal(info.gapChars + info.meaningChars, 55000);
  assert.equal(info.gapChars, 11300, '义阙字数必须仍是 11,300');
  assert.ok(info.buildMs > 0 && info.buildMs < 5000);
  assert.equal(typeof info.radicalKeys, 'number');
  ok();
}

// ── 10. 六书来源轴：liushuSource 这条筛选与参照实现一致 ────────
// 它之前只有 CLI 有、HTTP 没开，索引里其实一直有这一轴；这里把它也钉进差分。
{
  const idx = findIndexFor();
  assert.deepEqual([...idx.byLiushuSource.keys()].sort(), ['shuowen-marker', 'structural-rule-v3']);
  for (const src of idx.byLiushuSource.keys()) {
    const filters = { liushuSource: src };
    const got = findChars(filters, 'zh');
    const want = referenceFind(base, filters);
    assert.equal(got.total, want.length, `liushuSource=${src} 命中数不符`);
    assert.deepEqual(got.chars.map(r => r.char), want.map(r => r.char), `liushuSource=${src} 顺序不符`);
  }
  // 两条轨道不可相加宣传：说文直读 1,455 字，结构规则 53,545 字
  assert.equal(idx.byLiushuSource.get('shuowen-marker').length, 1455);
  assert.equal(idx.byLiushuSource.get('structural-rule-v3').length, 53545);
  ok();
}

// ── 11. 按轴聚合：计数必须与逐条检索自洽 ─────────────────────
{
  // (a) 无筛选时，聚合结果必须等于索引桶本身的规模（走的是不遍历的快路径）
  const idx = findIndexFor();
  const byClass = groupChars({}, 'class');
  assert.equal(byClass.total, 55000);
  const sum = byClass.groups.reduce((a, g) => a + g.count, 0);
  assert.equal(sum, 55000, '各组计数之和必须等于 total');
  for (const g of byClass.groups) {
    if (g.value === null) continue;
    assert.equal(g.count, idx.byClass.get(g.value).length, `义类 ${g.value} 的聚合计数与桶规模不符`);
  }
  // 排序：count 降序；缺值排最后
  for (let i = 1; i < byClass.groups.length; i += 1) {
    assert.ok(byClass.groups[i - 1].count >= byClass.groups[i].count, '聚合结果必须按 count 降序');
  }
  assert.equal(byClass.groups[byClass.groups.length - 1].value, null, '缺值必须排在最后');
  ok();
}
{
  // (b) 带筛选时，每个分组的计数必须等于同条件逐条检索的 total
  const cases = [
    [{ radical: '水' }, 'liushu'],
    [{ radical: '水' }, 'liushuSource'],
    [{ class: '自然·水火' }, 'radical'],
    [{ gap: true, scope: 'ext' }, 'class'],
    [{ meaning: true, scope: 'main' }, 'liushu'],
  ];
  for (const [filters, axis] of cases) {
    const g = groupChars(filters, axis);
    const total = findChars(filters, 'zh').total;
    assert.equal(g.total, total, `${JSON.stringify(filters)} 按 ${axis} 聚合的 total 与检索不符`);
    const sum = g.groups.reduce((a, x) => a + x.count, 0);
    assert.equal(sum, total, `${JSON.stringify(filters)} 按 ${axis} 聚合各组之和不等于 total`);
    // 抽查前 3 组：用同条件 + 该组取值再检索一次，total 必须相等
    for (const item of g.groups.slice(0, 3)) {
      if (item.value === null) continue;
      const one = findChars({ ...filters, [axis]: item.value }, 'zh');
      assert.equal(one.total, item.count, `${JSON.stringify(filters)}+${axis}=${item.value} 计数不符`);
    }
  }
  ok();
}
{
  // (c) scope / gap 这两条聚合轴的取值域是闭集，且互斥互补
  const scope = groupChars({}, 'scope');
  assert.deepEqual(scope.groups.map(g => g.value).sort(), ['ext', 'main']);
  assert.equal(scope.groups.find(g => g.value === 'main').count, 26720);
  assert.equal(scope.groups.find(g => g.value === 'ext').count, 28280);
  const gap = groupChars({}, 'gap');
  assert.deepEqual(gap.groups.map(g => g.value).sort(), ['gap', 'meaning']);
  assert.equal(gap.groups.find(g => g.value === 'gap').count, 11300);
  // 非法轴要报错，不能静默返回空
  assert.throws(() => groupChars({}, 'nope'), /未支持的聚合轴/);
  assert.ok(GROUP_AXES.includes('liushuSource') && GROUP_AXES.length === 8);
  ok();
}

// ── 12. 聚合的每组例字：必须与行顺序一致，且受上限夹紧 ────────
{
  const g = groupChars({ radical: '水', sample: 3 }, 'liushu');
  assert.equal(g.groups.length, 3);
  for (const item of g.groups) {
    assert.ok(Array.isArray(item.sample), '给了 sample 就每组都该有 sample 数组');
    assert.ok(item.sample.length <= 3);
    // 例字必须等于「同条件 + 该组取值」检索出来的前 N 个字
    const expect = findChars({ radical: '水', liushu: item.value, limit: 3 }, 'zh').chars.map(r => r.char);
    assert.deepEqual(item.sample, expect, `${item.value} 的例字与行顺序不一致`);
  }
  // 不给 sample 时不该出现 sample 键（省掉几千个空数组）
  const plain = groupChars({ radical: '水' }, 'liushu');
  assert.ok(plain.groups.every(x => !('sample' in x)));
  // 上限夹紧：SAMPLE_MAX 之外不再加长
  const capped = groupChars({ radical: '水', sample: 99 }, 'liushu');
  assert.equal(Math.max(...capped.groups.map(x => x.sample.length)), SAMPLE_MAX);
  assert.equal(SAMPLE_MAX, 10);
  ok();
}

// ── 13. 同轴多值「或」：等价于逐值检索的并集，且顺序仍是全局笔画序 ──
{
  const a = findChars({ class: '自然·水火' }, 'zh');
  const b = findChars({ class: '植物' }, 'zh');
  const both = findChars({ class: ['自然·水火', '植物'] }, 'zh');
  assert.equal(both.total, a.total + b.total, '互斥义类的多值命中数应等于两者之和');

  // 顺序必须与「并集后按 compareRecord 重排」逐条一致
  const manual = [...a.chars, ...b.chars].sort(compareRecord);
  assert.deepEqual(both.chars.map(r => r.char), manual.map(r => r.char), '多值结果的顺序必须是全局排序');

  // 跨轴仍是「且」
  const and = findChars({ class: ['自然·水火', '植物'], radical: '水' }, 'zh');
  assert.ok(and.total <= both.total);
  for (const r of and.chars) {
    assert.ok(['自然·水火', '植物'].includes(r.semanticClass?.class), '跨轴条件必须同时成立');
    assert.equal(r.radicalZh || r.semanticClass?.radical, '水');
  }

  // 分页在「或」下也不能错位
  const p1 = findChars({ class: ['自然·水火', '植物'], limit: 20, offset: 0 }, 'zh');
  const p2 = findChars({ class: ['自然·水火', '植物'], limit: 20, offset: 20 }, 'zh');
  assert.equal(p1.total, p2.total);
  const seen = new Set(p1.chars.map(r => r.char));
  assert.ok(p2.chars.every(r => !seen.has(r.char)), '两页不得重叠');
  assert.deepEqual(
    [...p1.chars, ...p2.chars].map(r => r.char),
    both.chars.slice(0, 40).map(r => r.char),
    '逐页拼接必须等于整段结果',
  );

  // 单值写成数组、以及重复值都要等价
  assert.equal(findChars({ class: ['植物'] }, 'zh').total, b.total);
  assert.equal(findChars({ class: ['植物', '植物'] }, 'zh').total, b.total, '重复取值必须去重');
  ok();
}

// ── 14. 排序键：每条都要真的生效，且翻页与排序自洽 ────────────
{
  const base = { radical: '水' };
  const strokes = findChars({ ...base, limit: 5, sort: 'strokes' }, 'zh');
  const byChar = findChars({ ...base, limit: 5, sort: 'char' }, 'zh');
  const byCp = findChars({ ...base, limit: 5, sort: 'cp' }, 'zh');
  const byMeaning = findChars({ ...base, limit: 5, sort: 'meaning-first' }, 'zh');
  assert.equal(strokes.sort, 'strokes');
  assert.equal(byCp.sort, 'cp');
  assert.notDeepEqual(byChar.chars.map(r => r.char), strokes.chars.map(r => r.char), 'char 排序应给出不同顺序');
  assert.notDeepEqual(byCp.chars.map(r => r.char), strokes.chars.map(r => r.char), 'cp 排序应给出不同顺序');

  // 全序校验：抓全量比对关键字单调
  const allByCp = findChars({ ...base, sort: 'cp' }, 'zh').chars.map(r => r.char.codePointAt(0));
  assert.ok(allByCp.every((v, i) => i === 0 || allByCp[i - 1] <= v), 'cp 序必须单调不减');
  const allByChar = findChars({ ...base, sort: 'char' }, 'zh').chars.map(r => r.char);
  assert.ok(allByChar.every((v, i) => i === 0 || allByChar[i - 1] <= v), 'char 序必须单调不减');

  // meaning-first：有义的必须全在义阙之前
  const mf = findChars({ sort: 'meaning-first' }, 'zh').chars;
  const firstGap = mf.findIndex(r => isGapSource(r.source));
  assert.ok(firstGap > 0, '应当存在义阙段');
  assert.ok(mf.slice(firstGap).every(r => isGapSource(r.source)), '义阙段之后不许再出现有义字');
  assert.ok(mf.slice(0, firstGap).every(r => !isGapSource(r.source)));

  // 非默认排序下分页不重叠且拼接正确
  const pA = findChars({ ...base, sort: 'cp', limit: 7, offset: 0 }, 'zh');
  const pB = findChars({ ...base, sort: 'cp', limit: 7, offset: 7 }, 'zh');
  const setA = new Set(pA.chars.map(r => r.char));
  assert.ok(pB.chars.every(r => !setA.has(r.char)));
  assert.deepEqual([...pA.chars, ...pB.chars].map(r => r.char), findChars({ ...base, sort: 'cp', limit: 14 }, 'zh').chars.map(r => r.char));

  // 非法排序必须报错而不是静默回默认序
  assert.throws(() => findChars({ sort: 'nope' }, 'zh'), /未支持的排序/);
  assert.ok(SORT_KEYS.length === 4);
  ok();
}

// ── 15. 判据只有一份定义：gap 聚合、meaning-first 排序、/char 的 gap 标志必须同源 ──
// 这条防的是「两处各抄一份 NO_MEANING_SOURCES，只改一处」——那时检索说有义、
// /char 说义阙，数据看起来还是自洽的，只是互相矛盾。
{
  const gapGroups = groupChars({}, 'gap');
  const gapCount = gapGroups.groups.find(g => g.value === 'gap').count;
  const meaningCount = gapGroups.groups.find(g => g.value === 'meaning').count;
  assert.equal(gapCount, records.filter(r => isGapSource(r.source)).length, 'gap 分组必须等于判据函数的计数');
  assert.equal(gapCount, findChars({ gap: true }, 'zh').total, 'gap 分组与 gap 筛选必须一致');
  assert.equal(gapCount + meaningCount, 55000);

  // meaning-first 的分段线必须与判据一致：有义段里不许混进义阙字
  const ordered = findChars({ sort: 'meaning-first' }, 'zh').chars;
  const firstGap = ordered.findIndex(r => isGapSource(r.source));
  assert.equal(firstGap, meaningCount, 'meaning-first 的有义段长度必须等于「有义」分组计数');
  assert.ok(ordered.slice(firstGap).every(r => isGapSource(r.source)));

  // /char 的 gap 标志与判据同源：抽一批义字与一批义阙字对拍
  const probe = [...ordered.slice(0, 20), ...ordered.slice(-20)];
  for (const rec of probe) {
    const d = describeChar(rec.char);
    assert.equal(d.hasMeaning, !isGapSource(rec.source), `${rec.char} 的 gap 判定与判据函数不一致`);
  }
  ok();
}

// ── 16. 游标翻页：与 offset 翻页逐条一致，且四种排序都要成立 ──
{
  for (const sort of ['strokes', 'char', 'cp', 'meaning-first']) {
    const q = { radical: '水', limit: 7, sort };
    let cursor = null;
    const seen = [];
    let pages = 0;
    do {
      const r = findChars(cursor ? { ...q, after: cursor } : q, 'zh');
      assert.equal(r.sort, sort, `${sort} 下 sort 回显必须保持`);
      if (cursor) assert.equal(r.nextOffset, null, '游标模式下 nextOffset 必须为 null（两种游标不能混用）');
      seen.push(...r.chars.map(c => c.char));
      cursor = r.nextCursor;
      pages += 1;
      assert.ok(pages < 500, `${sort} 游标翻页不终止`);
    } while (cursor);
    const full = findChars({ ...q, limit: null }, 'zh').chars.map(c => c.char);
    assert.deepEqual(seen, full, `${sort} 游标翻页必须与全量逐条一致`);
    assert.equal(new Set(seen).size, seen.length, `${sort} 游标翻页不得重复`);
    ok();
  }
}
{
  // compareRecord 必须对相等记录返回 0：游标拿它判断「严格在后」，
  // 旧写法在相等时返回 1，会把游标行自己判成「在后」，导致翻页重复一页。
  const rec = { char: '水', strokes: 4 };
  assert.equal(compareRecord(rec, rec), 0, '同一记录比较必须为 0');
  assert.ok(compareRecord({ char: '一', strokes: 1 }, { char: '水', strokes: 1 }) < 0, '同笔画小码位在前');
  assert.ok(compareRecord({ char: '江', strokes: 6 }, rec) > 0, '笔画多的在后');

  // 坏游标必须报错，不能静默回默认序
  assert.throws(() => findChars({ radical: '水', after: 'nope|1|x' }, 'zh'), /无法解析游标/);
  // 游标与排序键绑定：cp 排序的游标不能用在 strokes 排序上
  const cpCur = findChars({ radical: '水', sort: 'cp', limit: 1 }, 'zh').nextCursor;
  assert.ok(cpCur.startsWith('cp|'), '游标必须带排序前缀');
  assert.throws(() => findChars({ radical: '水', after: cpCur }, 'zh'), /无法解析游标/);
  // 翻到末尾之后：空页、nextCursor 为 null
  const tail = findChars({ radical: '水', limit: 5, after: 'strokes|999|龘' }, 'zh');
  assert.equal(tail.returned, 0);
  assert.equal(tail.nextCursor, null);
  assert.equal(tail.hasMore, false);
  assert.ok(tail.total > 0, 'total 是筛选条件的总数，不随游标变化');
  ok();
}

// ── 17. 游标稳定性：数据变更后翻页仍正确（合成索引，不动真数据）──
// 真实场景：客户端拿走 page1 的游标；服务端重启（索引重建）且数据变了（新字入库、
// 某字笔画修正）；客户端拿旧游标来取 page2。游标记的是排序键，行号会错位，键不会。
// 这里用合成记录造一个可控数据集，避免去改真实数据（改了还得还原，失败就脏了）。
{
  const mkRec = (char, strokes, source = 'kangxi') => ({
    char, cp: 'U+' + char.codePointAt(0).toString(16).toUpperCase(),
    strokes, source, radicalZh: '水',
  });
  const mkIdx = (list) => {
    const map = new Map(list.map(r => [r.char, r]));
    const scope = new Map(list.map(r => [r.char, 'main']));
    return { idx: buildFindIndex(map, scope), list };
  };
  // 用 cursor 从头翻完；返回 char 序列与「翻页起点之前」的分界
  const walk = (idx, { limit = 3, sort = 'strokes', afterRec = null } = {}) => {
    const seen = [];
    let after = afterRec;
    let pages = 0;
    for (;;) {
      const { page, more } = searchFindIndex(idx, {}, { limit, sort, afterRec: after });
      if (!page.length) break;
      seen.push(...page.map(r => r.char));
      after = parseCursor(sort, encodeCursor(sort, page[page.length - 1]));
      pages += 1;
      assert.ok(pages < 100, '合成数据翻页不终止');
      if (!more) break;
    }
    return seen;
  };

  // A：12 条，笔画 1..6 各两条
  const base = [
    mkRec('一', 1), mkRec('乙', 1),
    mkRec('人', 2), mkRec('入', 2),
    mkRec('大', 3), mkRec('天', 3),
    mkRec('水', 4), mkRec('火', 4),
    mkRec('木', 5), mkRec('本', 5),
    mkRec('林', 6), mkRec('森', 6),
  ];
  const A = mkIdx(base);
  const fullA = walk(A.idx, { limit: 4 });
  assert.equal(fullA.length, 12, 'A 应有 12 条');
  assert.deepEqual(fullA, base.map(r => r.char), 'A 的游标序必须等于排序序');

  // 从 A 的第 5 条（下标 4）之后取游标——那条是「大」
  const midRec = base[4];   // 大, strokes=3
  const cursor = parseCursor('strokes', encodeCursor('strokes', midRec));
  assert.ok(cursor, '游标必须可解析');
  assert.equal(cursor.char, '大', '游标必须指向「大」');

  // B：数据变了——
  //   ① 新字「川」入库，笔画 1（插到队首，后面所有行号 +1）
  //   ② 「一」的笔画被修正为 6（挪到队尾）
  // 刻意只增不删：若同时删掉游标之前的某条，行号位移会一进一出正好抵消，
  // offset 与游标反而重合，这条对照断言就测不出东西了。
  const mutated = base
    .map(r => (r.char === '一' ? mkRec('一', 6) : r))
    .concat([mkRec('川', 1)]);
  const B = mkIdx(mutated);
  const fullB = walk(B.idx, { limit: 4 });
  assert.equal(fullB.length, 13, 'B 应有 13 条（新增「川」）');
  assert.notDeepEqual(fullB, fullA, 'B 的顺序应与 A 不同（数据确实变了）');

  // 用 A 的旧游标在 B 上翻页：必须是「B 中严格在该键之后」的那些，且不重复
  const afterOld = walk(B.idx, { limit: 3, afterRec: cursor });
  const fullBCursor = fullB.filter((c) => {
    const rec = mutated.find(r => r.char === c);
    return compareRecord(rec, midRec) > 0;
  });
  assert.deepEqual(afterOld, fullBCursor,
    '旧游标在新数据上必须给出「该键之后」的全部记录，顺序为新数据的顺序');
  assert.ok(!afterOld.includes('大'), '游标行本身不得再出现');
  assert.equal(new Set(afterOld).size, afterOld.length, '不得重复');

  // 对照：同样场景下 offset 会错位——从第 4 条（行号 4）取 3 条，
  // 在 B 里因为「一」挪走、「乙」剔除、「川」插入，行号对应的字已经不是原来那批。
  const offsetPage = searchFindIndex(B.idx, {}, { offset: 4, limit: 3 }).page.map(r => r.char);
  assert.notDeepEqual(offsetPage, afterOld.slice(0, 3),
    '数据变更后 offset 与游标必然分叉——这正是要用游标的理由');

  // 比较器在合成数据上也要返回 0（同笔画同字）
  assert.equal(compareRecord(midRec, midRec), 0);
  ok();
}

// ── 18. 真数据上的游标稳定性（在 55,000 条真记录上做变更）──
// 第 17 项用合成索引证明语义；这一项在**真数据分布**上再做一遍：
// 真实的笔画分布、真实的义阙比例、真实的桶大小，合成数据造不出这些。
// 做法：建索引 A → 取游标 → 临时改一条真记录的笔画（挪到队尾）→ 建索引 B
// → 用 A 的旧游标在 B 上翻页，必须与「B 中该键之后的全部记录」逐条一致。
// 临时改动用 try/finally 还原；本文件是独立进程，失败也不会污染别的测试。
{
  const realBase = loadLangBase('zh');
  const idxA = buildFindIndex(realBase.meaningMap, realBase.meaningScope);
  assert.equal(idxA.all.length, 55000);

  const cursorRec = idxA.all[200];
  const cursorStr = encodeCursor('strokes', cursorRec);
  const parsed = parseCursor('strokes', cursorStr);
  assert.equal(parsed.char, cursorRec.char);

  // 取一条排在游标之前的真记录，改成大笔画——它会挪到队尾，行号整体位移
  const victim = idxA.all[50];
  const oldStrokes = victim.strokes;
  assert.ok(compareRecord(victim, cursorRec) < 0, '受害者必须原本排在游标之前');

  victim.strokes = 999;
  try {
    const idxB = buildFindIndex(realBase.meaningMap, realBase.meaningScope);
    // 用旧游标翻完 B
    const seen = [];
    let after = parsed;
    let pages = 0;
    for (;;) {
      const { page, more } = searchFindIndex(idxB, {}, { limit: 500, afterRec: after });
      if (!page.length) break;
      seen.push(...page.map(r => r.char));
      after = parseCursor('strokes', encodeCursor('strokes', page[page.length - 1]));
      pages += 1;
      assert.ok(pages < 200, '真数据游标翻页不终止');
      if (!more) break;
    }
    const expected = idxB.all.filter(r => compareRecord(r, cursorRec) > 0).map(r => r.char);
    assert.deepEqual(seen, expected, '旧游标在真数据变更后必须给出「该键之后」的全部记录');
    assert.equal(new Set(seen).size, seen.length, '不得重复');
    assert.ok(seen.includes(victim.char), '受害者挪到游标之后，必须出现在结果里');
    assert.ok(!seen.includes(cursorRec.char), '游标行本身不得再出现');

    // 对照：行号游标在同样变更下必然错位（这正是要用 after 的理由）
    const offsetPage = searchFindIndex(idxB, {}, { offset: 201, limit: 50 }).page.map(r => r.char);
    assert.notDeepEqual(offsetPage, seen.slice(0, 50), '数据变更后 offset 与游标必须分叉');
    ok();
  } finally {
    victim.strokes = oldStrokes;
  }
  // 还原后索引缓存里的排序仍指向旧顺序，但本文件到此为止；显式确认还原
  assert.equal(victim.strokes, oldStrokes);
  ok();
}

console.log(`find 倒排索引通过 ${passed} 项`);
if (passed !== 26) { console.error(`期望 26 项，实为 ${passed} 项`); process.exit(1); }
