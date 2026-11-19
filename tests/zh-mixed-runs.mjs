import assert from 'node:assert/strict';
import { mapText } from '../src/mapping/index.js';
import { splitRuns, contentScripts, buildSegments, charScript } from '../src/mapping/mixed.js';

// ⑥b 混排 M1（中文-only，default-migration-spec §2.4）契约门禁。
// 政策：其他语言暂停 + 无枢轴 → 非 Han run 不桥接词根，走 uncovered/verbatim（决策⑬）。
// A1 前提：单语文本短路原路径，输出零差异（无 mixed 字段、lang:'zh'）。
let passed = 0;
const ok = () => { passed += 1; };

// 1) 脚本归类与 run 切分（neutral 并入相邻 run，偏移全文坐标）
{
  assert.equal(charScript('面'), 'han');
  assert.equal(charScript('a'), 'latin');
  assert.equal(charScript('1'), 'neutral');
  assert.equal(charScript(' '), 'neutral');
  assert.equal(charScript('，'), 'neutral');
  const runs = splitRuns('水 water');
  // 空格是 neutral，并入前一个 han run → han[0,2]='水 '，latin[2,7]='water'
  assert.deepEqual(runs.map((r) => [r.start, r.end, r.script]), [[0, 2, 'han'], [2, 7, 'latin']]);
  // 前导 neutral 并入首 run；数字 neutral 不单独成 run
  const r2 = splitRuns('人口为323人');
  assert.deepEqual(r2.map((r) => r.script), ['han']);
  assert.equal(r2[0].text, '人口为323人');
  ok();
}

// 2) 单语判定：≤1 种内容脚本 = 单语
{
  assert.deepEqual(contentScripts(splitRuns('他打开了门')), ['han']);
  assert.deepEqual(contentScripts(splitRuns('hello world')), ['latin']);
  assert.deepEqual(contentScripts(splitRuns('水 water')), ['han', 'latin']);
  assert.deepEqual(contentScripts(splitRuns('123 ，。')), []);
  ok();
}

// 3) A1 零差异：纯 Han / 纯 Latin 不进混排分支（无 mixed 字段、lang:'zh'）
{
  for (const text of ['他打开了门', '面积', 'hello world', '人口为323人', '大概差不多']) {
    const r = mapText(text);
    assert.equal(Object.hasOwn(r, 'mixed'), false, `单语不得携带 mixed: ${text}`);
    assert.equal(Object.hasOwn(r, 'segments'), false, `单语不得携带 segments: ${text}`);
    assert.equal(r.lang, 'zh');
  }
  ok();
}

// 4) 混排标注：mixed:true、lang:'mixed'、segments 脚本切分（confidence:1/source:'script'）
{
  const r = mapText('水 water');
  assert.equal(r.mixed, true);
  assert.equal(r.lang, 'mixed');
  assert.ok(Array.isArray(r.segments) && r.segments.length >= 2);
  const han = r.segments.find((s) => s.script === 'han');
  const latin = r.segments.find((s) => s.script === 'latin');
  assert.equal(han.lang, 'zh');
  assert.equal(latin.lang, 'unsupported'); // 暂停语言不桥接（V1/V2）
  for (const s of r.segments) { assert.equal(s.confidence, 1); assert.equal(s.source, 'script'); }
  ok();
}

// 5) 核心输出保持：'水 water' 生产态 roots['36:0']/coverage 0.167/FALLBACK_TEXT；降级态 REJECT
{
  const prod = mapText('水 water');
  assert.deepEqual(prod.roots, [965]); // round181 result.roots 用 id（水=965）
  assert.equal(prod.status, 'FALLBACK_TEXT');
  assert.ok(Math.abs(prod.coverage - 1 / 6) < 1e-9);
  const deg = mapText('水 water', undefined, { lang: 'zh', segmentZh: false });
  assert.deepEqual(deg.roots, []);
  assert.equal(deg.status, 'REJECT');
  assert.equal(deg.mixed, true);
  ok();
}

// 6) 非 Han run 不伪造词根：'老area' 无命中、area 如实 uncovered（⑩注水 T36 已立项映射 3045，改用「老」全义项 verbatim 例，意图不变）
{
  const r = mapText('老area');
  assert.deepEqual(r.roots, []);
  assert.equal(r.status, 'REJECT');
  assert.ok(r.uncovered.some((u) => u.surface.includes('area')));
  assert.ok(r.uncovered.every((u) => u.reason === 'no-concept'));
  ok();
}

