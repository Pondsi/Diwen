import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  readingOfGlyph, readingOf, readingOfSequence, isValidReading, s3aGeometry, s3bGeometry,
  S3A_GEOMETRY, S3B_GEOMETRY, CONSONANT_BY_GEOMETRY, VOWEL_BY_GEOMETRY,
  S3A_SKELETON_COUNT, S3B_SKELETON_COUNT, activeReadings, geometryOfReading,
} from '../src/phon/form-reading.js';
import { SYLLABLES, CONSONANTS, VOWELS, S3A_MAX, S3B_MAX } from '../src/core/constants.js';
import { SYLLABLE_RE } from '../src/phon/syllables.js';
import { loadLexicon } from '../src/lexicon/index.js';

// 字形读音层门禁（主人 2026-11-17 指令）：按造型定音、与义无关、单字单音、多字连读、无多音字、28CV 冻结。
// 规格 docs/DIWEN-FORM-READING.md。机械合成读音，不冒充人工审音；semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };

// 1) 几何类表覆盖 + 映射齐全 + 字母表冻结（7×4=28）
{
  assert.equal(S3A_GEOMETRY.length, 30);
  assert.equal(S3B_GEOMETRY.length, 5);
  assert.equal(S3A_SKELETON_COUNT, 30);
  assert.equal(S3B_SKELETON_COUNT, 5);
  for (const g of S3A_GEOMETRY) assert.ok(CONSONANT_BY_GEOMETRY[g], 'S3a 几何类须有辅音: ' + g);
  for (const g of S3B_GEOMETRY) assert.ok(VOWEL_BY_GEOMETRY[g], 'S3b 几何类须有元音: ' + g);
  assert.equal(CONSONANTS.length, 7);
  assert.equal(VOWELS.length, 4);
  assert.equal(SYLLABLES.length, 28);
  // 6 辅音类各映射唯一辅音（p 预留），4 元音类全覆盖
  assert.equal(new Set(Object.values(CONSONANT_BY_GEOMETRY)).size, 6);
  assert.equal(new Set(Object.values(VOWEL_BY_GEOMETRY)).size, 4);
  assert.ok(!Object.values(CONSONANT_BY_GEOMETRY).includes('p'), 'p 系列预留');
  ok();
}

// 2) 几何类机械可复现：解析 primitives.js 源码基元构成，按优先级规则导出，与表零差异
{
  const src = fs.readFileSync(new URL('../src/glyph/primitives.js', import.meta.url), 'utf8');
  const grab = (name) => {
    const open = src.indexOf('[', src.indexOf(`const ${name} = [`));
    let depth = 0, i = open;
    for (; i < src.length; i++) { if (src[i] === '[') depth++; else if (src[i] === ']') { depth--; if (!depth) break; } }
    return src.slice(open + 1, i);
  };
  const split = (body) => {
    const out = []; let depth = 0, cur = '', started = false;
    for (const ch of body) {
      if (ch === '{' || ch === '(') depth++;
      if (ch === '}' || ch === ')') depth--;
      cur += ch; if (ch === '(') started = true;
      if (ch === ',' && depth === 0 && started) { out.push(cur.trim()); cur = ''; started = false; }
    }
    if (cur.trim()) out.push(cur.trim());
    return out.filter((e) => e.includes('=>'));
  };
  const PRIMS = ['ring', 'triangle', 'hLine', 'vLine', 'arc', 'dots', 'rect'];
  const counts = (entry) => {
    const code = entry.replace(/\/\/[^\n]*/g, ''); const c = {};
    for (const p of PRIMS) { const m = code.match(new RegExp('\\b' + p + '\\s*\\(', 'g')); c[p] = m ? m.length : 0; }
    return c;
  };
  const derive = (c) => {
    if (c.rect > 0) return 'Rect';
    if (c.ring > 0) return 'Ring';
    if (c.triangle > 0) return 'Triangle';
    if (c.arc > 0) return 'Arc';
    if (c.dots > 0 && c.hLine === 0 && c.vLine === 0) return 'Dot';
    return 'Line';
  };
  const aE = split(grab('SKELETONS_A')), bE = split(grab('SKELETONS_B'));
  assert.equal(aE.length, 30); assert.equal(bE.length, 5);
  aE.forEach((e, i) => assert.equal(derive(counts(e)), S3A_GEOMETRY[i], `S3a[${i}] 几何类须可由源码基元机械复现`));
  // S3b：0/1 Line, 2 Triangle, 3 Ring, 4 Composite（工字形多笔复合特例）
  bE.forEach((e, i) => {
    const c = counts(e);
    if (i === 4) { assert.ok(c.hLine >= 2 && c.vLine >= 1, 'S3b[4] 工字形须多笔复合'); assert.equal(S3B_GEOMETRY[4], 'Composite'); }
    else assert.equal(derive(c), S3B_GEOMETRY[i], `S3b[${i}] 几何类须可机械复现`);
  });
  ok();
}

// 3) 无多音字 + 全量确定性：3750 造型重复读恒一致，且 ∈ 28CV
{
  let combos = 0;
  for (let a = 0; a <= S3A_MAX; a++) for (let b = 0; b <= S3B_MAX; b++) {
    const r = readingOfGlyph(a, b);
    assert.ok(isValidReading(r) && SYLLABLES.includes(r), '合法 28CV: ' + r);
    assert.equal(r, readingOfGlyph(a, b), '无多音字: ' + a + ',' + b);
    combos++;
  }
  assert.equal(combos, 3750);
  ok();
}

// 4) 与意义无关：变体不改音；readingOf 忽略语义字段
{
  for (let sk = 0; sk < 30; sk++) for (let v = 0; v < 5; v++) {
    const a = sk + v * 30;
    assert.equal(s3aGeometry(a), S3A_GEOMETRY[sk], '变体不改骨架几何');
    for (let b = 0; b <= S3B_MAX; b++) assert.equal(readingOfGlyph(a, b), readingOfGlyph(sk, b), '变体不改读音: ' + a);
  }
  // 同造型、不同语义字段 → 同读音（只读 s3a/s3b）
  const w1 = { s3a: 5, s3b: 3, lemma_zh: '日', field: 'nature', s1: 'A', s2: 'B', s4: 'C', s5: 'D', s6: 'E', s7: 'F' };
  const w2 = { s3a: 5, s3b: 3, lemma_zh: '完全不同义', field: 'other', s1: 'Z', s2: 'Y', s4: 'X', s5: 'W', s6: 'V', s7: 'U' };
  assert.equal(readingOf(w1), readingOf(w2), '读音与语义字段无关');
  assert.equal(readingOf(w1), 'ma', '日5+圆3 = Ring→m + Ring→a = ma');
  // 不同意义同几何 → 同辅音（人0/日5 皆 Ring→m；月6/木9 皆 Arc→j）
  assert.equal(readingOfGlyph(0, 3)[0], readingOfGlyph(5, 3)[0]);
  assert.equal(readingOfGlyph(6, 3)[0], readingOfGlyph(9, 3)[0]);
  ok();
}

// 5) 组合性：多字连读 = 各单字读音拼接
{
  const words = [{ s3a: 0, s3b: 0 }, { s3a: 5, s3b: 3 }, { s3a: 6, s3b: 2 }, { s3a: 7, s3b: 4 }];
  assert.equal(readingOfSequence(words), words.map((w) => readingOf(w)).join(''));
  assert.equal(readingOfSequence(words), 'mimajuko');
  assert.equal(readingOfSequence(words, { separator: ' ' }), 'mi ma ju ko');
  assert.equal(readingOfSequence(words).length, words.length * 2);
  assert.equal(readingOfSequence([]), '');
  ok();
}

// 6) 词库全量读音合法（3044 根）+ 活跃音节集 ⊆ 28 + 反查几何一致
{
  const lex = loadLexicon(); let n = 0;
  for (const r of lex.roots) {
    if (typeof r.s3a !== 'number' || typeof r.s3b !== 'number') continue;
    assert.ok(isValidReading(readingOf(r)), '词根读音合法: ' + r.id); n++;
  }
  assert.ok(n > 3000, '词库覆盖: ' + n);
  const act = activeReadings();
  assert.equal(act.length, 24, '活跃 24 音节（p 系列预留）');
  assert.ok(act.every((s) => SYLLABLES.includes(s)));
  for (const s of act) { const g = geometryOfReading(s); assert.ok(g && g.consonant === s[0] && g.vowel === s[1]); }
  assert.equal(geometryOfReading('zz'), null);
  ok();
}

// 7) 示例冻结 + 边界/报错
{
  assert.equal(readingOfGlyph(0, 0), 'mi');  // 人+横杠
  assert.equal(readingOfGlyph(6, 2), 'ju');  // 月+三角
  assert.equal(readingOfGlyph(8, 1), 'ni');  // 水+竖杠
  assert.equal(readingOfGlyph(13, 3), 'sa'); // 抛+圆
  assert.equal(readingOfGlyph(15, 2), 'wu'); // 容器+三角
  assert.throws(() => readingOfGlyph(-1, 0), RangeError);
  assert.throws(() => readingOfGlyph(0, -1), RangeError);
  assert.throws(() => readingOfGlyph(1.5, 0), RangeError);
  assert.throws(() => readingOf(null), TypeError);
  assert.throws(() => readingOfSequence('x'), TypeError);
  assert.ok(!isValidReading('Mi') && !isValidReading('mii') && !isValidReading('bx') && !isValidReading(''));
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '字形读音层门禁：几何机械复现+3750无多音字+与义无关+组合性+词库全量+24活跃音节+边界', semanticApproval: false }));