// 7) 分割覆盖不变式（混排）：spans∪uncovered 恰好覆盖内容字符、不重叠、surface 原文切片
{
  const content = (ch) => /[㐀-鿿豈-﫿A-Za-z]/.test(ch);
  for (const text of ['水 water 都可以', '这是 water 的分子', '你好world你好', '中文English中文']) {
    const r = mapText(text);
    const seen = new Set();
    for (const s of r.spans) for (let i = s.start; i < s.end; i += 1) seen.add(i);
    for (const u of r.uncovered) {
      assert.equal(u.surface, text.slice(u.start, u.end));
      for (let i = u.start; i < u.end; i += 1) {
        assert.ok(content(text[i]));
        assert.ok(!seen.has(i), `spans/uncovered 重叠 @${i}: ${text}`);
        seen.add(i);
      }
    }
    for (let i = 0; i < text.length; i += 1) if (content(text[i])) assert.ok(seen.has(i), `内容字符未覆盖 @${i}: ${text}`);
  }
  ok();
}

// 8) 无跨 run 假匹配：每个 span 必落在某个 han run 内（结构保证）
{
  for (const text of ['水 water', '中文English中文', '这是 water 的分子']) {
    const r = mapText(text);
    const hanRuns = splitRuns(text).filter((x) => x.script === 'han');
    for (const sp of r.spans) {
      assert.ok(hanRuns.some((hr) => sp.start >= hr.start && sp.end <= hr.end), `span 跨 run: ${JSON.stringify(sp)} in ${text}`);
    }
  }
  ok();
}

// 9) status 合并后只判一次（单一分母）：han 片段单独够 STRUCTURED，但全文覆盖率低 → FALLBACK_TEXT
{
  const r = mapText('水 water', undefined, { minCoverage: 0.1 });
  assert.equal(r.status, 'STRUCTURED'); // 0.167 ≥ 0.1
  const r2 = mapText('水 water'); // 默认 0.4
  assert.equal(r2.status, 'FALLBACK_TEXT');
  ok();
}

// 10) 默认=zh={} =undefined（混排同样成立，A1 等值）
{
  for (const text of ['水 water', '面积area', '你好world你好']) {
    assert.deepEqual(mapText(text), mapText(text, undefined, { lang: 'zh' }));
    assert.deepEqual(mapText(text), mapText(text, undefined, {}));
    assert.deepEqual(mapText(text), mapText(text, undefined, { lang: undefined }));
  }
  ok();
}

// 11) legacy 模式整段混合匹配行为不变（混排分支仅作用于 zh）
{
  const r = mapText('水 water', undefined, { lang: 'legacy' });
  assert.equal(r.status, 'STRUCTURED');
  assert.equal(Object.hasOwn(r, 'mixed'), false);
  assert.equal(r.lang, 'legacy');
  ok();
}

// 12) buildSegments 与 run 一一对应、偏移自洽
{
  const runs = splitRuns('中文English中文');
  const segs = buildSegments(runs);
  assert.equal(segs.length, runs.length);
  for (let i = 0; i < runs.length; i += 1) {
    assert.equal(segs[i].start, runs[i].start);
    assert.equal(segs[i].end, runs[i].end);
    assert.equal(segs[i].text, runs[i].text);
  }
  ok();
}

// 13) 暂停语言指示脚本：含 kana/hangul 时 han 非中文，不得按 zh 映射（脚本≠语言）
{
  const ja = mapText('私は学生です');
  assert.deepEqual(ja.roots, [], '日文汉字不得被当中文映射');
  assert.equal(ja.mixed, true);
  for (const s of ja.segments) assert.equal(s.lang, 'unsupported', '日文片段不得声称 zh');
  const ko = mapText('한국学生です');
  assert.deepEqual(ko.roots, []);
  for (const s of ko.segments) assert.equal(s.lang, 'unsupported');
  // 纯中文+拉丁仍正常映射 han（对照）
  const zhEn = mapText('学生student');
  assert.ok(zhEn.roots.length > 0, '中文+拉丁混排 han 仍应映射');
  assert.ok(zhEn.segments.some((s) => s.lang === 'zh'));
  ok();
}

// 14) 数学符号 ×/÷ 是 neutral，纯中文+符号不误判混排
{
  assert.equal(charScript('×'), 'neutral');
  assert.equal(charScript('÷'), 'neutral');
  const r = mapText('面积×2');
  assert.equal(Object.hasOwn(r, 'mixed'), false, '纯中文+符号不应进混排分支');
  assert.equal(r.lang, 'zh');
  ok();
}

// 15) hangul 扩展 jamo 归类正确（U+A960 / U+D7B0）
{
  assert.equal(charScript('ꥠ'), 'hangul');
  assert.equal(charScript('ퟰ'), 'hangul');
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '混排 M1 中文-only 契约（⑥b / §2.4）', semanticApproval: false }));