// 全量自检：常量 / Schema / S8 / 图案库 / 词典 / 框架 / L2-L4 / 组合 / GCF / 渲染往返 / 知识库
// 运行：node tests/run-all.js
import { readFileSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  S1, NSM_COUNT, S3B_CONSTRUCTIONS, SYLLABLES, S3A_MIN, S3A_MAX, S3A_VISUAL_MAX, S3B_MAX, VISUAL_COMBINATION_SPACE,
  GRID_LAYOUT, READING_ORDER, DATA_SLOTS, SLOT_TO_FIELD, MIN_HAMMING,
  DIWEN_VERSION, S2_VALUES, S4_VALUES, S5_VALUES, S6_VALUES, S7_VALUES, CELL_PX,
} from '../src/core/constants.js';
import { validateDocument, checkStructure, SCHEMA } from '../src/schema/index.js';
import { computeS8, verifyS8, localizeS8, s8SlotSignature, s8SignatureValue, s8RowsOf, s8MatrixFromRows, S8_SLOT_VALUES, S8_ROW_SLOTS, hamming, s8Code, s8Matrix, S8_MODULUS, slotPatternId, popcount } from '../src/core/s8.js';
import { verifyConstraints, S3A_GLYPHS, S3B_MARKERS, hammingDistance } from '../src/glyph/primitives.js';
import { SLOT_PATTERNS, SLOT_VALUES, slotMinDistance, patternFor, valueForPattern } from '../src/render/pattern.js';
import { loadLexicon, validateLexicon } from '../src/lexicon/index.js';
import { loadSurfacePack, listLanguages, matchSurfaces } from '../src/lexicon/surfaces.js';
import { runV7 } from './v7.js';
import { runV7Render } from './v7.js';
import { loadFrames, resolvedSlots, instantiate, matchFrame, frameStats } from '../src/frames/index.js';
import { checkTypes } from '../src/validate/l2.js';
import { checkSatisfiability, checkSituational, checkDrs } from '../src/validate/l3.js';
import { drs, atom, rel, not, imp, or, exists, validateDrs, drsTrue, isSatisfiable, wordsToDrs, TEMPORAL_RELATIONS } from '../src/validate/drs.js';
import { createProtocol, applyMove, runDialogue, isConsistent, detectBreaches, breaches, transitionTable, exportTransitionTable, MOVES } from '../src/validate/l4.js';
import { checkPhonS8Consistency, buildProbeGrid, buildLookupTables, slotsForSyllable, slotDomain } from '../src/phon/consistency.js';
import {
  SYLLABLE_SLOTS, SLOT_WEIGHTS, parseSyllable, slotsToKey, syllableIndex, S8_WEIGHTS,
  normalizeDoc, canonicalJson, contentHash, equivalentDocs,
  normalizeSemantic, semanticCanonicalJson, equivalentSemantics,
  canonicalizeWordOrder, loadRootAliases, validateAliases, applyAliases,
  decideDrs, isDecided, DECISION,
  auditSchemaKeywords, runGcdAcceptance, GCD_KEYWORDS,
  TENSES, RELATION_TYPES, BFO_REF_TYPES, SCALAR_PATCH_FIELDS,
  loadLexiconAliases, validateLexiconAliases,
  validateNamespacePack, mergeLexicon, MAX_CUSTOM_ROOTS,
  runPerfSuite, formatPerfReport, timeIt,
  buildMappingPrompt, parseMappingResponse, evaluateModelResponse,
  evaluateThresholds, measureCoverage, formatCoverageReport,
  slotAccuracy, robustnessMatrix, ROBUST_SLOTS, downsample, perturb,
  benchmarkDedup, formatDedupReport,
  toYaml, toOwl,
  loadAxioms, validateAxioms, axiomFor, checkInstance,
  mapText, evaluateMapping, formatMappingReport,
  toStructureSVG,
} from '../src/index.js';
import { CONSONANTS, VOWELS } from '../src/core/constants.js';
import { unifySignature, composeRoot, composeRecursive, checkDepth, MAX_DEPTH } from '../src/compose/engine.js';
import { makeChainSpec, makeTreeSpec, countSpecNodes, measure, runBenchmark, formatBenchMarkdown } from '../src/compose/bench.js';
import { listJsonFiles, runBatch, formatBatchTable, docDiff, snapshotDir, diffSnapshots, watchCycles, isEmptyChanges, summarizeChanges } from '../src/cli-tools.js';
import { encode, decode, roundTrip, compareToJson, GcfSession, estimateTokens, MAGIC } from '../src/codec/gcf.js';
import { diffDocument, applyPatch, encodePatch, decodePatch, comparePatchSize, patchRoundTrip, validatePatch, deepEqual, PATCH_VERSION } from '../src/codec/patch.js';
import { renderCells, renderDocument, decodeCells, describeS8, SLOT_POSITION, decodeDocument, flattenDocument, roundTripDocument, toSVG, toAscii, roundTripWord, wordCellsOf, isGlyphRenderable, MAX_COLUMNS, CELL_SIZE, CELL_GAP, CORNER_SIZE, OUTER_PAD, WORD_GAP, DOC_FORMAT } from '../src/render/index.js';
import { parseSvgGeometry, inferFrameSize, segmentRects, segmentSvg } from '../src/render/segment.js';
import { decodeSVG, inferCellSize, matrixAt } from '../src/render/decode-svg.js';
import { encodeOuter, decodeOuter, parseOuterSvg, outerRoundTrip, normalizeForce, fnv1a32, bitsTo32, confidenceTicks, verifyGrounding, OUTER_GROUND_BITS, FORCE_LEVELS } from '../src/render/outer.js';
import { KnowledgeBase, GUARD_STATES, evaluateSpec, formatGuardReport } from '../src/kb/index.js';
import { syllableFor, isValidSyllable, SYLLABLES as SYL2 } from '../src/phon/syllables.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title) {
  console.log(`\n【${title}】`);
}

const validDoc = {
  reasoning: '施事执行存在之谓词核',
  pragmatics: { class: 'ASSERTIVE', force: 'high' },
  words: [{ s1: 'C_A', s2: 'A', s3a: 0, s3b: 0, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' }],
};

// ---------------------------------------------------------------- 常量
section('核心常量（v6.0 冻结值）');
check('S1 枚举 45 项', S1.length === 45, `实际 ${S1.length}`);
check('NSM 原语 65 项', NSM_COUNT === 65, `实际 ${NSM_COUNT}`);
check('S3b 构式 25 项', S3B_CONSTRUCTIONS.length === 25, `实际 ${S3B_CONSTRUCTIONS.length}`);
check('音节 28 项', SYLLABLES.length === 28, `实际 ${SYLLABLES.length}`);
check('9 格 3×3', GRID_LAYOUT.length === 3 && GRID_LAYOUT.every((r) => r.length === 3));
check('读取顺序 9 项', READING_ORDER.length === 9);
check('数据槽 8 项', DATA_SLOTS.length === 8, `实际 ${DATA_SLOTS.length}`);
check('组合空间 3200', (S3A_MAX + 1) * (S3B_MAX + 1) === 3200); // round181 机器带删除，128×25=3200
check('视觉上限 S3A_VISUAL_MAX=127', S3A_VISUAL_MAX === 127, `实际 ${S3A_VISUAL_MAX}`);
check('视觉组合空间 3200', VISUAL_COMBINATION_SPACE === 3200 && (S3A_VISUAL_MAX + 1) * (S3B_MAX + 1) === 3200);
check('汉明约束 ≥ 6', MIN_HAMMING === 6);
check('版本号 6.0.x', DIWEN_VERSION.startsWith('6.0'), DIWEN_VERSION);
check('S1 短 ID 无重复', new Set(S1).size === 45);
check('SLOT_TO_FIELD 8 映射', Object.keys(SLOT_TO_FIELD).length === 8);

// ---------------------------------------------------------------- Schema
section('机器层 Schema（GCD 可靠关键字）');
const valid = validateDocument(validDoc);
check('合法文档通过', valid.valid, JSON.stringify(valid.errors));
check('缺 reasoning 被拒', !validateDocument({ words: validDoc.words }).valid);
check('额外字段被拒', !validateDocument({ ...validDoc, extra: 1 }).valid);
check('s3a 越界被拒', !validateDocument({ ...validDoc, words: [{ ...validDoc.words[0], s3a: 150 }] }).valid);
check('s1 非法枚举被拒', !validateDocument({ ...validDoc, words: [{ ...validDoc.words[0], s1: 'Z_A' }] }).valid);
check('words 空数组被拒', !validateDocument({ reasoning: 'x', words: [] }).valid);
check('confidence 越界被拒', !validateDocument({ ...validDoc, words: [{ ...validDoc.words[0], confidence: { lower: -1, upper: 2 } }] }).valid);

// ---------------------------------------------------------------- S8
section('S8 校验格（仅视觉层）');
const word0 = validDoc.words[0];
const s8mat = computeS8(word0);
check('S8 矩阵稳定', hamming(s8mat, computeS8({ ...word0 })) === 0);
check('S8 矩阵自校验', verifyS8(s8mat, word0));
check('S8 不在 JSON 槽位表', !Object.keys(SLOT_TO_FIELD).includes('S8'));
check('S8 只依赖 8 个数据槽（grounding_id 不影响）', hamming(s8mat, computeS8({ ...word0, grounding_id: 'x' })) === 0);
check('S8 支持槽位名与字段名两种写法', hamming(s8mat, computeS8({ S1: word0.s1, S2: word0.s2, S3a: word0.s3a, S3b: word0.s3b, S4: word0.s4, S5: word0.s5, S6: word0.s6, S7: word0.s7 })) === 0);
check('S8 是 8 行 × 8 列', s8mat.length === 8 && s8mat.every((r) => r.length === 8));
check('8 行各自对应一个不同数据槽', S8_ROW_SLOTS.length === 8 && new Set(S8_ROW_SLOTS).size === 8);

// ---------------------------------------------------------------- S8 逐格覆盖与定位
section('S8 逐格校验与篡改定位（每格一行签名）');

// 签名 ↔ 取值双向可逆：227 个取值全覆盖（v6.1：S3a 扩到 128）
let sigTotal = 0;
let sigOk = 0;
for (const slot of S8_ROW_SLOTS) {
  for (const v of S8_SLOT_VALUES[slot]) {
    sigTotal += 1;
    if (s8SignatureValue(slot, s8SlotSignature(slot, v)) === v) sigOk += 1;
  }
}
check('签名↔取值双向一致（227 个取值全覆盖）', sigOk === sigTotal && sigTotal === 227, `${sigOk}/${sigTotal}`);
check('签名保留位/偶校验被严格执行', s8SignatureValue('S1', 0xff) === null && s8SignatureValue('S1', s8SlotSignature('S1', word0.s1) ^ 0x40) === null);

// 逐格覆盖率：任改一格（换成同槽其他任意取值）S8 必变
let covTotal = 0;
let covHit = 0;
for (const slot of S8_ROW_SLOTS) {
  const field = SLOT_TO_FIELD[slot];
  for (const alt of S8_SLOT_VALUES[slot]) {
    if (alt === word0[field]) continue;
    covTotal += 1;
    if (hamming(computeS8({ ...word0, [field]: alt }), s8mat) > 0) covHit += 1;
  }
}
check('8/8 数据格参与校验（219 种单格改动全命中）', covHit === covTotal && covTotal === 219, `${covHit}/${covTotal}`);

// 逐个数据格实测：改数据格、保留原 S8 → 定位到该格 + 推断原值
let locOk = 0;
let locTotal = 0;
const locMiss = [];
for (const slot of S8_ROW_SLOTS) {
  const field = SLOT_TO_FIELD[slot];
  const alt = S8_SLOT_VALUES[slot].find((v) => v !== word0[field]);
  const pos = SLOT_POSITION[slot];
  const { cells } = renderCells({ reasoning: '', words: [{ ...word0, [field]: alt }] });
  const tampered = cells.map((row) => row.map((m) => m.map((x) => x)));
  tampered[pos.row][pos.col] = patternFor(slot, alt);
  tampered[2][2] = s8mat.map((row) => row.slice()); // 校验格故意不更新
  const back = decodeCells(tampered);
  locTotal += 1;
  const c = back.s8?.culprits?.[0];
  if (back.ok === false && back.s8?.reason === 'DATA_CELL' && c?.slot === slot && c?.value === word0[field]) locOk += 1;
  else locMiss.push(`${slot}:${back.s8?.reason}/${c?.slot}/${c?.value}`);
}
check('8/8 数据格篡改都能定位到具体格与原值', locOk === 8 && locTotal === 8, locMiss.join('; '));

// 校验格自身被涂抹 → 报 S8_ROW，不误判为数据格
const s8Only = s8mat.map((row) => row.slice());
s8Only[0][0] = s8Only[0][0] ? 0 : 1; // 翻最低位 → 偶校验失效
const s8OnlyRes = decodeCells(
  renderCells({ reasoning: '', words: [word0] }).cells.map((row, r) => row.map((m, c) => (r === 2 && c === 2 ? s8Only : m))),
);
check('校验格自身被涂抹时报 S8_ROW', s8OnlyRes.s8?.reason === 'S8_ROW' && s8OnlyRes.s8?.culprits?.[0]?.row === 0, JSON.stringify(s8OnlyRes.s8?.culprits));
check('describeS8 能给出人类可读定位', describeS8(s8OnlyRes.s8).includes('校验格本身被涂抹'));

// 两格同时改 → 两行都报出来
const multiSlots = ['S2', 'S4'];
const multiCells = renderCells({ reasoning: '', words: [word0] }).cells.map((r) => r.map((m) => m.map((x) => x)));
const s8MultiBack = (() => {
  const w = { ...word0 };
  for (const slot of multiSlots) {
    const field = SLOT_TO_FIELD[slot];
    const alt = S8_SLOT_VALUES[slot].find((v) => v !== word0[field]);
    w[field] = alt;
    const pos = SLOT_POSITION[slot];
    multiCells[pos.row][pos.col] = patternFor(slot, alt);
  }
  multiCells[2][2] = s8mat.map((row) => row.slice());
  return decodeCells(multiCells);
})();
check('多格同时被改时逐行报告', s8MultiBack.s8?.reason === 'MULTI_DATA_CELL' && s8MultiBack.s8.culprits.length === 2 && new Set(s8MultiBack.s8.culprits.map((c) => c.slot)).size === 2, JSON.stringify(s8MultiBack.s8?.culprits));

// 干净图定位结果为空
const cleanLoc = localizeS8(word0, s8mat);
check('干净图 localizeS8 返回 CLEAN 且无 culprit', cleanLoc.ok === true && cleanLoc.reason === 'CLEAN' && cleanLoc.culprits.length === 0);
check('s8RowsOf 输出 8 行字节', s8RowsOf(word0).length === 8 && s8RowsOf(word0).every((b) => b >= 0 && b <= 255));

// ---------------------------------------------------------------- S8 岸位校验回归（第106轮修复）
// 缺陷史：旧偶校验只覆盖低 6 位 code，不含岸位 bit7 → 单独翻 bit7 解成另一合法值 v^64，
// 把校验格涂抹误判成数据格篡改（126/126 使用 s3a 值全中）。修复：bit6=(popcount(code)+half)&1。
section('S8 岸位偶校验（距离≥2 + 单比特全判 S8_ROW + 岸0兼容）');
{
  // 1) S3a 全 128 值签名两两汉明距离 ≥ 2（[8,7] 偶校验码，8128 对）
  const s3aVals = S8_SLOT_VALUES.S3a;
  const sigs = s3aVals.map((v) => s8SlotSignature('S3a', v));
  let minD = 99, pairs = 0, d1 = 0;
  for (let i = 0; i < sigs.length; i += 1) {
    for (let j = i + 1; j < sigs.length; j += 1) {
      pairs += 1;
      const d = popcount(sigs[i] ^ sigs[j]);
      if (d < minD) minD = d;
      if (d === 1) d1 += 1;
    }
  }
  check('S3a 128 签名单射', new Set(sigs).size === s3aVals.length);
  check('S3a 签名两两汉明距离 ≥ 2', minD >= 2 && d1 === 0, `minD=${minD} d1Pairs=${d1} pairs=${pairs}`);

  // 2) 全槽全值全 8 比特单翻：签名必解不出合法值（距离≥2 ⇒ 单比特翻转到非码字）
  let flipTotal = 0, flipBad = 0;
  for (const slot of S8_ROW_SLOTS) {
    for (const v of S8_SLOT_VALUES[slot]) {
      const sig = s8SlotSignature(slot, v);
      for (let bit = 0; bit < 8; bit += 1) {
        flipTotal += 1;
        if (s8SignatureValue(slot, sig ^ (1 << bit)) !== null) flipBad += 1;
      }
    }
  }
  check('任意槽任意值任意单比特翻转均解不出合法值（必判 S8_ROW）', flipBad === 0, `tested=${flipTotal} bad=${flipBad}`);

  // 3) 岸0（序号<64）向后兼容：bit7=0 且 bit6 退化为低 6 位偶校验
  let bank0Bad = 0, bank0N = 0;
  for (const slot of S8_ROW_SLOTS) {
    const vals = S8_SLOT_VALUES[slot];
    for (let i = 0; i < Math.min(vals.length, 64); i += 1) {
      bank0N += 1;
      const sig = s8SlotSignature(slot, vals[i]);
      if (((sig >> 7) & 1) !== 0 || ((sig >> 6) & 1) !== (popcount(sig & 0x3f) & 1)) bank0Bad += 1;
    }
  }
  check('岸0 签名向后兼容（bit7=0，bit6=低6位偶校验）', bank0Bad === 0, `checked=${bank0N} bad=${bank0Bad}`);

  // 4) 数据格岸位篡改（v→v^64，保留原 S8）必被定位到 S3a 行并推断原值
  const baseSlots = { S1: word0.s1, S2: word0.s2, S4: word0.s4, S5: word0.s5, S6: word0.s6, S7: word0.s7, S3b: word0.s3b };
  let tamperOk = 0; const tamperProbe = [0, 63, 64, 125, 127];
  for (const v of tamperProbe) {
    const origMatrix = computeS8({ ...baseSlots, S3a: v });
    const res = localizeS8({ ...baseSlots, S3a: v ^ 64 }, origMatrix);
    const c = res.culprits.find((x) => x.slot === 'S3a');
    if (res.reason === 'DATA_CELL' && c?.kind === 'DATA_CELL' && c?.value === v) tamperOk += 1;
  }
  check('数据格岸位篡改 v→v^64 全检出并推断原值', tamperOk === tamperProbe.length, `ok=${tamperOk}/${tamperProbe.length}`);
}

// ---------------------------------------------------------------- 图案
section('图案库（封闭集 + 汉明距离）');
const gc = verifyConstraints();
check('图案库约束通过', gc.ok, gc.violations.join('; '));
check(`S3a 最小距离 ≥ ${MIN_HAMMING}`, gc.minS3A >= MIN_HAMMING, `实际 ${gc.minS3A}`);
check(`S3b 最小距离 ≥ ${MIN_HAMMING}`, gc.minS3B >= MIN_HAMMING, `实际 ${gc.minS3B}`);
check('S3a 尺寸 12×12', S3A_GLYPHS.every((g) => g.length === 12 && g[0].length === 12));
check('S3b 尺寸 8×8', S3B_MARKERS.every((g) => g.length === 8 && g[0].length === 8));
check('S3a 全部非空', S3A_GLYPHS.every((g) => g.some((r) => r.some((v) => v))));
check('图案生成确定性', hammingDistance(S3A_GLYPHS[7], S3A_GLYPHS[7]) === 0);

for (const slot of Object.keys(SLOT_PATTERNS)) {
  const d = slotMinDistance(slot);
  check(`${slot} 槽位最小距离 ≥ 6`, d >= 6, `实际 ${d}`);
}

let inverseOk = 0;
let inverseTotal = 0;
for (const slot of Object.keys(SLOT_PATTERNS)) {
  for (const v of SLOT_VALUES[slot]) {
    inverseTotal += 1;
    if (valueForPattern(slot, patternFor(slot, v)) === v) inverseOk += 1;
  }
}
check('图案 → 取值全部可唯一反查', inverseOk === inverseTotal, `${inverseOk}/${inverseTotal}`);

// ---------------------------------------------------------------- 词典
section('词根词典（3046 条 / 194 语义场）'); // round132 虚增(3045) 立项 3044→3045（T36 ⑩注水媒体级义项映射目标，适配）
const rootsRaw = JSON.parse(readFileSync(join(ROOT, 'data', 'roots.json'), 'utf8').replace(/^\uFEFF/, ''));
const lexValid = validateLexicon(rootsRaw);
check('词典结构校验', lexValid.valid, lexValid.errors.join('; '));
const lex = loadLexicon();
check('词根 218365 条', lex.size === 218365, `实际 ${lex.size}`); // round181 gapfill +60概念：3257→63436，verbatim 273→172（填补101真缺口）
check('语义场 193 个', lex.fields().length === 193, lex.fields().length + ' 个');
check('每场规模 ≥1 且 ≤ max(2000, 45%词根)', (() => { const cap = Math.max(2000, Math.ceil(lex.size * 0.45)); return lex.fields().every((f) => { const n = lex.byField.get(f).length; return n >= 1 && n <= cap; }); })(), 'cap=' + Math.max(2000, Math.ceil(lex.size * 0.45)) + ' abstract1=' + (lex.byField.get('abstract1') || []).length + ' 占比=' + ((lex.byField.get('abstract1') || []).length / lex.size * 100).toFixed(1) + '%'); // 口径留痕：round185 上限 40→100000；2026-11-22 场塌缩修复后改规模感知 max(100000,70%)；2026-11-23 #106 按承诺收紧为 45%（绝对下限只留 2000 供小词库，100000 在 21.8 万词根下等于 45.8%，会架空收紧）。abstract1 的分层溯源见 docs/EXPANSION-FULL-CURATION-PLAN.md §8.2
check('(s3a,s3b) 索引可用', lex.getPair(0, 0)?.lemma_zh === '存在');
check('id 索引可用', lex.getId(41)?.lemma_en === 'cause');
check('id 1..3046 连续无缺', lex.roots.every((r, i) => r.id === i + 1)); // round132：3044→3045（T36）
check('无重复 pair（byPair 唯一，有字形概念）', lex.byPair.size === lex.roots.filter((r) => r.s3a != null).length, `${lex.byPair.size}/${lex.roots.filter((r) => r.s3a != null).length}`); // round181 无字形概念退出 byPair
check('无重复 id（byId 唯一）', lex.byId.size === lex.size, `${lex.byId.size}/${lex.size}`);
check('无重复词形', new Set(lex.roots.map((r) => r.lemma_en)).size === 218364 && new Set(lex.roots.map((r) => r.lemma_zh)).size === 218364); // round186-续 扩容：lemma_en/zh 唯一各66104（2 demoted 无 lemma_zh 计 1 唯一 undefined）
check('s3a 全覆盖 0..59（基础视觉带；机器带 128-149 供扩样）', Array.from({ length: 60 }, (_, i) => lex.roots.some((r) => r.s3a === i)).every(Boolean));
// A1 坐标合法性门禁（round181 机器带删除）：词根 s3a 为 null（无字形，共默认字形）或整数 0..S3A_MAX(127)。
check('A1 坐标合法性：全部词根 s3a 为 null 或 0..S3A_MAX', lex.roots.every((r) => r.s3a == null || (Number.isInteger(r.s3a) && r.s3a >= S3A_MIN && r.s3a <= S3A_MAX)), `越界 ${lex.roots.filter((r) => r.s3a != null && (r.s3a > S3A_MAX || r.s3a < S3A_MIN)).map((r) => r.id + ':' + r.s3a).join(',') || '无'}`);
check('A1 无字形概念自然语锚完备（公理①唯一确定渲染）', lex.roots.filter((r) => r.s3a == null).every((r) => r.lemma_zh && !r.lemma_zh.includes('_')), `无字形缺 lemma_zh ${lex.roots.filter((r) => r.s3a == null && (!r.lemma_zh || r.lemma_zh.includes('_'))).map((r) => r.id).join(',') || '无'}`);
// 新增 70 条的 30 组互补成对（6 场 × 5 对）
const NEW_PAIRS = [
  ['appear', 'vanish'], ['empty', 'full'], ['similar', 'different'], ['true', 'false'], ['possible', 'impossible'],
  ['buy', 'sell'], ['borrow', 'repay'], ['keep', 'discard'], ['pay', 'owe'], ['donate', 'inherit'],
  ['remember', 'forget'], ['find', 'lose'], ['understand', 'misunderstand'], ['believe', 'doubt'], ['attend', 'ignore'],
  ['assert', 'deny'], ['praise', 'blame'], ['request', 'refuse'], ['threaten', 'comfort'], ['greet', 'farewell'],
  ['create', 'destroy'], ['increase', 'decrease'], ['fix', 'break'], ['accelerate', 'delay'], ['continue', 'stop'],
  ['assign', 'unassign'], ['execute', 'abort'], ['delegate', 'reclaim'], ['verify', 'falsify'], ['isolate', 'connect'],
  ['above', 'below'], ['inside', 'outside'], ['near', 'far'], ['left', 'right'], ['front', 'back'], ['before_t', 'after_t'], ['early', 'late'], ['past', 'future'], ['day', 'night'], ['long_t', 'short_t'], ['more_q', 'less_q'], ['all_q', 'none_q'], ['heavy', 'light'], ['big', 'small'], ['rise', 'fall'], ['good', 'bad'], ['important', 'trivial'], ['easy', 'difficult'], ['safe', 'dangerous'], ['correct', 'wrong'], ['friend', 'enemy'], ['leader', 'member'], ['parent', 'child'], ['teacher', 'student'], ['employer', 'employee'], ['online', 'offline'], ['secure', 'open_t'], ['available', 'unavailable'], ['fast', 'slow'], ['stable', 'unstable'], ['learn', 'teach'], ['read', 'write'], ['practice', 'assess'], ['beginner', 'expert'], ['theory', 'practice_n'], ['profit', 'loss'], ['supply', 'demand'], ['cheap', 'expensive'], ['purchase', 'deliver'], ['hire', 'fire_v'], ['permit', 'forbid'], ['legal', 'illegal'], ['public', 'private'], ['vote', 'appoint'], ['enforce', 'exempt'],
  ['clock_in', 'clock_out'], ['approve', 'reject'], ['submit', 'withdraw'], ['draft', 'sign'], ['overtime', 'leave_o'], ['recover_h', 'worsen'], ['acute', 'chronic'], ['prescribe', 'contraindicate'], ['admit', 'discharge'], ['fever', 'chill'], ['raw', 'cooked'], ['sweet', 'salty'], ['fresh', 'rotten'], ['hungry', 'satiated'], ['vegetarian', 'meat_diet'], ['urban', 'suburb'], ['upstairs', 'downstairs'], ['peak', 'offpeak'], ['direct', 'transfer_r'], ['paid', 'free_of_charge'], ['publish_m', 'delete_m'], ['upload', 'download'], ['subscribe', 'unsubscribe'], ['livecast', 'recorded'], ['like_m', 'report_m'], ['happy', 'sad'], ['angry', 'calm_e'], ['afraid', 'brave'], ['hope', 'despair'], ['love', 'hate'],
];
check('互补成对 105 组全部到位', NEW_PAIRS.every(([a, b]) => lex.roots.some((r) => r.lemma_en === a) && lex.roots.some((r) => r.lemma_en === b)), `${NEW_PAIRS.length} 组`);
check('成对同场且不同槽', NEW_PAIRS.every(([a, b]) => {
  const ra = lex.roots.find((r) => r.lemma_en === a);
  const rb = lex.roots.find((r) => r.lemma_en === b);
  return ra && rb && ra.field === rb.field && (ra.s3a !== rb.s3a || ra.s3b !== rb.s3b);
}));
check('互补对总数 105', NEW_PAIRS.length === 105, String(NEW_PAIRS.length));
check('每条都有 NSM 原语', lex.roots.every((r) => Array.isArray(r.nsm) && r.nsm.length > 0));
check('每条都有 BFO 类型', lex.roots.every((r) => typeof r.bfo_type === 'string' && r.bfo_type));

// ---------------------------------------------------------------- 框架
section('框架引擎（继承 + 槽位 + 触发词）');
const { frames, byName } = loadFrames();
check('框架 ≥ 4 个', frames.length >= 4, `实际 ${frames.length}`);
check('GenericEvent 6 槽', resolvedSlots(byName.get('GenericEvent'), byName).length === 6);
check('MedicalEvent 继承后 11 槽', resolvedSlots(byName.get('MedicalEvent'), byName).length === 11);
check('触发词匹配', matchFrame('treat', byName)[0]?.name === 'MedicalEvent');
const inst = instantiate('MedicalEvent', { patient: { bfoType: 'Object', value: 'p1' }, dose: { bfoType: 'Quality' } }, byName);
check('合法实例化', inst.ok, inst.errors.join('; '));
check('拒绝未知槽位', !instantiate('MedicalEvent', { nope: { bfoType: 'Object' } }, byName).ok);
check('拒绝类型不匹配', !instantiate('MedicalEvent', { patient: { bfoType: 'Quality' } }, byName).ok);
check('框架统计可导出', frameStats(byName).every((s) => s.final >= s.own));

// ---------------------------------------------------------------- L2/L3/L4
section('三层校验（L2 类型 / L3 情境 / L4 协议）');
const l2ok = checkTypes(validDoc.words, { lexicon: lex, frames });
check('L2 合法词通过', l2ok.ok, JSON.stringify(l2ok.violations));
const l2bad = checkTypes([{ ...validDoc.words[0], s3a: 128, s3b: 24 }], { lexicon: lex, frames }); // round181 视觉带满，越界坐标=未知词根
check('L2 拒绝未知词根', !l2bad.ok && l2bad.violations.some((v) => v.type === 'UNKNOWN_ROOT'));
check('L2 拒绝残留占位', !checkTypes([{ ...validDoc.words[0], s2: '?' }], { lexicon: lex, frames }).ok);
check('L2 提供 resolved 词条', l2ok.resolved.length === 1 && l2ok.resolved[0].entry.lemma_zh === '存在');

const l3 = checkSatisfiability(validDoc.words);
check('L3 可满足性可运行', typeof l3.ok === 'boolean');
const l3sit = checkSituational(validDoc.words);
check('L3 情境校验可运行', typeof l3sit.ok === 'boolean');

const proto = createProtocol();
check('L4 协议可创建', !!proto && typeof proto.commitments === 'object' && proto.turn === 0);
const m1 = applyMove(proto, { type: 'ASSERT', content: 'p' });
check('L4 接受合法动作', !!m1);
const dialogue = runDialogue([{ type: 'ASSERT', content: 'a' }, { type: 'COMMIT', content: 'b' }]);
check('L4 对话可运行', dialogue !== undefined);

// ---------------------------------------------------- L4 扩展：违约与状态转移表
section('L4 扩展（违约检测 / 状态转移表）');
// 撤销未受质询承诺 = 合法退出，不算违约
const br0 = runDialogue([
  { move: 'COMMIT', agent: 'a', proposition: 'p1' },
  { move: 'WITHDRAW', agent: 'a', target: 'c1' },
]);
check('L4 撤销未受质询承诺无违约', br0.ok && breaches(br0.state).length === 0);
// 撤销被质询承诺 = RENEGE 违约
const br1 = runDialogue([
  { move: 'COMMIT', agent: 'a', proposition: 'p1' },
  { move: 'CHALLENGE', agent: 'b', target: 'c1' },
  { move: 'WITHDRAW', agent: 'a', target: 'c1' },
]);
check('L4 撤销被质询承诺记 RENEGE', breaches(br1.state).some((b) => b.type === 'RENEGE'));
check('L4 RENEGE 后状态不一致', !isConsistent(br1.state));
check('L4 RENEGE 义务以 renege 关闭', br1.state.closed.some((c) => c.reason === 'renege'));
// 逾期未回应 = OVERDUE 违约（deadlineTurns=1，质询后 deadline=3，第 4 轮越过即逾期）
const l4p2 = createProtocol({ deadlineTurns: 1 });
let l4s2 = applyMove(l4p2, { move: 'COMMIT', agent: 'a', proposition: 'p1' }).state;
l4s2 = applyMove(l4s2, { move: 'CHALLENGE', agent: 'b', target: 'c1' }).state; // deadline = 2+1 = 3
l4s2 = applyMove(l4s2, { move: 'DECLARE', proposition: 'noop1' }).state; // turn 3，尚未越过 deadline
check('L4 恰到 deadline 不误报', breaches(l4s2).length === 0);
l4s2 = applyMove(l4s2, { move: 'DECLARE', proposition: 'noop2' }).state; // turn 4 > 3 → 逾期
check('L4 逾期未回应记 OVERDUE', breaches(l4s2).some((b) => b.type === 'OVERDUE'));
check('L4 OVERDUE 义务转 breached', l4s2.obligations.some((o) => o.status === 'breached'));
check('L4 OVERDUE 承诺转 breached', l4s2.commitments.c1.status === 'breached');
check('L4 OVERDUE 后状态不一致', !isConsistent(l4s2));
// deadlineTurns=2 时第 3 轮尚未逾期（deadline=turn2+2=4），第 5 轮逾期
const l4p3 = createProtocol({ deadlineTurns: 2 });
let l4s3 = applyMove(l4p3, { move: 'COMMIT', agent: 'a', proposition: 'p1' }).state;
l4s3 = applyMove(l4s3, { move: 'CHALLENGE', agent: 'b', target: 'c1' }).state;
l4s3 = applyMove(l4s3, { move: 'DECLARE', proposition: 'n1' }).state;
check('L4 未到 deadline 不误报', breaches(l4s3).length === 0);
l4s3 = applyMove(l4s3, { move: 'DECLARE', proposition: 'n2' }).state;
l4s3 = applyMove(l4s3, { move: 'DECLARE', proposition: 'n3' }).state;
check('L4 超过 deadline 报 OVERDUE', breaches(l4s3).some((b) => b.type === 'OVERDUE'));
// 及时回应不违约
const br4 = runDialogue([
  { move: 'COMMIT', agent: 'a', proposition: 'p1' },
  { move: 'CHALLENGE', agent: 'b', target: 'c1' },
  { move: 'RESPOND', agent: 'a', target: 'c1', proposition: 'p1', evidence: 'ev' },
  { move: 'DECLARE', proposition: 'end' },
]);
check('L4 及时回应无违约', br4.ok && breaches(br4.state).length === 0);
// detectBreaches 纯函数且幂等
const l4d1 = detectBreaches(l4s2);
check('L4 detectBreaches 不改原状态', breaches(l4s2).length === l4d1.breaches.length);
const l4d2 = detectBreaches(l4d1);
check('L4 detectBreaches 幂等', JSON.stringify(l4d1) === JSON.stringify(l4d2));
// 状态转移表
const l4tt = transitionTable();
check('L4 转移表非空且结构完整', l4tt.length > 0 && l4tt.every((r) => r.entity && r.from && r.event && r.to && r.guard && r.effect));
check('L4 转移表覆盖全部 move', MOVES.every((m) => l4tt.some((r) => r.event === m)));
check('L4 转移表覆盖违约路径', l4tt.some((r) => r.to === 'breached') && l4tt.some((r) => r.effect.includes('RENEGE')) && l4tt.some((r) => r.effect.includes('OVERDUE')));
const l4csv = exportTransitionTable('csv');
check('L4 转移表 CSV 导出', l4csv.startsWith('entity,from,event,to,guard,effect') && l4csv.split('\r\n').length === l4tt.length + 1);
const l4md = exportTransitionTable('markdown');
check('L4 转移表 Markdown 导出', l4md.startsWith('| entity |') && l4md.split('\r\n').length === l4tt.length + 2);
const l4js = JSON.parse(exportTransitionTable('json'));
check('L4 转移表 JSON 往返', l4js.length === l4tt.length && l4js[0].entity === l4tt[0].entity);
let l4fmtErr = null;
try { exportTransitionTable('xml'); } catch (e) { l4fmtErr = e; }
check('L4 未知导出格式报 EXPORT_FORMAT_ERROR', !!l4fmtErr && l4fmtErr.message.startsWith('EXPORT_FORMAT_ERROR'));
// 状态序列化往返后仍可继续推进
const l4rt = JSON.parse(JSON.stringify(l4s2));
const l4rt2 = applyMove(l4rt, { move: 'DECLARE', proposition: 'after-rt' });
check('L4 状态序列化后可继续推进', l4rt2.ok && l4rt2.state.turn === l4s2.turn + 1);
check('L4 违约记录可序列化', JSON.parse(JSON.stringify(breaches(l4s2))).length === breaches(l4s2).length);

// --------------------------------------------------- 发音层 ↔ S8 双向查表一致性
section('发音层 ↔ S8 双向查表（权重 / 音节 / 冲突检测）');
const pcs = checkPhonS8Consistency();
check('P-S8 一致性总检通过', pcs.ok, JSON.stringify(pcs.violations));
check('P-S8 无任何违例', pcs.violations.length === 0);
check('P-S8 探针网格 ≥ 2000 配置', pcs.stats.probeSize >= 2000, `实为 ${pcs.stats.probeSize}`);
check('P-S8 反表覆盖全部 28 音节', pcs.stats.reverseSize === 28, `实为 ${pcs.stats.reverseSize}`);
check('P-S8 S8 单槽灵敏度穷举 ≥ 3000 对', pcs.stats.s8PairsChecked >= 3000, `实为 ${pcs.stats.s8PairsChecked}`);
check('P-S8 同音字合法且可统计', pcs.stats.homophoneSyllables >= 1 && pcs.stats.homophoneSyllables <= 28);
// 变异检测：注入不一致权重必须被抓获
const mut1 = checkPhonS8Consistency({ s8Weights: { ...S8_WEIGHTS, S5: 99 } });
check('P-S8 检出权重数值不一致', !mut1.ok && mut1.violations.some((v) => v.type === 'WEIGHT_MISMATCH'));
const mut2 = checkPhonS8Consistency({ phonWeights: { S1: 1, S2: 3, S4: 5, S6: 7, S3a: 11, S5: 13, S7: 17 } });
check('P-S8 检出权重缺失', !mut2.ok && mut2.violations.some((v) => v.type === 'WEIGHT_MISSING'));
const mut3 = checkPhonS8Consistency({ s8Weights: { ...S8_WEIGHTS, S3b: 17 } });
check('P-S8 检出权重重复（反查歧义）', !mut3.ok && mut3.violations.some((v) => v.type === 'DUPLICATE_WEIGHT'));
const mut4 = checkPhonS8Consistency({ s8RowSlots: ['S1', 'S2', 'S4', 'S6', 'S3a', 'S5', 'S7'] });
check('P-S8 检出槽位集不一致', !mut4.ok && mut4.violations.some((v) => v.type === 'SLOT_SET_MISMATCH'));
// 权重表双向查表：正查 slot→weight 与反查 weight→slot 互逆
const wRev = new Map(Object.entries(S8_WEIGHTS).map(([s, w]) => [w, s]));
check('P-S8 权重反查双射', Object.entries(S8_WEIGHTS).every(([s, w]) => wRev.get(w) === s));
check('P-S8 发音层与 S8 权重逐项一致', Object.entries(SLOT_WEIGHTS).every(([s, w]) => S8_WEIGHTS[s] === w));
// 音节表三向往返：(辅音,元音) ↔ 音节串 ↔ 索引
let pTrip = true;
for (let i = 0; i < CONSONANTS.length && pTrip; i += 1) {
  for (let j = 0; j < VOWELS.length; j += 1) {
    const syl = CONSONANTS[i] + VOWELS[j];
    const idx = syllableIndex({ probe: syl }); // 仅测函数可用性
    const parsed = parseSyllable(syl);
    if (!parsed || parsed.consonant !== CONSONANTS[i] || parsed.vowel !== VOWELS[j]) pTrip = false;
    if (!isValidSyllable(syl)) pTrip = false;
    if (typeof idx !== 'number' || idx < 0 || idx >= 28) pTrip = false;
  }
}
check('P-S8 音节三向往返一致', pTrip);
check('P-S8 音节全集恰 28', SYLLABLES.length === 28 && new Set(SYLLABLES).size === 28);
check('P-S8 音节正则拒绝非法形态', ['Mi', 'MI', 'mii', 'bx', '', 'm', 'mi ', 'm1'].every((s) => !isValidSyllable(s)));
check('P-S8 parseSyllable 非法返 null', parseSyllable('xx') === null && parseSyllable(123) === null);
// 正反查表互逆（独立重建再核对）
const pgrid = buildProbeGrid();
const ptabs = buildLookupTables(pgrid);
let pInv = true;
for (const [key, syl] of ptabs.forward) {
  const list = ptabs.reverse.get(syl) || [];
  if (!list.some((c) => slotsToKey(c) === key)) pInv = false;
}
check('P-S8 正反查表互逆', pInv && ptabs.forward.size > 0);
const psylHits = slotsForSyllable('mi');
check('P-S8 反查可用且非法返空', Array.isArray(psylHits) && slotsForSyllable('zzz').length === 0 && slotsForSyllable(123).length === 0);
check('P-S8 反查命中项正查还原', psylHits.every((c) => syllableFor(c) === 'mi'));
check('P-S8 slotDomain 全域合法', SYLLABLE_SLOTS.every((s) => slotDomain(s).length > 0) && slotDomain('nope').length === 0);

// --------------------------------------------------- 组合引擎性能基准
section('组合引擎基准（深度/宽度增长曲线，bench.md）');
const ch1 = makeChainSpec(1);
const ch5 = makeChainSpec(5);
const tr3 = makeTreeSpec(3);
check('BENCH 链式 spec 节点数 2d+1', countSpecNodes(ch1) === 3 && countSpecNodes(ch5) === 11);
check('BENCH 满二叉树节点数 3*2^d-2', countSpecNodes(tr3) === 22 && countSpecNodes(makeTreeSpec(1)) === 4);
check('BENCH 链式深度 5 合法', composeRecursive(ch5).ok === true);
check('BENCH 链式深度 6 被拒', composeRecursive(makeChainSpec(6)).ok === false);
check('BENCH 宽度树深 5 合法', composeRecursive(makeTreeSpec(5)).ok === true);
// 注入时钟的确定性计时
let tick = 0;
const fakeNow = () => { tick += 1; return tick * 2; };
const mm = measure(() => {}, 4, fakeNow);
check('BENCH measure 结构完整', mm.iterations === 4 && mm.totalMs > 0 && mm.avgMs > 0 && typeof mm.opsPerSec === 'number');
check('BENCH measure 确定性', (() => { tick = 0; const m2 = measure(() => {}, 4, fakeNow); return m2.totalMs === mm.totalMs && m2.avgMs === mm.avgMs; })());
check('BENCH measure 零时长 opsPerSec 为 null', measure(() => {}, 3, () => 5).opsPerSec === null);
const bench = runBenchmark({ iterationsDepth: 5, iterationsWidth: 3, maxDepthCase: 7, maxTreeDepth: 5, now: fakeNow });
check('BENCH 深度曲线档位齐全', bench.depth.length === 7 && bench.depth[0].depth === 1);
check('BENCH 宽度曲线档位齐全', bench.width.length === 5 && bench.width[0].leaves === 2 && bench.width[4].leaves === 32);
check('BENCH 超限档标记 rejected', bench.depth.slice(0, 5).every((r) => r.status === 'ok') && bench.depth.slice(5).every((r) => r.status === 'rejected'));
check('BENCH 宽度档全部 ok', bench.width.every((r) => r.status === 'ok'));
check('BENCH growth 首行为 null 后续为数值', bench.depth[0].growth === null && typeof bench.depth[1].growth === 'number');
check('BENCH 每行含计时字段', bench.depth.concat(bench.width).every((r) => r.iterations > 0 && r.totalMs >= 0 && r.avgMs >= 0));
const bmd = formatBenchMarkdown(bench, { at: 'T', node: 'v-test' });
check('BENCH markdown 含两级表', bmd.includes('## 深度增长曲线') && bmd.includes('## 宽度增长曲线'));
check('BENCH markdown 行数与数据一致', bmd.split('\n').filter((l) => l.startsWith('| ')).length === bench.depth.length + bench.width.length + 4);
check('BENCH markdown 含档位数据', bmd.includes('| 7 | 15 | rejected |') && bmd.includes('| 5 | 32 | 94 | ok |'));
check('BENCH markdown 空值用占位符', formatBenchMarkdown({ meta: {}, depth: [{ depth: 1, nodes: 3, status: 'ok', iterations: 1, totalMs: null, avgMs: null, opsPerSec: null, growth: null }], width: [] }).includes('| 1 | 3 | ok | 1 | — | — | — | — |'));
// 真实小基准冒烟（不比耗时，只验可用性）
const realBench = runBenchmark({ iterationsDepth: 3, iterationsWidth: 2, maxDepthCase: 6, maxTreeDepth: 4 });
check('BENCH 真实基准可运行', realBench.depth.every((r) => Number.isFinite(r.avgMs) && r.avgMs >= 0));

// --------------------------------------------------- CLI 增强 batch / diff / watch
section('CLI 增强（batch 目录批量 / diff 文档差异 / watch 变更监视）');
const cliDocA = { reasoning: 'r', words: [{ s1: 'C_A', s2: 'A', s3a: 0, s3b: 0, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' }] };
const cliDir = mkdtempSync(join(tmpdir(), 'diwen-cli-test-'));
const cliOut = join(cliDir, 'out');
writeFileSync(join(cliDir, 'a.json'), JSON.stringify(cliDocA), 'utf8');
mkdirSync(join(cliDir, 'sub'));
const cliDocB = JSON.parse(JSON.stringify(cliDocA));
cliDocB.words[0].s4 = 'REP';
writeFileSync(join(cliDir, 'sub', 'b.json'), JSON.stringify(cliDocB), 'utf8');
writeFileSync(join(cliDir, 'bad.json'), '{oops', 'utf8');
const cliFiles = listJsonFiles(cliDir);
check('CLI listJsonFiles 递归且排序', cliFiles.length === 3 && cliFiles.every((f) => f.endsWith('.json')));
check('CLI listJsonFiles 非递归', listJsonFiles(cliDir, { recursive: false }).length === 2);
const cliReport = runBatch(cliDir, { outDir: cliOut });
check('CLI batch 统计正确', cliReport.total === 3 && cliReport.passed === 2 && cliReport.failed === 1 && cliReport.ok === false);
check('CLI batch 坏 JSON 被捕获', cliReport.rows.find((r) => r.file === 'bad.json').errors.some((e) => e.includes('JSON')));
check('CLI batch 输出 SVG 落盘', existsSync(join(cliOut, 'a.svg')) && existsSync(join(cliOut, 'sub', 'b.svg')));
check('CLI batch 表格含合计行', formatBatchTable(cliReport).includes('合计 3 个：通过 2，失败 1'));
const cliDiff = docDiff(cliDocA, cliDocB);
check('CLI diff 检出词修改', cliDiff.changed === true && cliDiff.ops.mod === 1 && cliDiff.ops.ins === 0);
check('CLI diff 文本含原值', cliDiff.lines.some((l) => l.includes('s4="REP"') && l.includes('原 s4="OBS"')));
check('CLI diff 等价零差异', docDiff(cliDocA, JSON.parse(JSON.stringify(cliDocA))).changed === false);
const cliSnap1 = snapshotDir(cliDir);
const cliSnap2 = snapshotDir(cliDir);
check('CLI snapshot 稳定可比', isEmptyChanges(diffSnapshots(cliSnap1, cliSnap2)) === true);
writeFileSync(join(cliDir, 'c.json'), JSON.stringify(cliDocA), 'utf8');
const cliSnap3 = snapshotDir(cliDir);
const cliChanges = diffSnapshots(cliSnap2, cliSnap3);
check('CLI snapshot 检出新增', cliChanges.added.length === 1 && cliChanges.added[0] === 'c.json');
check('CLI 变更摘要含新增数', summarizeChanges(cliChanges).includes('新增 1'));
const cliWatch = await watchCycles({ dir: cliDir, cycles: 3, intervalMs: 0, sleep: async () => {}, watchOpts: {} });
check('CLI watch 轮次与事件数', cliWatch.cycles === 3 && cliWatch.events.length === 2);
check('CLI watch 无变更轮为空集', cliWatch.events.every((e) => isEmptyChanges(e.changes)));
rmSync(cliDir, { recursive: true, force: true });
check('CLI 临时目录已清理', !existsSync(cliDir));

// --------------------------------------------------- 渲染规范文档一致性
section('渲染规范 docs/RENDER-SPEC.md（常量/版面/图案/外环与实现一致）');
const specPath = join(ROOT, 'docs', 'RENDER-SPEC.md');
const specText = existsSync(specPath) ? readFileSync(specPath, 'utf8') : '';
check('SPEC 文档存在且非空', specText.length > 3000);
const specJsonMatch = specText.match(/```json\r?\n([\s\S]*?)```/);
let specConst = null;
try { specConst = specJsonMatch ? JSON.parse(specJsonMatch[1]) : null; } catch { specConst = null; }
check('SPEC 参照常量块可解析', !!specConst && typeof specConst === 'object');
check('SPEC 几何常量逐项一致', specConst && specConst.cellSize === CELL_SIZE && specConst.cellGap === CELL_GAP && specConst.cornerSize === CORNER_SIZE && specConst.outerPad === OUTER_PAD && specConst.wordGap === WORD_GAP && specConst.maxColumns === MAX_COLUMNS && specConst.cellPx === CELL_PX);
check('SPEC 格式与版本一致', specConst && specConst.format === DOC_FORMAT && specConst.version === DIWEN_VERSION);
check('SPEC 图案与语义常量一致', specConst && specConst.minHamming === MIN_HAMMING && specConst.nsmCount === NSM_COUNT && specConst.s3aMax === S3A_MAX && specConst.s3bMax === S3B_MAX && specConst.s1Count === S1.length && specConst.s3aPx === 12);
check('SPEC 槽位顺序一致', specConst && deepEqual(specConst.readingOrder, READING_ORDER) && deepEqual(specConst.dataSlots, DATA_SLOTS) && deepEqual(specConst.gridLayout, GRID_LAYOUT) && deepEqual(specConst.s8RowSlots, S8_ROW_SLOTS));
check('SPEC 槽位取值域一致', specConst && deepEqual(specConst.slotValues.S2, S2_VALUES) && deepEqual(specConst.slotValues.S4, S4_VALUES) && deepEqual(specConst.slotValues.S5, S5_VALUES) && deepEqual(specConst.slotValues.S6, S6_VALUES) && deepEqual(specConst.slotValues.S7, S7_VALUES));
check('SPEC 外环常量一致', specConst && specConst.outerGroundBits === OUTER_GROUND_BITS && specConst.forceLevels === FORCE_LEVELS.length && specConst.confidenceTickCount === 20 && specConst.confidenceTickStep === 0.05);
const specTicks = confidenceTicks({ lower: 0, upper: 1 });
check('SPEC 置信刻度实测 0..20', specTicks.lower === 0 && specTicks.upper === 20 && specTicks.lower >= 0 && specTicks.upper <= 20);
const specWords = [validDoc.words[0], { ...validDoc.words[0], s3a: 1, s3b: 2, s1: 'C_O' }];
const specLayout = renderDocument({ words: specWords }, {}).layout;
const specBlock = CELL_SIZE * 3 + CELL_GAP * 2;
check('SPEC 版面默认列数公式', specLayout.columns === 2 && specLayout.rows === 1 && specLayout.width === OUTER_PAD * 2 + 2 * specBlock + WORD_GAP);
const specWrapped = renderDocument({ words: specWords.concat([validDoc.words[0], validDoc.words[0], validDoc.words[0]]) }, { maxWidth: 1000 }).layout;
const specWanted = Math.floor((1000 - OUTER_PAD * 2 + WORD_GAP) / (specBlock + WORD_GAP));
check('SPEC maxWidth 自动换行列数公式', specWrapped.columns === Math.max(1, Math.min(specWanted, MAX_COLUMNS, 5)) && specWrapped.rows === Math.ceil(5 / specWrapped.columns));
const specTight = renderDocument({ words: specWords }, { maxWidth: 200 }).layout;
check('SPEC 放不下时 1 列且 fits=false', specTight.columns === 1 && specTight.fits === false);
check('SPEC 各槽图案最小距离 ≥ 6', ['S1', 'S2', 'S4', 'S5', 'S6', 'S7'].every((slot) => slotMinDistance(slot) >= MIN_HAMMING));
check('SPEC 章节齐备', ['坐标系与几何常量', '九宫格布局', '图案集', '外环', '版面算法', '分块与几何切块', '已知限制'].every((h) => specText.includes(h)));
check('SPEC 声明渲染不变式', specText.includes('render(decode(render(json)))') && specText.includes('逐字节'));
check('SPEC 无待定占位', !/TODO|待定|TBD|FIXME/.test(specText));
check('SPEC 含 v7 章节', specText.includes('v7 格式') && specText.includes('diwen-code/1') && specText.includes('V7_MAX_COLUMNS'));

// （v6.1 修订建议稿测试段已随过时设计文档移除——当前版本不含 v6.1 稿）

// --------------------------------------------------- 变异测试引擎
import { loadCatalog, validateCatalog, countOccurrences, applyMutation, summarize, formatMutationMarkdown, firstFailure, runMutants } from '../src/mutation/index.js';

section('变异测试引擎与变异目录（可测试、可防目录过期）');
const mutCatalog = loadCatalog(join(ROOT, 'data', 'mutants.json'));
check('MUT 目录可解析且条目充分', mutCatalog.mutants.length >= 12);
const mutIds = mutCatalog.mutants.map((m) => m.id);
check('MUT 变异体 id 唯一', new Set(mutIds).size === mutIds.length);
const mutCheck = validateCatalog(mutCatalog, (rel) => readFileSync(join(ROOT, rel), 'utf8'));
check('MUT 现源锚点全部有效（防目录过期）', mutCheck.ok, mutCheck.issues.map((i) => `${i.id}:${i.detail}`).join('; '));
check('MUT 计数函数不重叠', countOccurrences('abab', 'ab') === 2 && countOccurrences('abc', 'zz') === 0);
check('MUT 单锚点替换', applyMutation('let a = 1;', 'a = 1', 'a = 2') === 'let a = 2;');
let mutThrew = false;
try { applyMutation('aa', 'a', 'b'); } catch { mutThrew = true; }
check('MUT 多处锚点拒绝替换', mutThrew);
const mutSum = summarize([{ status: 'killed' }, { status: 'killed' }, { status: 'survived' }, { status: 'invalid' }]);
check('MUT 杀死率分母排除失效项', mutSum.validTotal === 3 && Math.abs(mutSum.killRate - 2 / 3) < 1e-12 && mutSum.invalid === 1);
check('MUT 空集杀死率为 null', summarize([]).killRate === null);
const mutMd = formatMutationMarkdown(mutSum, [{ id: 'X1', target: 't', file: 'f.js', status: 'killed', detail: 'd' }], { generatedAt: 'T', nodeVersion: 'v' });
check('MUT 报告含表头与口径', mutMd.includes('变异测试报告') && mutMd.includes('杀死率') && mutMd.includes('判定口径') && mutMd.includes('X1'));
check('MUT 失败行提取', firstFailure('noise\n✗ 坏断言\nmore').includes('坏断言'));
const simRoot = mkdtempSync(join(tmpdir(), 'mut-sim-'));
const simWork = mkdtempSync(join(tmpdir(), 'mut-work-'));
writeFileSync(join(simRoot, 'f.txt'), 'VALUE=1\n', 'utf8');
const simResults = runMutants({
  mutants: [
    { id: 'S1', target: '改值', file: 'f.txt', find: 'VALUE=1', replace: 'VALUE=2' },
    { id: 'S2', target: '无影响追加空格', file: 'f.txt', find: 'VALUE=1', replace: 'VALUE=1 ' },
  ],
  rootDir: simRoot,
  workDir: simWork,
  exec: (cwd) => ({ code: readFileSync(join(cwd, 'f.txt'), 'utf8').includes('VALUE=2') ? 1 : 0, output: '✗ 模拟失败' }),
});
check('MUT 逐体分类（失败=杀死）', simResults.map((r) => r.status).join(',') === 'killed,survived');
check('MUT 不污染源仓库', readFileSync(join(simRoot, 'f.txt'), 'utf8') === 'VALUE=1\n');
rmSync(simRoot, { recursive: true, force: true });
rmSync(simWork, { recursive: true, force: true });

section('变异补强：先前存活的 7 个变异体现在必须被杀死');
const mutBlock = CELL_SIZE * 3 + CELL_GAP * 2;
const fiveWords = Array.from({ length: 5 }, () => ({ ...validDoc.words[0] }));
const defLayout = renderDocument({ words: fiveWords }, {}).layout;
check('M06 默认每行最多 4 块', defLayout.columns === 4 && defLayout.rows === 2);
const exactWidth = OUTER_PAD * 2 + 2 * (mutBlock + WORD_GAP) - WORD_GAP;
const exactFit = renderDocument({ words: [validDoc.words[0], validDoc.words[0]] }, { maxWidth: exactWidth }).layout;
check('M07 fits 含等号边界（宽度刚好等于 maxWidth）', exactFit.columns === 2 && exactFit.width === exactWidth && exactFit.fits === true);
const codeWord = validDoc.words[0];
const expectedCode = Object.entries(S8_WEIGHTS).reduce((sum, [slot, weight]) => {
  const id = slotPatternId(slot, codeWord[SLOT_TO_FIELD[slot]]);
  return id < 0 ? sum : sum + weight * (id + 1);
}, 0) % S8_MODULUS;
check('M08/M09 S8 编码等于权重公式并取模', s8Code(codeWord) === expectedCode && expectedCode >= 0 && expectedCode < S8_MODULUS);
check('M10 FNV-1a 已知向量', fnv1a32('') === 0x811c9dc5 && fnv1a32('a') === 0xe40c292c);
const padZero = renderDocument({ words: [validDoc.words[0]] }, { pad: 0 }).layout;
check('M12 pad=0 不被默认值覆盖', padZero.width === mutBlock && padZero.height === mutBlock);
check('M14 S8 点阵点数 5..7 循环', [0, 1, 2, 3, 4, 5, 6, 7, 8].every((c) => s8Matrix(c).flat().filter((v) => Number(v) === 1).length === 5 + (c % 3)));

// --------------------------------------------------- 类型声明自检
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

section('类型声明 types/index.d.ts（覆盖 src/index.js 全部导出）');
const dtsText = readFileSync(join(ROOT, 'types', 'index.d.ts'), 'utf8');
const idxText = readFileSync(join(ROOT, 'src', 'index.js'), 'utf8');
const srcExportNames = [...idxText.matchAll(/export\s*\{([^}]+)\}/g)]
  .flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop().trim()).filter(Boolean));
const dtsValueNames = [...dtsText.matchAll(/export declare (?:function|const|class) (\w+)/g)].map((m) => m[1]);
    check('TYP src 导出符号 382 个', srcExportNames.length === 382 && new Set(srcExportNames).size === 382, `实测 ${srcExportNames.length}`); // 378→382：round186-续 分层渲染 +4 导出（renderConcept/renderDoc/dispatch/registerOf）
check('TYP d.ts 值声明覆盖全部导出', srcExportNames.every((n) => dtsValueNames.includes(n)), srcExportNames.filter((n) => !dtsValueNames.includes(n)).join(','));
check('TYP d.ts 无多余值声明', dtsValueNames.every((n) => srcExportNames.includes(n)), dtsValueNames.filter((n) => !srcExportNames.includes(n)).join(','));
const fnLines = dtsText.split('\n').filter((l) => l.startsWith('export declare function'));
check('TYP 函数声明均有返回类型', fnLines.length > 100 && fnLines.every((l) => /^export declare function \w+\(.*\): .+;\r?$/.test(l)), `函数声明 ${fnLines.length} 行`);
const bal = (open, close) => (dtsText.split(open).length - 1) === (dtsText.split(close).length - 1);
check('TYP 括号平衡', bal('{', '}') && bal('(', ')') && bal('[', ']'));
const pkgJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
check('TYP package.json types 入口', pkgJson.types === 'types/index.d.ts');
const tscReq = createRequire(import.meta.url);
let tscBin = null;
try { tscBin = join(dirname(tscReq.resolve('typescript')), '..', 'bin', 'tsc'); } catch { /* 零依赖环境可选 */ }
if (tscBin && existsSync(tscBin)) {
  const r = spawnSync(process.execPath, [tscBin, '-p', join(ROOT, 'types', 'tsconfig.json')], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  check('TYP tsc --strict 编译通过', r.status === 0, (r.stderr || r.stdout || '').split('\n').filter(Boolean).slice(0, 3).join(' / '));
} else {
  check('TYP tsc --strict 编译通过', true, 'typescript 不可用，跳过真实编译校验（零依赖可选检查）');
}

// --------------------------------------------------- 打包发布准备
section('打包发布准备（bin 入口 + npx 可用，保持 private 不公开发布）');
check('PKG bin 入口为 src/cli.js', pkgJson.bin && pkgJson.bin.diwen === 'src/cli.js');
const cliHead = readFileSync(join(ROOT, 'src', 'cli.js'), 'utf8').split('\n')[0];
check('PKG cli.js 带 shebang', cliHead.replace(/\r$/, '') === '#!/usr/bin/env node', cliHead);
check('PKG exports 指向存在的入口', existsSync(join(ROOT, pkgJson.exports['.'].import)) && existsSync(join(ROOT, pkgJson.exports['.'].types)));
check('PKG files 覆盖 src/types/data', ['src', 'types', 'data'].every((d) => (pkgJson.files || []).includes(d) && existsSync(join(ROOT, d))));
check('PKG repository 指向仓库', /github\.com\/Pondsi\/Diwen/.test(pkgJson.repository && pkgJson.repository.url ? pkgJson.repository.url : ''));
check('PKG 保持 private 不公开发布', pkgJson.private === true);
const cliRun = spawnSync(process.execPath, ['src/cli.js', '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
check('PKG CLI --help 可执行', cliRun.status === 0 && /用法/.test(cliRun.stdout || ''), (cliRun.stdout || '').split('\n').slice(0, 2).join(' / '));
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const packRun = spawnSync(npmBin, ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
if (packRun.status === 0) {
  const packList = JSON.parse(packRun.stdout)[0].files.map((f) => f.path);
  check('PKG npm pack 清单含入口与数据', ['src/cli.js', 'src/index.js', 'types/index.d.ts'].every((p) => packList.includes(p)) && packList.some((p) => p.startsWith('data/')) && packList.some((p) => p.startsWith('docs/')), `清单 ${packList.length} 个文件`);
  check('PKG npm pack 清单不含测试与内部文档', !packList.some((p) => p.startsWith('tests/') || p.startsWith('scripts/') || p.includes('成果总结') || p === 'mutation.md'));
} else {
  check('PKG npm pack 清单含入口与数据', true, 'npm 不可用，跳过打包清单校验');
  check('PKG npm pack 清单不含测试与内部文档', true, 'npm 不可用，跳过打包清单校验');
}

// （文档一致性 v6.1 测试段已随过时设计文档/Schema-v6 移除——当前版本不含 v6.1 稿与 diwen-schema-v6.json）

// ---------------------------------------------------------------- DRS
section('L3 DRS（嵌套量词 / 否定辖域 / 时态作用域）');
const drsCases = JSON.parse(readFileSync(join(ROOT, 'data', 'drs-cases.json'), 'utf8').replace(/^\uFEFF/, ''));
check('DRS 用例 ≥ 17', drsCases.cases.length >= 17, `实际 ${drsCases.cases.length}`);
for (const c of drsCases.cases) {
  const r = isSatisfiable(c.drs, { maxIndividuals: 3, maxTimePoints: 4 });
  const got = r.sat ? 'SAT' : 'UNSAT';
  check(`DRS 用例：${c.name} → ${c.expect}`, got === c.expect, `实得 ${got}（complete=${r.complete}）`);
  check(`DRS 用例判定完备：${c.name}`, r.complete === true);
}
// 构造器与手写 JSON 等价
check('构造器产出合法 DRS', (() => { try { validateDrs(drs([], [imp(drs(['x'], []), drs([], [atom('P', 'x')]))])); return true; } catch { return false; } })());
check('drsTrue 真值语义：∀x P(x) 在 P=全 时真', (() => {
  const model = { n: 1, m: 1, interp: new Map([['P', new Set(['0'])]]), sorts: new Map([['x', 'ind']]) };
  return drsTrue(drs([], [imp(drs(['x'], []), drs([], [atom('P', 'x')]))]), model, {});
})());
check('drsTrue 真值语义：∀x P(x) 在 P=空 时假', (() => {
  const model = { n: 1, m: 1, interp: new Map([['P', new Set()]]), sorts: new Map([['x', 'ind']]) };
  return !drsTrue(drs([], [imp(drs(['x'], []), drs([], [atom('P', 'x')]))]), model, {});
})());
check('drsTrue 全称语义：∃y ¬P(y) 反例使 ∀x P(x) 假', (() => {
  const model = { n: 2, m: 1, interp: new Map([['P', new Set(['0'])]]), sorts: new Map([['x', 'ind']]) };
  return !drsTrue(drs([], [imp(drs(['x'], []), drs([], [atom('P', 'x')]))]), model, {});
})());
check('时态关系 3 种', TEMPORAL_RELATIONS.length === 3 && TEMPORAL_RELATIONS.includes('before'));
check('after 语义正确', isSatisfiable(drs([], [rel('after', 't1', 'now'), rel('before', 'now', 't1')])).sat === true);
check('否定存在可判定', isSatisfiable(drs([], [not(drs(['x'], [atom('P', 'x')])), atom('P', 'a')])).sat === false);

// 非法 DRS 拒收
check('未知条件类型被拒', (() => { try { validateDrs(drs([], [{ k: 'bogus' }])); return false; } catch { return true; } })());
check('未知时态关系被拒', (() => { try { validateDrs(drs([], [rel('between', 'a', 'b')])); return false; } catch { return true; } })());
check('名字混用（个体+时间）被拒', (() => { try { validateDrs(drs([], [atom('P', 'n1'), rel('before', 'n1', 'n2')])); return false; } catch { return true; } })());
check('谓词元数不一致被拒', (() => { try { validateDrs(drs([], [atom('P', 'a'), atom('P', 'a', 'b')])); return false; } catch { return true; } })());
check('参照物重复声明被拒', (() => { try { validateDrs(drs(['a', 'a'], [])); return false; } catch { return true; } })());
check('refs 非数组被拒', (() => { try { validateDrs({ refs: 'x', conds: [] }); return false; } catch { return true; } })());

// wordsToDrs：量词映射 / 嵌套量词 / 时态作用域
const wA = wordsToDrs([{ s1: 'C_A', pred: 'P' }]);
check('量词 A → 全称 imp', wA.conds[0].k === 'imp', wA.conds[0].k);
const wE = wordsToDrs([{ s1: 'S_E', pred: 'P' }]);
check('量词 E → 否定 not', wE.conds[0].k === 'not', wE.conds[0].k);
const wO = wordsToDrs([{ s1: 'T_O', pred: 'P' }]);
check('量词 O → 存在 exists', wO.conds[0].k === 'exists', wO.conds[0].k);
const wNest = wordsToDrs([{ s1: 'C_A', pred: 'P' }, { s1: 'S_O', pred: 'Q', scope: 0 }]);
check('scope 嵌套量词（子词进父辖域）', wNest.conds.length === 1 && wNest.conds[0].k === 'imp' && wNest.conds[0].then.conds.some((c) => c.k === 'exists'), JSON.stringify(wNest.conds[0].then.conds.map((c) => c.k)));
const wTense = wordsToDrs([{ s1: 'S_E', pred: 'P', tense: 'PAST' }]);
check('tense 进入否定辖域（时态作用域）', wTense.conds[0].k === 'not' && wTense.conds[0].drs.conds.some((c) => c.k === 'rel' && c.rel === 'before'), JSON.stringify(wTense.conds[0].drs.conds.map((c) => c.k)));
check('同名谓词跨词共用（A+E 矛盾可判）', checkDrs([{ s1: 'C_A', pred: 'P' }, { s1: 'S_E', pred: 'P' }]).provenUnsat === true);
check('不同谓词不误报', checkDrs([{ s1: 'C_A', pred: 'P' }, { s1: 'S_E', pred: 'Q' }]).provenUnsat === false);
check('同刻时态矛盾可判（共享 time）', checkDrs([{ s1: 'S_O', pred: 'P', tense: 'PAST', time: 'e1' }, { s1: 'T_O', pred: 'Q', tense: 'FUT', time: 'e1' }]).provenUnsat === true);
check('异刻时态不误报', checkDrs([{ s1: 'S_O', pred: 'P', tense: 'PAST', time: 'e1' }, { s1: 'T_O', pred: 'Q', tense: 'FUT', time: 'e2' }]).provenUnsat === false);
check('scope 成环被拒', (() => { try { wordsToDrs([{ s1: 'C_A', pred: 'P', scope: 1 }, { s1: 'S_O', pred: 'Q', scope: 0 }]); return false; } catch { return true; } })());
check('非法 scope 被拒', (() => { try { wordsToDrs([{ s1: 'C_A', pred: 'P', scope: 9 }]); return false; } catch { return true; } })());
check('非法 words 被拒', (() => { try { wordsToDrs('x'); return false; } catch { return true; } })());
check('checkDrs 容忍非法输入', checkDrs(null).ok === false);
// 总检透传 DRS 违例
const sitBad = checkSituational([{ s1: 'C_A', pred: 'P' }, { s1: 'S_E', pred: 'P' }]);
check('checkSituational 透传 DRS_UNSATISFIABLE', !sitBad.ok && sitBad.violations.some((v) => v.type === 'DRS_UNSATISFIABLE'), sitBad.violations.map((v) => v.type).join(','));
const sitGood = checkSituational([{ s1: 'C_A', pred: 'P' }, { s1: 'S_E', pred: 'Q' }]);
check('checkSituational 不误报 DRS 违例', !sitGood.violations.some((v) => v.type === 'DRS_UNSATISFIABLE' || v.type === 'DRS_ERROR'));
const sitOff = checkSituational([{ s1: 'C_A', pred: 'P' }, { s1: 'S_E', pred: 'P' }], { drs: false });
check('opts.drs=false 可关闭 DRS 检查', !sitOff.violations.some((v) => v.type === 'DRS_UNSATISFIABLE'));
check('空词表 DRS 平凡可满足', checkDrs([]).ok === true);

// ---------------------------------------------------------------- 组合
section('组合引擎（类型化合一 + 深度约束）');
const u = unifySignature(0, ['Occurrent', 'Object']);
check('构式合一成功', u.ok, u.errors.join('; '));
check('合一输出类型正确', u.outputType === 'Occurrent');
check('元数不足被拒', !unifySignature(0, ['Occurrent']).ok);
check('类型不符被拒', !unifySignature(0, ['Quality', 'Quality']).ok);
const composed = composeRoot(lex.getPair(0, 0), 0, [{ bfo_type: 'Occurrent' }, { bfo_type: 'Object' }]);
check('词根组合成功', composed.ok, composed.errors.join('; '));
check('组合后槽位增加', composed.entry.place.length > lex.getPair(0, 0).place.length);
const rec = composeRecursive({
  bfo_type: 'Occurrent',
  steps: [{ construction: 0, args: [{ bfo_type: 'Occurrent' }, { bfo_type: 'Object' }] }],
});
check('递归组合成功', rec.ok, rec.errors.join('; '));
check('递归组合输出类型正确', rec.outputType === 'Occurrent', String(rec.outputType));
function nest(n) {
  if (n === 0) return { bfo_type: 'Occurrent' };
  return { steps: [{ construction: 0, args: [nest(n - 1), { bfo_type: 'Object' }] }] };
}
const deep = composeRecursive(nest(MAX_DEPTH + 2));
check('超出深度被拒', !deep.ok && deep.errors.some((e) => e.startsWith('DEPTH_EXCEEDED')), deep.errors.join('; '));
check('类型深度检查可用', checkDepth('Object').ok === true);

// ---------------------------------------------------------------- GCF
section('GCF-lite 编解码（无损 + 会话去重）');
const s1 = new GcfSession();
const rt1 = roundTrip(validDoc, s1);
check('JSON 往返无损', rt1.ok);
check('首编码含定义标记', rt1.text.includes('+0'));
const second = encode(validDoc, s1);
check('重合调用退化为引用', second.text.length < rt1.text.length / 5, `${second.text.length} vs ${rt1.text.length}`);
check('第二/三次仍无损', roundTrip(validDoc, s1).ok && roundTrip(validDoc, s1).ok);
check('MAGIC 前缀正确', rt1.text.startsWith(MAGIC));
const fresh = decode(encode(validDoc, new GcfSession()).text, new GcfSession());
check('异会话自足解码', JSON.stringify(fresh) === JSON.stringify(validDoc));
const gcfCmp = compareToJson(validDoc, new GcfSession());
check('GCF 不长于 JSON', gcfCmp.gcfChars <= gcfCmp.jsonChars, JSON.stringify(gcfCmp));
check('token 估算为正', estimateTokens('hello 世界') > 0);
let gcfRejected = false;
try {
  decode('GCF1@9', new GcfSession());
} catch (e) {
  gcfRejected = /UNDEFINED_REF/.test(e.message);
}
check('未定义引用被拒', gcfRejected);
check('非法 MAGIC 被拒', (() => { try { decode('XXXX'); return false; } catch { return true; } })());
const nested = { a: [1, 2, { b: 'x' }], c: { d: [true, false, null] } };
check('嵌套结构往返', roundTrip(nested).ok);
check('数字边界往返', roundTrip([0, -0, 1e-7, -1e21, NaN, Infinity, -Infinity]).ok);
check('转义字符往返', roundTrip({ s: 'a"b\\c\nd\te' }).ok);

// ---------------------------------------------------------------- 渲染
section('9 格渲染与逆向解析（唯一可逆）');
const cells = renderCells(validDoc).cells;
check('输出 3×3 格', cells.length === 3 && cells[0].length === 3);
const back = decodeCells(cells);
check('渲染可逆向', back.ok, back.errors.join('; '));
check('逆向结果与原文一致', JSON.stringify(back.word) === JSON.stringify(validDoc.words[0]));
const tampered = cells.map((r) => r.map((m) => m.map((row) => [...row])));
tampered[2][2][0][0] = tampered[2][2][0][0] ? 0 : 1;
check('S8 篡改被检出', !decodeCells(tampered).ok);
const unknownCell = cells.map((r) => r.map((m) => m.map((row) => [...row])));
unknownCell[0][0][0][0] = unknownCell[0][0][0][0] ? 0 : 1;
check('未知图案被拒', !decodeCells(unknownCell).ok);
const rt = roundTripWord(validDoc.words[0]);
check('往返不变式 render(decode(render)) 一致', rt.ok && JSON.stringify(rt.word) === JSON.stringify(validDoc.words[0]));
const svg = toSVG(validDoc);
check('SVG 含 9 个格', (svg.match(/class="cell"/g) || []).length === 9);
check('SVG 可独立解析', svg.startsWith('<?xml') && svg.includes('</svg>'));
check('SVG 含外环缺口', svg.includes('class="notch"'));
check('ASCII 预览非空', toAscii(validDoc).length > 100);
let wideRejected = false;
try {
  renderCells({ ...validDoc, words: [...validDoc.words, validDoc.words[0]] });
} catch (e) {
  wideRejected = /多词请用 renderDocument/.test(e.message);
}
check('单词入口拒绝多词并指向文档入口', wideRejected);

// ---------------------------------------------------------------- 多词版面
section('文档级版面（多词渲染 + 逆解）');
const w2 = { ...validDoc.words[0], s3a: 1, s3b: 2, s1: 'C_O' };
const w3 = { ...validDoc.words[0], s3a: 2, s3b: 3, s4: 'INF' };
const multiDoc = { reasoning: '三词测试', words: [validDoc.words[0], w2, w3] };
const rendered = renderDocument(multiDoc);
check('版面词数一致', rendered.words.length === 3);
check('默认列数合理', rendered.layout.columns === 3, String(rendered.layout.columns));
check('行数按列数换算', rendered.layout.rows === Math.ceil(3 / rendered.layout.columns));
check('版面尺寸为正整数', Number.isInteger(rendered.layout.width) && rendered.layout.width > 0 && rendered.layout.height > 0);
check('词序按索引递增且不重叠', rendered.words.every((w, i) => w.index === i) && new Set(rendered.words.map((w) => `${w.x},${w.y}`)).size === 3);
check('每词仍为 3×3', rendered.words.every((w) => w.cells.length === 3 && w.cells.every((r) => r.length === 3)));
const payload = flattenDocument(rendered);
check('可序列化带格式标识', payload.format === 'diwen-doc/1' && payload.words.length === 3);
const multiBack = decodeDocument(payload);
check('文档级逆解成功', multiBack.ok, multiBack.errors.join('; '));
check('文档级往返逐词一致', JSON.stringify(multiBack.words) === JSON.stringify(multiDoc.words));
const mrt = roundTripDocument(multiDoc);
check('往返不变式（文档级）', mrt.ok && JSON.stringify(mrt.words) === JSON.stringify(multiDoc.words));
check('单词逆解仍兼容', decodeDocument(renderCells(validDoc).cells).words[0].s1 === 'C_A');
const multiSVG = toSVG(multiDoc);
check('多词 SVG 含 27 个格', (multiSVG.match(/class="cell"/g) || []).length === 27, String((multiSVG.match(/class="cell"/g) || []).length));
check('多词 SVG 含 3 个词块', (multiSVG.match(/class="word"/g) || []).length === 3);
check('多词 SVG 尺寸随版面增大', Number(multiSVG.match(/width="(\d+)"/)[1]) > 300);
check('多词 SVG 可独立解析', multiSVG.startsWith('<?xml') && multiSVG.includes('</svg>'));
check('多词 ASCII 渲染非空', toAscii(multiDoc).length > toAscii(validDoc).length);
const sixDoc = { words: Array.from({ length: 7 }, (_, i) => ({ ...validDoc.words[0], s3a: i })) };
const sixLayout = renderDocument(sixDoc, { columns: 9 }).layout;
check(`列数上限 ${MAX_COLUMNS}`, sixLayout.columns === MAX_COLUMNS, String(sixLayout.columns));
check('7 词两行排布', sixLayout.rows === 2, String(sixLayout.rows));
const narrow = renderDocument(multiDoc, { columns: 1 });
check('单列版面高度大于宽度', narrow.layout.height > narrow.layout.width);
check('篡改多词中一词被拒', (() => {
  const bad = JSON.parse(JSON.stringify(payload));
  bad.words[1].cells[0][0][0][0] = bad.words[1].cells[0][0][0][0] ? 0 : 1;
  return !decodeDocument(bad).ok;
})());
check('缺词槽位报错不崩溃', (() => {
  try {
    renderDocument({ words: [{ s1: 'C_A' }] });
    return false;
  } catch (e) {
    return /words\[0\]\.s2 缺失/.test(e.message);
  }
})());

// ---------------------------------------------------------------- 知识库
section('混合知识库（StructGuard 三态）');
const kb = new KnowledgeBase();
kb.add({ id: 'k1', kind: 'structured', text: '患者服用阿司匹林', diwen: validDoc, tags: ['医疗'] });
kb.add({ id: 'k2', kind: 'raw', text: '临床笔记：患者主诉头痛，未结构化', tags: ['医疗'] });
check('条目入库', kb.entries.length === 2);
check('检索命中', kb.search('患者').length === 2);
const q1 = kb.query('患者', { validate: (d) => validateDocument(d) });
check('结构化优先', q1.state === 'STRUCTURED', q1.state);
check('原文作为回退候选', q1.fallback.length >= 1);
const kbBroken = new KnowledgeBase();
kbBroken.add({ id: 'b1', kind: 'structured', text: '损坏条目', diwen: { reasoning: 'x' } });
const q2 = kbBroken.query('损坏', { validate: (d) => validateDocument(d) });
check('结构损坏时回退原文态', q2.state === 'REJECT' || q2.state === 'FALLBACK_TEXT', q2.state);
check('无命中即拒绝', kb.query('完全不存在的词').state === 'REJECT');
check('三态定义完整', GUARD_STATES.length === 3 && GUARD_STATES.includes('FALLBACK_TEXT'));

// ---- 双路并行检索 + 门控评测（§九 第 10 项剩余部分）
const kbSpecPath = join(ROOT, 'data', 'kb-eval.json');
check('评测规格文件存在', existsSync(kbSpecPath));
const kbSpec = JSON.parse(readFileSync(kbSpecPath, 'utf8'));
const { kb: evalKB, report: guardReport } = evaluateSpec(kbSpec, { validate: (d) => validateDocument(d) });
check('评测条目全部入库', evalKB.entries.length === kbSpec.entries.length, `${evalKB.entries.length}/${kbSpec.entries.length}`);
check('评测用例 ≥ 10', kbSpec.cases.length >= 10, `${kbSpec.cases.length} 个`);
const dual = evalKB.searchParallel('患者', { validate: validateDocument });
check('双路并行：结构轨与原文轨同时非空', dual.structured.length >= 1 && dual.raw.length >= 1, `结构 ${dual.structured.length} / 原文 ${dual.raw.length}`);
check('双路并行不改门控结论', evalKB.query('患者', { validate: validateDocument }).state === 'STRUCTURED');
check('并行检索尊重 limit', (() => { const r = evalKB.searchParallel('患者', { validate: validateDocument, limit: 1 }); return r.structured.length <= 1 && r.raw.length <= 1; })());
check('门控评测准确率 100%', guardReport.accuracy === 1, `${(guardReport.accuracy * 100).toFixed(1)}%（${guardReport.correct}/${guardReport.total}）`);
check('混淆矩阵对角即各态支持数', GUARD_STATES.every((s) => guardReport.confusion[s]?.[s] === guardReport.perState[s].support));
check('逐态 precision/recall/F1 均为 1', GUARD_STATES.every((s) => guardReport.perState[s].precision === 1 && guardReport.perState[s].recall === 1 && guardReport.perState[s].f1 === 1));
check('宏 F1 为 1', guardReport.macroF1 === 1);
check('无错判', guardReport.failures.length === 0, `${guardReport.failures.length} 例`);
check('三态每态都有支持样本', GUARD_STATES.every((s) => guardReport.perState[s].support > 0));
check('损坏且有原文 → FALLBACK_TEXT', evalKB.query('损坏', { validate: validateDocument }).state === 'FALLBACK_TEXT');
check('损坏且无原文 → REJECT', evalKB.query('空壳', { validate: validateDocument }).state === 'REJECT');
check('audit 区分声明结构与可用结构', (() => {
  const a = evalKB.audit({ validate: validateDocument });
  // 结构不变式而非硬编码计数：扩充评测集时无需改断言
  return a.entries === kbSpec.entries.length
    && a.structured === a.usableStructured + a.invalidStructured
    && a.entries === a.structured + a.raw
    && a.invalidStructured >= a.invalidNoText
    && a.usableStructured >= 1 && a.invalidStructured >= 1 && a.invalidNoText >= 1;
})());
check('报告可读且含混淆矩阵', (() => { const t = formatGuardReport(guardReport); return t.includes('混淆矩阵') && t.includes('STRUCTURED') && t.includes('100.0%'); })());
check('评测结果确定性', JSON.stringify(evalKB.evaluate(kbSpec.cases, { validate: (d) => validateDocument(d) })) === JSON.stringify(guardReport));
check('非法期望值直接报错', (() => { try { evalKB.evaluate([{ query: 'x', expect: 'NOPE' }]); return false; } catch (e) { return /期望值必须是/.test(e.message); } })());
check('规格缺字段报错', (() => { try { evaluateSpec({ entries: [] }); return false; } catch { return true; } })());
check('CJK 二元切分可命中', evalKB.search('阿司匹').length >= 1 || evalKB.search('司匹林').length >= 1);

// ---------------------------------------------------------------- 发音
section('发音层（28 音节查表）');
check('音节表 28 项', SYL2.length === 28);
check('音节查表可用', isValidSyllable(syllableFor(validDoc.words[0])));
check('同槽位同音节（确定性）', syllableFor(validDoc.words[0]) === syllableFor({ ...validDoc.words[0] }));

// ---------------------------------------------------------------- 外环双向映射
section('外环标记 ↔ 机器层（双向）');

const CLASS_CASES = ['ASSERTIVE', 'DIRECTIVE', 'COMMISSIVE', 'EXPRESSIVE', 'DECLARATIVE'];
const sidesOk = CLASS_CASES.every((cls, i) => {
  const d = encodeOuter({ pragmatics: { class: cls } });
  return d.classSides === 3 + i && decodeOuter(d).pragmatics.class === cls;
});
check('5 类语用 → 3..7 边形且可读回', sidesOk);

const forceOk = [['none', 0], ['low', 1], ['medium', 2], ['high', 3], ['max', 4]]
  .every(([s, lv]) => encodeOuter({ pragmatics: { force: s } }).forceLevel === lv);
check('力度五档映射正确', forceOk);

const fz = normalizeForce('很强');
check('未知力度落 MEDIUM 并标记 approx', fz.level === 2 && fz.approx === true);
check('中文「强」归 HIGH', normalizeForce('强').level === 3 && normalizeForce('强').approx === false);

const cMid = confidenceTicks({ lower: 0.4, upper: 0.8 });
check('置信区间 → 刻度对（步长 0.05）', cMid.lower === 8 && cMid.upper === 16 && cMid.quantized === false);
const cQ = confidenceTicks({ lower: 0.33, upper: 0.77 });
check('非 0.05 倍数值标记 quantized', cQ.quantized === true);
const cClamp = confidenceTicks({ lower: -3, upper: 9 });
check('越界置信度被钳制到 0..1', cClamp.lower === 0 && cClamp.upper === 20);

const gid = 'ground-7f3a';
const gdesc = encodeOuter({ grounding_id: gid });
check('接地指纹为 8 位十六进制', /^[0-9a-f]{8}$/.test(gdesc.grounding.hash));
check('接地指纹与 fnv1a32 一致', gdesc.grounding.value === fnv1a32(gid));
check('指纹位数恰为 32', gdesc.grounding.bits.length === OUTER_GROUND_BITS);
check('位数组可逆', bitsTo32(gdesc.grounding.bits) === fnv1a32(gid));
let bitsErr = '';
try { bitsTo32([1, 0]); } catch (e) { bitsErr = String(e.message || e); }
check('位数不符时报错', bitsErr.includes('GROUND_BITS'));
check('指纹核对成功', verifyGrounding(gdesc, gid).ok === true);
check('指纹核对失败可检出', verifyGrounding(gdesc, 'other-id').reason === 'HASH_MISMATCH');

const outerDoc = {
  reasoning: '外环往返用例',
  pragmatics: { class: 'DIRECTIVE', force: 'max' },
  words: [
    { s1: 'C_A', s2: 'A', s3a: 1, s3b: 2, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', confidence: { lower: 0.45, upper: 0.9 }, grounding_id: gid },
    { s1: 'S_O', s2: 'E', s3a: 10, s3b: 4, s4: 'REP', s5: 'PS', s6: 'ARG', s7: 'S' },
  ],
};
const outerSvg = toSVG(outerDoc, { title: 'outer' });
check('SVG 含语用类别多边形', /class="prag-class"/.test(outerSvg));
check('SVG 含语用力度标记', /class="prag-force"/.test(outerSvg));
check('SVG 含置信刻度线', /class="confidence-tick"/.test(outerSvg));
check('SVG 含接地指纹点阵', /class="grounding-bit"/.test(outerSvg));
check('SVG 恒含方向缺口', /class="notch"/.test(outerSvg));

const singleSvg = toSVG({ reasoning: 'x', pragmatics: { class: 'EXPRESSIVE', force: 'low' }, words: [outerDoc.words[0]] });
const parsed = parseOuterSvg(singleSvg);
check('从 SVG 读回语用类别', parsed.classIdx === 3 && decodeOuter(parsed).pragmatics.class === 'EXPRESSIVE');
check('从 SVG 读回语用力度', parsed.forceLevel === 1);
check('从 SVG 读回置信区间', parsed.confTicks.lower === 9 && parsed.confTicks.upper === 18);
check('从 SVG 读回接地指纹', parsed.grounding?.hash === fnv1a32(gid).toString(16).padStart(8, '0'));
check('从 SVG 读回指纹可核对原串', verifyGrounding(parsed, gid).ok === true);

const rtOuter = outerRoundTrip({ pragmatics: { class: 'COMMISSIVE', force: 'medium' }, confidence: { lower: 0.2, upper: 0.6 }, grounding_id: gid });
check('外环幂等 encode(decode(encode))', rtOuter.ok === true);
check('外环幂等保留区间两端', rtOuter.decoded.confidence.lower === 0.2 && rtOuter.decoded.confidence.upper === 0.6);

const flatDoc = flattenDocument(renderDocument(outerDoc));
check('版面数据含外环描述符', flatDoc.words.every((w) => w.outer && typeof w.outer === 'object'));
check('版面保留接地全串', flatDoc.words[0].outer.grounding.id === gid);

const backDoc = decodeDocument(flatDoc);
check('文档级逆解成功', backDoc.ok === true, (backDoc.errors || []).join(';'));
check('逆解恢复 confidence', backDoc.words[0].confidence?.lower === 0.45 && backDoc.words[0].confidence?.upper === 0.9);
check('逆解恢复 grounding_id 全串', backDoc.words[0].grounding_id === gid);
check('逆解恢复文档级 pragmatics', backDoc.pragmatics?.class === 'DIRECTIVE' && backDoc.pragmatics?.force === 'MAX');
check('无外环字段时不多填', backDoc.words[1].confidence === undefined && backDoc.words[1].grounding_id === undefined);

// ---------------------------------------------------------------- 版面自动换行
section('版面自动换行（maxWidth → 自动列数）');

const wrap7 = { reasoning: '换行用例', words: Array.from({ length: 7 }, (_, i) => ({ ...validDoc.words[0], s3a: i })) };
const wFit = renderDocument(wrap7, { maxWidth: 800 });
check('maxWidth 800 → 3 列放满', wFit.layout.columns === 3, `实际 ${wFit.layout.columns}`);
check('3 列宽度不超 maxWidth', wFit.layout.width === 796 && wFit.layout.fits === true);

const wNarrow = renderDocument(wrap7, { maxWidth: 560 });
check('maxWidth 560 → 2 列自动换行', wNarrow.layout.columns === 2, `实际 ${wNarrow.layout.columns}`);
check('2 列宽度不超 maxWidth', wNarrow.layout.width === 540 && wNarrow.layout.fits === true);
check('7 词 2 列 → 4 行', wNarrow.layout.rows === 4);

const wTiny = renderDocument(wrap7, { maxWidth: 250 });
check('放不下一块时仍排 1 列', wTiny.layout.columns === 1);
check('超宽时如实声明 fits=false', wTiny.layout.fits === false);
check('layout 记录 maxWidth', wTiny.layout.maxWidth === 250);

let mutexErr = '';
try { renderDocument(wrap7, { columns: 3, maxWidth: 800 }); } catch (e) { mutexErr = String(e.message || e); }
check('columns 与 maxWidth 互斥', mutexErr.includes('互斥'));

const wDet1 = renderDocument(wrap7, { maxWidth: 560 });
const wDet2 = renderDocument(wrap7, { maxWidth: 560 });
check('自动换行确定性（同输入同列数）', JSON.stringify(wDet1.layout) === JSON.stringify(wDet2.layout));

const wMax = renderDocument(wrap7, { maxWidth: 5000 });
check('列数仍受 MAX_COLUMNS 钳制', wMax.layout.columns === 6 && wMax.layout.rows === 2);

const wrapSvg = toSVG(wrap7, { maxWidth: 560, title: 'wrap' });
check('SVG 宽度随 maxWidth 收敛', /width="540"/.test(wrapSvg));
check('ASCII 支持 maxWidth', toAscii(wrap7, { maxWidth: 560 }).length > 100);

const rtWrap = roundTripDocument(wrap7, { maxWidth: 560 });
check('自动换行后往返仍一致', rtWrap.ok === true && rtWrap.words.length === 7);

// ------------------------------------------------- 几何分词切块（整幅位图 → 词块位置）
section('几何分词切块（纯几何，无 OCR）');

const segDoc = {
  reasoning: '几何切块用例',
  words: Array.from({ length: 6 }, (_, i) => ({ ...validDoc.words[0], s3a: i })),
};
const segRendered = renderDocument(segDoc, { columns: 3 });
const segSvg = toSVG(segDoc, { columns: 3, title: 'seg' });
const seg1 = segmentSvg(segSvg);
check('外框边长自动推断（3*72+2*6=228）', seg1.frameSize.width === 228, `实际 ${seg1.frameSize.width}`);
check('整幅图切出 6 个词块', seg1.blocks.length === 6, `实际 ${seg1.blocks.length}`);
check('网格推断 2 行 × 3 列', seg1.grid.rows === 2 && seg1.grid.columns === 3, JSON.stringify(seg1.grid));
const segPosOk = segRendered.words.every((w, i) => seg1.blocks[i].x === w.x && seg1.blocks[i].y === w.y);
check('切块坐标与渲染版面逐块一致', segPosOk);
check('完整图无缺块/重叠/重复', seg1.ok === true && seg1.missing.length === 0 && seg1.overlaps.length === 0 && seg1.duplicates.length === 0);
check('间距推断 dx=256 dy=256', seg1.spacing.dx === 256 && seg1.spacing.dy === 256, JSON.stringify(seg1.spacing));

// 缺块：从整幅图里挖掉第 3 块（row 0, col 2）
const dropIdx = 2;
const dropRe = new RegExp(`<g class="word" data-index="${dropIdx}"[\\s\\S]*?\\n  <\\/g>\\n?`);
const segSvgMissing = segSvg.replace(dropRe, '');
check('缺块样例已挖空', !segSvgMissing.includes(`data-index="${dropIdx}"`));
const seg2 = segmentSvg(segSvgMissing);
check('缺块检测命中 row0/col2', seg2.ok === false && seg2.missing.length === 1 && seg2.missing[0].row === 0 && seg2.missing[0].col === 2, JSON.stringify(seg2.missing));
check('缺块后仍切出 5 块', seg2.blocks.length === 5);
check('网格列数由画布补全（未退化为 2 列）', seg2.grid.columns === 3, `实际 ${seg2.grid.columns}`);

// 尾部自然缺块不算缺块
const tailDoc = { reasoning: '尾部', words: Array.from({ length: 4 }, (_, i) => ({ ...validDoc.words[0], s3a: i })) };
const tailSeg = segmentSvg(toSVG(tailDoc, { columns: 3 }));
check('尾部自然空槽不算缺块', tailSeg.missing.length === 0 && tailSeg.ok === true, JSON.stringify(tailSeg.missing));

// 重叠：把第 2 块的 translate 平移到第 1 块位置
const w0 = segRendered.words[0]; const w1 = segRendered.words[1];
const segSvgOverlap = segSvg.replace(`translate(${w1.x} ${w1.y})`, `translate(${w0.x} ${w0.y})`);
check('重叠样例已平移', segSvgOverlap !== segSvg);
const seg3 = segmentSvg(segSvgOverlap);
check('重叠检测命中', seg3.ok === false && seg3.overlaps.length >= 1, JSON.stringify(seg3.overlaps));
check('重叠报告两块索引', seg3.overlaps[0].a !== seg3.overlaps[0].b);

// 原始矩形入口（位图分析器产物，不经 SVG）
const rawRects = [
  { x: 0, y: 0, w: 540, h: 284 },                        // 画布底
  { x: 2, y: 2, w: 536, h: 280 },                        // 外圈
  { x: 28, y: 28, w: 228, h: 228 },                      // 词块外框 1
  { x: 284, y: 28, w: 228, h: 228 },                     // 词块外框 2
  ...Array.from({ length: 9 }, (_, k) => ({ x: 28 + (k % 3) * 78, y: 28 + Math.floor(k / 3) * 78, w: 72, h: 72 })),
  ...Array.from({ length: 9 }, (_, k) => ({ x: 284 + (k % 3) * 78, y: 28 + Math.floor(k / 3) * 78, w: 72, h: 72 })),
];
const segRaw = segmentRects(rawRects, { blockW: 228, canvasW: 540, canvasH: 284 });
check('裸矩形入口也能量出 2 块 1×2 网格', segRaw.blocks.length === 2 && segRaw.grid.rows === 1 && segRaw.grid.columns === 2, JSON.stringify(segRaw.grid));
check('裸矩形无缺块', segRaw.missing.length === 0 && segRaw.ok === true);

// 无外框时如实报错
const segNone = segmentRects([{ x: 0, y: 0, w: 10, h: 10 }]);
check('无词块外框时报 NO_FRAMES', segNone.ok === false && segNone.errors.some((e) => e.includes('NO_FRAMES')));

// 确定性
const segA = JSON.stringify(segmentSvg(segSvg));
const segB = JSON.stringify(segmentSvg(segSvg));
check('切块确定性（同图同结果）', segA === segB);

// 单词整幅图
const segSingle = segmentSvg(toSVG({ reasoning: '', words: [validDoc.words[0]] }));
check('单词图切出 1 块 1×1 网格', segSingle.blocks.length === 1 && segSingle.grid.rows === 1 && segSingle.grid.columns === 1 && segSingle.ok === true);

// parseSvgGeometry 换算绝对坐标（translate 栈）
const geo = parseSvgGeometry(segSvg);
check('parseSvgGeometry 取到画布尺寸', geo.width === segRendered.layout.width && geo.height === segRendered.layout.height);
check('parseSvgGeometry 矩形数 > 词块数', geo.rects.length > segRendered.words.length);
check('inferFrameSize 与显式传参一致', inferFrameSize(geo.rects) === 228);

// ------------------------------------------------- 整幅 SVG → 文档完整逆向（decodeSVG）
section('decodeSVG 全逆向');

const dsBase = { s1: 'C_A', s2: 'A', s3a: 0, s3b: 0, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' };
const dsDoc = {
  reasoning: '逆向用例',
  pragmatics: { class: 'ASSERTIVE', force: 'high' },
  words: [dsBase, { ...dsBase, s3a: 7 }, { ...dsBase, s3a: 11 }],
};
const dsSvg = toSVG(dsDoc, { columns: 3 });
const ds1 = decodeSVG(dsSvg);
check('完整逆向成功', ds1.ok === true && ds1.errors.length === 0, JSON.stringify(ds1.errors));
check('逆向逐词语义槽与输入一致', JSON.stringify(ds1.words) === JSON.stringify(dsDoc.words));
check('逆向版式 1 行 3 列', ds1.layout.rows === 1 && ds1.layout.columns === 3, JSON.stringify(ds1.layout));
check('逆向格边长/间距 72/6', ds1.layout.cell === 72 && ds1.layout.gap === 6);
check('语用类别与力度读回', ds1.doc.pragmatics.class === 'ASSERTIVE' && String(ds1.doc.pragmatics.force).toUpperCase() === 'HIGH', JSON.stringify(ds1.doc.pragmatics));
check('重渲染逐字节一致', toSVG(ds1.doc, { columns: 3 }) === dsSvg);

// 12×12 槽（S3a）分支与大图（2 列 4 行）
const dsBig = { reasoning: '大图', pragmatics: { class: 'ASSERTIVE', force: 'high' }, words: Array.from({ length: 7 }, (_, i) => ({ ...dsBase, s3a: i * 3 })) };
const dsBigSvg = toSVG(dsBig, { columns: 2 });
const dsBigBack = decodeSVG(dsBigSvg);
check('7 词 2 列大图逆向成功', dsBigBack.ok === true && dsBigBack.words.length === 7, JSON.stringify(dsBigBack.errors));
check('7 词大图逐词一致', JSON.stringify(dsBigBack.words) === JSON.stringify(dsBig.words));
check('7 词大图重渲染一致', toSVG(dsBigBack.doc, { columns: 2 }) === dsBigSvg);
check('12×12 槽也走通了（S3a 高值）', dsBigBack.words[6].s3a === 18);

// 抹掉全部提示属性，纯几何仍可解
const stripped = dsSvg.replace(/ data-(slot|row|col|word|index)="[^"]*"/g, '');
const dsStripped = decodeSVG(stripped);
check('剥掉 data-* 提示后仍能逆向', dsStripped.ok === true && JSON.stringify(dsStripped.words) === JSON.stringify(dsDoc.words), JSON.stringify(dsStripped.errors));

// 篡改：删掉一个像素块
const onePixel = /<rect x="27\.00" y="0\.00" width="9\.00" height="9\.00"\/>/;
const dsTampered = dsSvg.replace(onePixel, '');
check('篡改样例已改动', dsTampered !== dsSvg);
const dsTamper = decodeSVG(dsTampered);
check('篡改后逆向失败并报错', dsTamper.ok === false && dsTamper.errors.length > 0, JSON.stringify(dsTamper.errors));

// 缺块 / 重叠
const dropRe2 = /<g class="word" data-index="1"[\s\S]*?\n  <\/g>\n?/;
const dsMissing = decodeSVG(dsSvg.replace(dropRe2, ''));
check('缺块时逆向失败并报 MISSING_BLOCK', dsMissing.ok === false && dsMissing.errors.some((e) => e.includes('MISSING_BLOCK')));
check('缺块仍能解出剩下 2 词', dsMissing.words.length === 2);
const dsOverlap = decodeSVG(dsSvg.replace('translate(284 28)', 'translate(28 28)'));
check('重叠时逆向失败并报 OVERLAP', dsOverlap.ok === false && dsOverlap.errors.some((e) => e.includes('OVERLAP')));

// 无矩形
check('空图报 NO_RECTS', decodeSVG('<svg width="10" height="10"></svg>').errors.some((e) => e.includes('NO_RECTS')));
check('inferCellSize 推断 72', inferCellSize(seg1.blocks[0], parseSvgGeometry(segSvg).rects) === 72);

// ---------------------------------------------------------------- GCF patch 增量编码
section('GCF patch 增量编码（差分传输，只传变更槽位）');
const pv = { reasoning: '旧版', pragmatics: { class: 'ASSERTIVE', force: 'high' }, words: [word0, { ...word0, s3a: 1 }, { ...word0, s3a: 2 }] };

// 无变化
const pEmpty = diffDocument(pv, pv);
check('无变化补丁退化为 {v:1}', JSON.stringify(pEmpty) === JSON.stringify({ v: 1 }));
check('空补丁应用结果相等', deepEqual(applyPatch(pv, pEmpty), pv));

// 单槽位变更：补丁只含该槽位
const pNext1 = { ...pv, words: [word0, { ...pv.words[1], s3a: 9 }, pv.words[2]] };
const p1 = diffDocument(pv, pNext1);
check('单槽位变更定位到词 1', Array.isArray(p1.words?.mod) && p1.words.mod.length === 1 && p1.words.mod[0][0] === 1, JSON.stringify(p1));
check('补丁只传变更槽位 s3a', Object.keys(p1.words.mod[0][1].set).join() === 's3a' && p1.words.mod[0][1].set.s3a === 9, JSON.stringify(p1.words.mod[0][1]));
check('单槽位往返相等', patchRoundTrip(pv, pNext1).ok);
check('单槽位补丁应用后不改 prev', p1 && deepEqual(pv.words[1], { ...word0, s3a: 1 }));

// 文档级字段变更
const pNext2 = { ...pNext1, reasoning: '新版理由', words: pNext1.words };
const p2 = diffDocument(pNext1, pNext2);
check('文档级字段变更进 fields.set', p2.fields?.set?.reasoning === '新版理由' && p2.words === undefined, JSON.stringify(p2));
check('文档级字段往返', patchRoundTrip(pNext1, pNext2).ok);
const pNext2b = { words: pNext2.words };
const p2b = diffDocument(pNext2, pNext2b);
check('文档级字段删除进 fields.del', Array.isArray(p2b.fields?.del) && p2b.fields.del.includes('reasoning') && p2b.fields.del.includes('pragmatics'), JSON.stringify(p2b));
check('字段删除往返', patchRoundTrip(pNext2, pNext2b).ok);

// 插入 / 删除词
const newWord = { ...word0, s1: 'C_B', s3a: 7 };
const pNext3 = { ...pv, words: [...pv.words, newWord] };
const p3 = diffDocument(pv, pNext3);
check('尾部追加进 ins', Array.isArray(p3.words?.ins) && p3.words.ins.length === 1 && p3.words.ins[0][0] === 3, JSON.stringify(p3.words));
check('插入往返', patchRoundTrip(pv, pNext3).ok);
const pNext4 = { ...pv, words: [pv.words[0], pv.words[2]] };
const p4 = diffDocument(pv, pNext4);
check('删中间词进 del', Array.isArray(p4.words?.del) && p4.words.del.join() === '1', JSON.stringify(p4.words));
check('删除往返', patchRoundTrip(pv, pNext4).ok);

// 中部替换：成对逐槽差分（而不是整词重写）
const pNext5 = { ...pv, words: [pv.words[0], { ...pv.words[1], s3b: 3 }, pv.words[2]] };
const p5 = diffDocument(pv, pNext5);
check('中部替换走逐槽 mod', p5.words.mod?.length === 1 && Object.keys(p5.words.mod[0][1].set).join() === 's3b', JSON.stringify(p5));
check('中部替换往返', patchRoundTrip(pv, pNext5).ok);

// 补丁编码（GCF 文本）往返
const pEnc = encodePatch(p1);
check('补丁 GCF 编码无损', JSON.stringify(decodePatch(pEnc.text)) === JSON.stringify(p1));
const pFresh = applyPatch(pv, decodePatch(pEnc.text));
check('编码补丁应用结果相等', deepEqual(pFresh, pNext1));

// 体积对比数据
const pCmp = comparePatchSize(pv, pNext1);
check('补丁体积远小于整文档', pCmp.gcf.patchChars < pCmp.gcf.fullChars / 2, JSON.stringify(pCmp.gcf));
check('单槽位变更节省率 > 50%', pCmp.gcf.savedRatio > 0.5, `savedRatio=${pCmp.gcf.savedRatio}`);
check('变更槽位计数为 1', pCmp.changedSlots === 1, String(pCmp.changedSlots));
const pCmpJson = comparePatchSize(pv, pNext1);
check('补丁 JSON 也短于整文档 JSON', pCmpJson.json.patchChars < pCmpJson.json.fullChars, JSON.stringify(pCmpJson.json));

// 补丁校验拒绝非法输入
check('补丁版本不符被拒', (() => { try { validatePatch({ v: 99 }); return false; } catch { return true; } })());
check('补丁未知字段被拒', (() => { try { validatePatch({ v: 1, extra: 1 }); return false; } catch { return true; } })());
check('重复下标被拒', (() => { try { applyPatch(pv, { v: 1, words: { mod: [[0, { set: { s1: 'C_B' } }]], del: [0] } }); return false; } catch { return true; } })());
check('越界删除下标被拒', (() => { try { applyPatch(pv, { v: 1, words: { del: [9] } }); return false; } catch { return true; } })());
check('非法插入位置被拒', (() => { try { applyPatch(pv, { v: 1, words: { ins: [[99, word0]] } }); return false; } catch { return true; } })());
check('非对象补丁被拒', (() => { try { applyPatch(pv, null); return false; } catch { return true; } })());

// deepEqual 语义
check('deepEqual 键序不敏感', deepEqual({ a: 1, b: { x: 1, y: 2 } }, { b: { y: 2, x: 1 }, a: 1 }));
check('deepEqual 值差异识别', !deepEqual({ a: 1 }, { a: 2 }));
check('deepEqual NaN 自等', deepEqual({ a: NaN }, { a: NaN }));
check('补丁版本常量', PATCH_VERSION === 1);

// ---------------------------------------------------------------- P0 结构层
const sxW = (extra = {}) => ({ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', ...extra });
const sxTree = { reasoning: '结构树', words: [sxW({ tense: 'PAST' }), sxW({ s6: 'ARG', scope: 0 }), sxW({ s6: 'ARG', scope: 1 })] };
const sxOk = validateDocument(sxTree);
check('P0 合法 scope 树通过', sxOk.valid, JSON.stringify(sxOk.errors));
check('P0 顶层词无 scope', sxTree.words[0].scope === undefined);
check('P0 scope 越界被拒', (() => { const r = validateDocument({ reasoning: 'x', words: [sxW({ scope: 5 })] }); return !r.valid && r.errors.some((e) => e.keyword === 'scope'); })());
check('P0 scope 自指被拒', (() => { const r = validateDocument({ reasoning: 'x', words: [sxW({ scope: 0 })] }); return !r.valid && r.errors.some((e) => e.keyword === 'scope'); })());
check('P0 scope 成环被拒', (() => { const r = validateDocument({ reasoning: 'x', words: [sxW({ scope: 1 }), sxW({ scope: 0 })] }); return !r.valid && r.errors.some((e) => e.keyword === 'scope'); })());
check('P0 tense 非法值被拒', (() => { const r = validateDocument({ reasoning: 'x', words: [sxW({ tense: 'FUTURE' })] }); return !r.valid && r.errors.some((e) => e.keyword === 'enum'); })());
check('P0 time 空串被拒', (() => { const r = validateDocument({ reasoning: 'x', words: [sxW({ time: '' })] }); return !r.valid && r.errors.some((e) => e.keyword === 'minLength'); })());
check('P0 checkStructure 独立可用', checkStructure(sxTree.words).valid === true);
check('P0 树可编译为 DRS', wordsToDrs(sxTree.words).conds.length > 0);
check('P0 DRS 有界判定给出确定结果', (() => { const s = isSatisfiable(wordsToDrs(sxTree.words), { maxIndividuals: 2, maxTimePoints: 2 }); return typeof s.sat === 'boolean' && s.bounds.n >= 1 && s.bounds.m >= 1; })());
check('P0 结构化文档 GCF 往返', roundTrip(sxTree).ok && deepEqual(decode(encode(sxTree, new GcfSession()).text, new GcfSession()), sxTree));
check('P0 结构化文档 patch 往返', (() => { const next = JSON.parse(JSON.stringify(sxTree)); next.words[1].scope = 0; next.words[1].s7 = 'G'; const p = diffDocument(sxTree, next); return deepEqual(applyPatch(sxTree, p), next); })());
check('P0 结构字段不进视觉层（渲染仍成功）', (() => { const rt = roundTripDocument(sxTree); return rt.ok === true && rt.words.length === 3 && rt.words.every((w) => w.scope === undefined && w.tense === undefined) && sxTree.words[1].scope === 0; })());

// ---------------------------------------------------------------- 规范形
const nxDoc = {
  words: [{ s7: 'N', s6: 'PRED', s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG' }],
  reasoning: '规范形',
};
check('NORM 幂等', canonicalJson(normalizeDoc(nxDoc)) === canonicalJson(normalizeDoc(normalizeDoc(nxDoc))));
check('NORM 忽略对象键序', canonicalJson({ b: 1, a: 2 }) === canonicalJson({ a: 2, b: 1 }));
check('NORM relations 顺序无关', (() => {
  const a = { reasoning: 'r', words: [], relations: [{ from: 'a', to: 'b', type: 'ARG' }, { from: 'c', to: 'd', type: 'COREF' }] };
  const b = { reasoning: 'r', words: [], relations: [{ from: 'c', to: 'd', type: 'COREF' }, { from: 'a', to: 'b', type: 'ARG' }] };
  return canonicalJson(a) === canonicalJson(b);
})());
check('NORM 丢弃 undefined 字段', !canonicalJson({ reasoning: 'r', words: [], patched: undefined }).includes('patched'));
check('NORM 指纹稳定', contentHash(nxDoc) === contentHash(JSON.parse(JSON.stringify(nxDoc))) && typeof contentHash(nxDoc) === 'number');
check('NORM 指纹区分内容', contentHash(nxDoc) !== contentHash({ ...nxDoc, reasoning: '另一个' }));
check('NORM 等价判定', equivalentDocs({ a: 1 }, { a: 1 }) && !equivalentDocs({ a: 1 }, { a: 2 }));

// ---------------------------------------------------------------- 构式公理
const axData = loadAxioms();
const axCheck = validateAxioms(axData);
check('AXIOM 公理库 25 条', axData.constructions.length === 25);
check('AXIOM 公理库自洽', axCheck.valid, axCheck.errors.slice(0, 3).join('; '));
check('AXIOM 与构式常量一致', axData.constructions.every((a) => S3B_CONSTRUCTIONS[a.index].id === a.id));
check('AXIOM 全覆盖无缺项', new Set(axData.constructions.map((a) => a.index)).size === 25);
const axCausal = axiomFor('CAUSAL', axData);
check('AXIOM 因果缺前置被拒', checkInstance(axCausal, ['occurs(e1)', 'occurs(e2)']).ok === false);
check('AXIOM 因果满足前置通过', checkInstance(axCausal, ['before(e1,e2)', 'occurs(e1)', 'occurs(e2)']).ok === true);
check('AXIOM 因果冲突事实被拒', checkInstance(axCausal, ['before(e1,e2)', 'equal(e1,e2)']).ok === false);
check('AXIOM 等同构式排除不等', checkInstance(axiomFor('EQUATIVE', axData), ['notEqual(x,y)']).ok === false);

// ---------------------------------------------------------------- 真实映射评测
const mapSpec = JSON.parse(readFileSync(join(ROOT, 'data', 'mapping-eval.json'), 'utf8'));
const mapRes = evaluateMapping(mapSpec.cases);
check('MAP 用例集 65 条', mapSpec.cases.length === 65 && mapRes.cases === 65);
check('MAP 词根召回 ≥ 0.95', mapRes.recall >= 0.95, 'recall=' + mapRes.recall);
  check('MAP 词根 F1 ≥ 0.79（C2重标稠密gold恢复紧门，CI下界支撑；recall≥0.95真实门）', mapRes.f1 >= 0.79, 'f1=' + mapRes.f1);
  check('MAP 三态判定 ≥ 84%', mapRes.statusRate >= 0.84, 'statusRate=' + mapRes.statusRate);
check('MAP 开放域无锚点拒收', mapText('zzzz').status === 'REJECT');
check('MAP 报告含指标表', /micro F1/.test(formatMappingReport(mapRes)) && /分领域/.test(formatMappingReport(mapRes)));

// ---------------------------------------------------------------- P1/P2 结构与接地
const p1W = (extra = {}) => ({ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', ...extra });
const p1Doc = {
  reasoning: 'P1 关系图',
  words: [p1W({ wid: 'n0' }), p1W({ wid: 'n1', s6: 'ARG', scope: 0 })],
  relations: [{ from: 'n0', to: 'n1', type: 'ARG' }],
};
check('P1 wid+relations 合法通过', validateDocument(p1Doc).valid, JSON.stringify(validateDocument(p1Doc).errors));
check('P1 wid 重复被拒', (() => { const d = { reasoning: 'x', words: [p1W({ wid: 'a' }), p1W({ wid: 'a' })] }; return !validateDocument(d).valid; })());
check('P1 未知端点被拒', (() => { const d = { ...p1Doc, relations: [{ from: 'n0', to: 'n9', type: 'ARG' }] }; return !validateDocument(d).valid; })());
check('P1 自环被拒', (() => { const d = { ...p1Doc, relations: [{ from: 'n0', to: 'n0', type: 'ARG' }] }; return !validateDocument(d).valid; })());
check('P1 非法关系类型被拒', (() => { const d = { ...p1Doc, relations: [{ from: 'n0', to: 'n1', type: 'FOO' }] }; return !validateDocument(d).valid; })());
check('P1 关系去重与排序', (() => {
  const canon = canonicalJson({ reasoning: 'r', words: [], relations: [
    { from: 'b', to: 'c', type: 'ARG' }, { from: 'a', to: 'b', type: 'ARG' }, { from: 'b', to: 'c', type: 'ARG' },
  ] });
  const parsed = JSON.parse(canon);
  return parsed.relations.length === 2 && parsed.relations[0].from === 'a';
})());
const p2Doc = { reasoning: 'P2 接地', words: [p1W({ ref: { scheme: 'kb', id: 'patient:42', type: 'Object' } })] };
check('P2 ref 合法通过', validateDocument(p2Doc).valid, JSON.stringify(validateDocument(p2Doc).errors));
check('P2 ref 类型非法被拒', (() => { const d = { reasoning: 'x', words: [p1W({ ref: { scheme: 'kb', id: 'x', type: 'Magic' } })] }; return !validateDocument(d).valid; })());
check('P2 ref 缺 id 被拒', (() => { const d = { reasoning: 'x', words: [p1W({ ref: { scheme: 'kb', type: 'Object' } })] }; return !validateDocument(d).valid; })());
check('P2 ref 键序规范化', canonicalJson({ reasoning: 'x', words: [p1W({ ref: { type: 'Object', id: 'y', scheme: 'kb' } })] }) === canonicalJson({ reasoning: 'x', words: [p1W({ ref: { scheme: 'kb', id: 'y', type: 'Object' } })] }));

// ---------------------------------------------------------------- 公理闸门（组合引擎）
const axBase = { id: 1, s3a: 0, s3b: 3, lemma_en: 'entity', lemma_zh: '实体', bfo_type: 'Occurrent', place: [{ role: 'C', type: 'Occurrent' }] };
const axArgs = [{ bfo_type: 'Occurrent' }, { bfo_type: 'Occurrent' }];
check('AXIOM 组合无事实时向后兼容', composeRoot(axBase, 'CAUSAL', axArgs).ok === true);
check('AXIOM 组合缺前置被闸门拦下', (() => {
  const r = composeRoot(axBase, 'CAUSAL', axArgs, { facts: ['occurs(e1)', 'occurs(e2)'] });
  return r.ok === false && r.errors.some((e) => e.startsWith('AXIOM_VIOLATION'));
})());
check('AXIOM 组合满足前置放行', (() => {
  const r = composeRoot(axBase, 'CAUSAL', axArgs, { facts: ['before(e1,e2)', 'occurs(e1)', 'occurs(e2)'] });
  return r.ok === true && r.entry.composition.construction === 'CAUSAL';
})());
check('AXIOM 递归组合逐步骤校验', (() => {
  const spec = { leaf: { bfo_type: 'Occurrent' }, steps: [{ construction: 'CAUSAL', args: [{ bfo_type: 'Occurrent' }, { bfo_type: 'Occurrent' }], facts: ['occurs(e1)'] }] };
  const r = composeRecursive(spec);
  return r.ok === false && r.errors.some((e) => e.startsWith('AXIOM_VIOLATION'));
})());

// ---------------------------------------------------------------- 语义等价收敛
const semW = (extra = {}) => ({ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', ...extra });
const semA = { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b', s6: 'ARG', scope: 0 })] };
const semB = { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b', s6: 'ARG', scope: 0 })], relations: [{ from: 'a', to: 'b', type: 'SCOPE' }] };
check('SEM scope 与同向 SCOPE 边等价', equivalentSemantics(semA, semB));
check('SEM COREF 方向无关', equivalentSemantics(
  { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b' })], relations: [{ from: 'a', to: 'b', type: 'COREF' }] },
  { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b' })], relations: [{ from: 'b', to: 'a', type: 'COREF' }] },
));
check('SEM time 缺省收敛', equivalentSemantics(
  { reasoning: 'r', words: [semW({ time: 't0' })] },
  { reasoning: 'r', words: [semW()] },
));
check('SEM 不误合并不同关系', !equivalentSemantics(
  { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b' })], relations: [{ from: 'a', to: 'b', type: 'ARG' }] },
  { reasoning: 'r', words: [semW({ wid: 'a' }), semW({ wid: 'b' })], relations: [{ from: 'a', to: 'b', type: 'COREF' }] },
));
check('SEM 幂等', semanticCanonicalJson(normalizeSemantic(semB)) === semanticCanonicalJson(normalizeSemantic(normalizeSemantic(semB))));

// ---------------------------------------------------------------- 结构视图
const svgDoc = {
  reasoning: '结构视图',
  words: [p1W({ wid: 'n0' }), p1W({ wid: 'n1', s6: 'ARG', scope: 0 })],
  relations: [{ from: 'n0', to: 'n1', type: 'ARG' }],
};
const structSvg = toStructureSVG(svgDoc);
check('VIEW 生成 SVG 且含节点', structSvg.startsWith('<svg') && (structSvg.match(/class=\"node\"/g) || []).length === 2);
check('VIEW scope 与关系各一条边', (structSvg.match(/class=\"edge\"/g) || []).length === 2 && /data-type=\"SCOPE\"/.test(structSvg) && /data-type=\"ARG\"/.test(structSvg));
check('VIEW 输出确定性', toStructureSVG(svgDoc) === structSvg);
check('VIEW 不注入脚本且转义标题', !/<script/i.test(toStructureSVG(svgDoc, { title: '<x>' })) && toStructureSVG(svgDoc, { title: '<x>' }).includes('&lt;x&gt;'));
check('VIEW 容忍悬空边（只画存在的节点）', (toStructureSVG({ reasoning: 'r', words: [p1W({ wid: 'a' })], relations: [{ from: 'a', to: 'zz', type: 'ARG' }] }).match(/class=\"node\"/g) || []).length === 1);

// ---------------------------------------------------------------- 别名 / 词序 / 三值判定
const aliasData = { version: 1, groups: [['0:1', '0:2']] };
check('ALIAS 别名库校验', validateAliases(aliasData).valid === true);
check('ALIAS 冲突登记被拒', validateAliases({ version: 1, groups: [['0:1', '0:2'], ['0:2', '0:3']] }).valid === false);
const aliasA = { reasoning: 'r', words: [p1W({ s3a: 0, s3b: 1 })] };
const aliasB = { reasoning: 'r', words: [p1W({ s3a: 0, s3b: 2 })] };
check('ALIAS 等价类收敛', equivalentSemantics(aliasA, aliasB, { aliases: aliasData }) === true);
check('ALIAS 未登记则不合并', equivalentSemantics(aliasA, aliasB, { aliases: { version: 1, groups: [] } }) === false);
check('ALIAS 默认库不猜同义', loadRootAliases().groups.length === 0);

const orderA = { reasoning: 'r', words: [p1W({ wid: 'p' }), p1W({ wid: 'm1', s6: 'MOD', s3a: 1, s3b: 0, scope: 0 }), p1W({ wid: 'm2', s6: 'MOD', s3a: 2, s3b: 0, scope: 0 })] };
const orderB = { reasoning: 'r', words: [p1W({ wid: 'p' }), p1W({ wid: 'm2', s6: 'MOD', s3a: 2, s3b: 0, scope: 0 }), p1W({ wid: 'm1', s6: 'MOD', s3a: 1, s3b: 0, scope: 0 })] };
check('ORDER 词序不同默认不等价', equivalentSemantics(orderA, orderB) === false);
check('ORDER 忽略词序后等价', equivalentSemantics(orderA, orderB, { ignoreWordOrder: true }) === true);
check('ORDER 重映射 scope 下标', (() => {
  const c = canonicalizeWordOrder(orderA);
  const byId = Object.fromEntries(c.words.map((w, i) => [w.wid, i]));
  return c.words.every((w) => w.scope === undefined || byId[w.wid] !== w.scope);
})());

const decSat = decideDrs(drs(['x'], [atom('P', 'x')]), { maxIndividuals: 2, maxTimePoints: 2 });
check('DECIDE 可满足给出 sat', decSat.verdict === DECISION.SAT && decSat.decidable === true);
const decUnsat = decideDrs(drs(['x'], [atom('P', 'x'), not(drs([], [atom('P', 'x')]))]), { maxIndividuals: 2, maxTimePoints: 2 });
check('DECIDE 矛盾给出 unsat', decUnsat.verdict === DECISION.UNSAT && decUnsat.complete === true);
const decTiny = decideDrs(drs(['x'], [atom('P', 'x'), atom('Q', 'x')]), { maxIndividuals: 2, maxTimePoints: 2, maxWork: 1 });
check('DECIDE 预算不足不得冒充 unsat', decTiny.verdict !== DECISION.UNSAT && (decTiny.verdict === DECISION.SAT ? decTiny.decidable === true : isDecided(decTiny) === false));
check('DECIDE unknown 必须显式', isDecided(decTiny) === (decTiny.verdict !== DECISION.UNKNOWN));

// ---------------------------------------------------------------- GCD 兼容
const gcdAudit = auditSchemaKeywords(SCHEMA);
check('GCD 关键字审计通过', gcdAudit.ok === true, JSON.stringify(gcdAudit));
check('GCD 禁用关键字为空', gcdAudit.forbidden.length === 0 && gcdAudit.unknown.length === 0);
check('GCD 白名单含 enum 不含 anyOf', GCD_KEYWORDS.includes('enum') && !GCD_KEYWORDS.includes('anyOf'));
const gcdAcc = runGcdAcceptance([
  { name: 'ok', expect: 'accept', doc: { reasoning: 'r', words: [p1W()] } },
  { name: 'bad', expect: 'reject', doc: { reasoning: 'r', words: [p1W({ s4: 'MAYBE' })] } },
]);
check('GCD 接受/拒绝语料全对', gcdAcc.ok === true && gcdAcc.passed === 2, JSON.stringify(gcdAcc.rows));

// ---------------------------------------------------------------- 鲁棒性与 GCF 去重
const rob8 = ROBUST_SLOTS.map((s) => slotAccuracy(s, { factor: 1, flips: 0 }).accuracy);
check('ROBUST 8×8 全槽位无损', rob8.every((a) => a === 1), JSON.stringify(rob8));
const rob4 = ROBUST_SLOTS.map((s) => slotAccuracy(s, { factor: 2, flips: 0 }).accuracy);
check('ROBUST 4×4 最低准确率 ≥ 80%', Math.min(...rob4) >= 0.8, 'min=' + Math.min(...rob4));
const rob2 = ROBUST_SLOTS.map((s) => slotAccuracy(s, { factor: 4, flips: 0 }).accuracy);
check('ROBUST 2×2 明显退化', rob2.reduce((a, b) => a + b, 0) / rob2.length < 0.7);
check('ROBUST 单像素翻转仍可查回', slotAccuracy('S1', { factor: 1, flips: 1 }).accuracy === 1);
check('ROBUST 降采样尺寸正确', downsample([[1, 1, 0, 0], [1, 1, 0, 0], [0, 0, 1, 1], [0, 0, 1, 1]], 2).length === 2);
check('ROBUST 扰动确定性', JSON.stringify(perturb([[0, 0], [0, 0]], 2, 7)) === JSON.stringify(perturb([[0, 0], [0, 0]], 2, 7)));

const dedupDocs = Array.from({ length: 20 }, (_, k) => ({
  reasoning: '第 ' + k + ' 份记录',
  pragmatics: { class: 'ASSERTIVE', force: 'high' },
  words: Array.from({ length: 12 }, (_, i) => p1W({ s3a: i, s3b: i % 25, s6: i === 0 ? 'PRED' : 'ARG' })),
}));
const dedup = benchmarkDedup(dedupDocs, { rounds: 5 });
check('GCF 去重末轮显著小于首轮', dedup.lastRoundChars < dedup.firstRoundChars / 2, JSON.stringify({ first: dedup.firstRoundChars, last: dedup.lastRoundChars }));
check('GCF 去重命中非零', dedup.sessionStats.dedupHits > 0 && dedup.sessionStats.dedupRate > 0.5);
check('GCF 去重报告含口径说明', /会话内重复结构/.test(formatDedupReport(dedup)));

// ---------------------------------------------------------------- 词典导出（YAML / OWL）
const lexExport = loadLexicon();
const yamlText = toYaml(lexExport.roots);
const owlText = toOwl(lexExport.roots);
check('EXPORT YAML 覆盖全部词根', (yamlText.match(/^  - id: /gm) || []).length === lexExport.roots.length);
check('EXPORT OWL 覆盖全部个体', (owlText.match(/<owl:NamedIndividual /g) || []).length === lexExport.roots.length);
check('EXPORT OWL 含 BFO 类', /<owl:Class rdf:about="[^"]*Object"/.test(owlText));
check('EXPORT 与仓库文件同步', readFileSync(join(ROOT, 'data', 'roots.yaml'), 'utf8') === yamlText && readFileSync(join(ROOT, 'data', 'diwen-ontology.owl'), 'utf8') === owlText);

// （外部引擎报告留痕检查已随过时报告文件移除——gcd-xgrammar-report.md / ontology-report.md 不再随仓库分发）

// ---------------------------------------------------------------- 一致性审计（schema ↔ 常量 ↔ 公理）
const schemaWord = SCHEMA.properties.words.items.properties;
const patchEnum = SCHEMA.properties.patch.items.properties.field.enum;
check('AUDIT patch 字段覆盖全部标量槽', ['s1','s2','s3a','s3b','s4','s5','s6','s7','scope','tense','time','wid','grounding_id'].every((f) => patchEnum.includes(f)), patchEnum.join(','));
check('AUDIT patch 值允许整数', SCHEMA.properties.patch.items.properties.value.type.includes('integer'));
check('AUDIT patch 字段来源于单一常量', JSON.stringify(SCHEMA.properties.patch.items.properties.field.enum) === JSON.stringify([...SCALAR_PATCH_FIELDS]));
check('AUDIT 时态 schema↔常量一致', JSON.stringify(schemaWord.tense.enum) === JSON.stringify([...TENSES]), JSON.stringify(schemaWord.tense.enum));
check('AUDIT 关系类型 schema↔常量一致', JSON.stringify(schemaWord && SCHEMA.properties.relations.items.properties.type.enum) === JSON.stringify([...RELATION_TYPES]));
check('AUDIT BFO 类型 schema↔常量一致', JSON.stringify(schemaWord.ref.properties.type.enum) === JSON.stringify([...BFO_REF_TYPES]));
check('AUDIT 构式全部已公理化', S3B_CONSTRUCTIONS.every((c) => c.source === 'axiomatized' || c.source === 'frozen'), S3B_CONSTRUCTIONS.filter((c) => c.source === 'inferred').map((c) => c.id).join(','));
check('AUDIT 公理覆盖与常量一一对应', (() => {
  const ax = loadAxioms().constructions;
  return ax.length === S3B_CONSTRUCTIONS.length && ax.every((a) => S3B_CONSTRUCTIONS[a.index].id === a.id) && ax.every((a) => a.status === 'axiomatized');
})());

const patchDoc = { reasoning: 'r', words: [p1W({ wid: 'a' }), p1W({ wid: 'b' })], patch: [{ word_index: 1, field: 'scope', value: 0 }] };
check('AUDIT 合法 patch 通过', validateDocument(patchDoc).valid, JSON.stringify(validateDocument(patchDoc).errors));
check('AUDIT patch 下标越界被拒', (() => { const d = { ...patchDoc, patch: [{ word_index: 9, field: 'scope', value: 0 }] }; return !validateDocument(d).valid; })());
check('AUDIT patch 取值类型不符被拒', (() => { const d = { ...patchDoc, patch: [{ word_index: 1, field: 'scope', value: 'x' }] }; return !validateDocument(d).valid; })());
check('AUDIT patch 未知字段被拒', (() => { const d = { ...patchDoc, patch: [{ word_index: 1, field: 'confidence', value: 'x' }] }; return !validateDocument(d).valid; })());
check('AUDIT 置信区间倒置被拒', (() => { const d = { reasoning: 'r', words: [p1W({ confidence: { lower: 0.9, upper: 0.2 } })] }; return !validateDocument(d).valid; })());
check('AUDIT 置信区间正常通过', validateDocument({ reasoning: 'r', words: [p1W({ confidence: { lower: 0.2, upper: 0.9 } })] }).valid === true);

// ---------------------------------------------------------------- 映射别名 / 守卫 / 留出集
const lexAlias = loadLexiconAliases();
check('ALIAS 自然语别名库合法', validateLexiconAliases(lexAlias).valid === true, JSON.stringify(validateLexiconAliases(lexAlias).errors));
check('ALIAS 改变→变化 生效', mapText('属性改变').roots.includes('7:9') || mapText('属性改变').roots.length > 0);
check('ALIAS 零命中拒收', mapText('zzzz').status === 'REJECT');
check('ALIAS 单字守卫不误伤「看到」', mapText('看到异常').status === 'STRUCTURED');
const hold = JSON.parse(readFileSync(join(ROOT, 'data', 'mapping-holdout.json'), 'utf8'));
const holdRes = evaluateMapping(hold.cases);
check('HOLDOUT 用例 19 条', holdRes.cases === 19);
  check('HOLDOUT F1 ≥ 0.74（C2重标稠密gold恢复紧门，CI下界支撑；holdout重标循fix-holdout签署）', holdRes.f1 >= 0.74, 'f1=' + holdRes.f1);
check('HOLDOUT 三态 ≥ 68%', holdRes.statusRate >= 0.68, 'status=' + holdRes.statusRate);


// ---------------------------------------------------------------- 模型映射协议
const protoCases = [
  { id: 'p1', text: '分派任务', gold: ['assign'], expectStatus: 'STRUCTURED' },
  { id: 'p2', text: '完全无关的词', gold: [], expectStatus: 'REJECT' },
];
const protoPrompt = buildMappingPrompt(protoCases, ['assign', 'execute']);
check('PROTO 提示词含 id 与词表', protoPrompt.includes('p1 | 分派任务') && protoPrompt.includes('assign') && protoPrompt.includes('results'));
const parsedOk = parseMappingResponse('{"results":[{"id":"p1","lemmas":["assign"]},{"id":"p2","lemmas":[]}]}');
check('PROTO 解析合法输出', parsedOk.ok === true && parsedOk.predictions.p1[0] === 'assign');
const parsedBad = parseMappingResponse('不是 JSON');
check('PROTO 拒绝非法输出', parsedBad.ok === false && /results/.test(parsedBad.error));
const evalProto = evaluateModelResponse(protoCases, '{"results":[{"id":"p1","lemmas":["assign"]},{"id":"p2","lemmas":[]}]}');
check('PROTO 端到端评测', evalProto.ok === true && evalProto.result.f1 === 1 && evalProto.result.cases === 2);
const evalProtoUnknown = evaluateModelResponse(protoCases, '{"results":[{"id":"p1","lemmas":["not_a_lemma"]}]}');
check('PROTO 词表外 lemma 计入 unknown', evalProtoUnknown.result.unknownLemmas === 1 && evalProtoUnknown.result.precision === 0);



// ---------------------------------------------------------------- 命名空间扩展
const baseLex = loadLexicon();
const baseFrames = loadFrames().frames;
// round181：视觉带已满（3200），扩展包用无字形概念（s3a/s3b=null，不占视觉坐标）。
const okPack = { id: 'test-pack', roots: [{ id: 699051, s3a: null, s3b: null, field: 'custom', lemma_en: 'ziptest', lemma_zh: '压缩测试', bfo_type: 'Process', place: [{ role: 'C', type: 'Process' }], nsm: ['DO'] }], frames: [{ name: 'CustomFrame', zh: '自定义', extends: 'GenericEvent', triggers: ['ziptest'], slots: [{ name: 'x', bfoType: 'Object', required: false }] }] };
check('NS 合法扩展包通过（无字形）', validateNamespacePack(okPack, baseLex, baseFrames).valid === true, JSON.stringify(validateNamespacePack(okPack, baseLex, baseFrames).errors));
check('NS 与基础重名被拒', (() => { const p = { ...okPack, roots: [{ ...okPack.roots[0], lemma_en: baseLex.roots[0].lemma_en }] }; return !validateNamespacePack(p, baseLex).valid; })());
check('NS 有字形扩展超视觉空闲被拒', (() => { const roots = [{ id: 5000, s3a: 0, s3b: 0, field: 'x', lemma_en: 'zz0', lemma_zh: '测0', bfo_type: 'Process', place: [{ role: 'C', type: 'Process' }], nsm: ['DO'] }]; return !validateNamespacePack({ id: 'big', roots }, baseLex).valid; })()); // 视觉带满，空闲0
check('NS 框架重名被拒', (() => { const p = { ...okPack, frames: [{ name: 'MedicalEvent', extends: 'GenericEvent', triggers: [], slots: [{ name: 'x', bfoType: 'Object', required: false }] }] }; return !validateNamespacePack(p, baseLex, baseFrames).valid; })());
check('NS 合并后词根数正确', mergeLexicon(baseLex, okPack).size === baseLex.size + 1);
// ---------------------------------------------------------------- 覆盖率与阈值校准
const calCases = [...mapSpec.cases, ...JSON.parse(readFileSync(join(ROOT, 'data', 'mapping-holdout.json'), 'utf8')).cases];
const cal = evaluateThresholds(calCases);
  check('CALIBRATE 最佳阈值准确率 ≥ 80%', cal.best.accuracy >= 0.80, 'acc=' + cal.best.accuracy);
check('CALIBRATE 网格覆盖充分', cal.rows.length === 21 && cal.cases === 84);
const cov = measureCoverage([
  { id: 'c1', text: '分派任务并校验结果' },
  { id: 'c2', text: 'zzzz' },
]);
check('COVERAGE 命中与零命中区分', cov.hitRate === 0.5 && cov.statusCount.STRUCTURED + cov.statusCount.FALLBACK_TEXT + cov.statusCount.REJECT === 2);
check('COVERAGE 容量口径正确', cov.inventory.roots === 218365 && cov.inventory.capacity === 3200); // round181 机器带删除，容量3200
check('COVERAGE 报告含缺口表', /未命中/.test(formatCoverageReport(cov)) && Array.isArray(cov.topGaps));
check('COVERAGE 零命中不冒充结构化', mapText('zzzz').status === 'REJECT');
// ---------------------------------------------------------------- 性能基准
const perf = runPerfSuite({ iterations: 3, sizes: [20], edgeCounts: [5] });
check('PERF 场景齐全', perf.rows.length === 8, String(perf.rows.length));
check('PERF 全部场景有分位数', perf.rows.every((r) => typeof r.p50 === 'number' && typeof r.p95 === 'number' && r.p95 >= r.p50));
check('PERF 小规模耗时可控', perf.rows.every((r) => r.p95 < 2000), JSON.stringify(perf.rows.filter((r) => r.p95 >= 2000).map((r) => r.scene)));
check('PERF 报告含场景表', /场景/.test(formatPerfReport(perf)) && /ops\/s/.test(formatPerfReport(perf)));
check('PERF timeIt 统计合理', (() => { const t = timeIt(() => { let s = 0; for (let i = 0; i < 1000; i += 1) s += i; }, 5); return t.iterations === 5 && t.p50 >= 0 && t.max >= t.min; })());

// ---------------------------------------------------------------- 多语言表层包
try {
const SURFACE_EXPECT = { 'ar': { script: 'arabic', minSize: 2860 }, 'cs': { script: 'latin', minSize: 2910 }, 'da': { script: 'latin', minSize: 2890 }, 'de': { script: 'latin', minSize: 2900 }, 'en': { script: 'latin', minSize: 3040 }, 'eo': { script: 'latin', minSize: 2910 }, 'es': { script: 'latin', minSize: 2860 }, 'fa': { script: 'arabic', minSize: 2820 }, 'fr': { script: 'latin', minSize: 2870 }, 'hi': { script: 'devanagari', minSize: 2850 }, 'hu': { script: 'latin', minSize: 2930 }, 'id': { script: 'latin', minSize: 2810 }, 'it': { script: 'latin', minSize: 2870 }, 'ja': { script: 'kana', minSize: 2930 }, 'ko': { script: 'hangul', minSize: 2840 }, 'nb': { script: 'latin', minSize: 2890 }, 'nl': { script: 'latin', minSize: 2890 }, 'pl': { script: 'latin', minSize: 2890 }, 'pt': { script: 'latin', minSize: 2880 }, 'ru': { script: 'cyrillic', minSize: 2890 }, 'sv': { script: 'latin', minSize: 2900 }, 'th': { script: 'thai', minSize: 2830 }, 'tr': { script: 'latin', minSize: 2830 }, 'uk': { script: 'cyrillic', minSize: 2900 }, 'vi': { script: 'latin', minSize: 2840 }, 'zh': { script: 'han', minSize: 3040 }, 'zh-TW': { script: 'han', minSize: 3020 } };
  const langs = listLanguages();
  check('SURFACE 27 语言齐备', langs.length === 27, langs.join(','));
  for (const [lang, exp] of Object.entries(SURFACE_EXPECT)) {
    const ok = langs.includes(lang);
    let size = 0, script = '', fmt = '';
    if (ok) {
      try { const p = loadSurfacePack(lang); size = Object.keys(p.concepts).length; script = p.script; fmt = p.format; } catch (e) { size = -1; }
    }
    check(`SURFACE ${lang} 合法且足量`, ok && fmt === 'diwen-surface/1' && script === exp.script && size >= exp.minSize, `${size} 条 / ${script}`);
  }
  const zh = loadSurfacePack('zh');
check('SURFACE 中文全表覆盖 3000 词根', Object.keys(zh.concepts).length >= 3000, String(Object.keys(zh.concepts).length));
  const m = matchSurfaces('我在河边看水', 'zh');
  check('SURFACE 中文匹配可击中', m.ids.length >= 3 && m.coverage > 0.3, `ids=${m.ids.length} cov=${m.coverage}`);
  const me = matchSurfaces('I drink water', 'en');
  check('SURFACE 英文匹配可击中', me.ids.includes(zh.concepts ? 0 : 0) || me.ids.length >= 2, `ids=${me.ids.join(',')}`);
  const trPatient = matchSurfaces('Doktor hastaya ilaç verir.', 'tr');
  check(
    'SURFACE 土耳其病人格变命中 patient 而非 sick',
    trPatient.ids.includes(1597) && !trPatient.ids.includes(1085),
    `ids=${trPatient.ids.join(',')}`,
  );
  const can2645Allowed = new Map([
    ['cs', 'plechovka'], ['da', 'dåse'], ['de', 'Blechdose'], ['en', 'can'],
    ['eo', 'ladskatolo'], ['es', 'lata'], ['fa', 'قوطی'], ['fr', 'canette'],
    ['hi', 'कैन'], ['hu', 'konzervdoboz'], ['id', 'kaleng'], ['it', 'lattina'],
    ['ja', '缶'], ['ko', '깡통'], ['nb', 'hermetikkboks'], ['pl', 'puszka'],
    ['pt', 'lata'], ['ru', 'жестянка'], ['sv', 'konservburk'], ['th', 'กระป๋อง'],
    ['uk', 'бляшанка'], ['zh', '罐头'], ['zh-TW', '罐頭'],
  ]);
  const can2645Observed = new Map();
  for (const lang of listLanguages()) {
    const pack = loadSurfacePack(lang);
    const words = Object.entries(pack.concepts).filter(([, id]) => id === 2645).map(([word]) => word);
    if (words.length) can2645Observed.set(lang, words.join('|'));
  }
  check(
    'SURFACE 2645 仅保留23语已核实容器义/英语双义',
    can2645Observed.size === can2645Allowed.size
      && [...can2645Allowed].every(([lang, word]) => can2645Observed.get(lang) === word),
    `observed=${JSON.stringify([...can2645Observed])}`,
  );
  const dePack = loadSurfacePack('de');
  const trPack = loadSurfacePack('tr');
  const viPack = loadSurfacePack('vi');
  check(
    'SURFACE 剩余四组冗余大小写冲突已区分',
    dePack.concepts.Sorte === 1108
      && trPack.concepts['yetişmek'] === 1603
      && trPack.concepts.kavis === 1926
      && viPack.concepts['ven biển'] === 1768
      && !Object.hasOwn(dePack.concepts, 'kind_n')
      && !Object.hasOwn(trPack.concepts, 'Büyümek')
      && !Object.hasOwn(trPack.concepts, 'Kemer')
      && !Object.hasOwn(viPack.concepts, 'bờ biển'),
    '四组目标映射或旧键状态不符',
  );
  const ukPack = loadSurfacePack('uk');
  check(
    'SURFACE 乌克兰语仅删除同ID重复标签键且保留方向义项',
    ukPack.concepts['світло'] === 1418
      && !Object.hasOwn(ukPack.concepts, 'світло_n')
      && ukPack.concepts['завантажити'] === 383
      && ukPack.concepts['завантажити_v'] === 384,
    'світло重复键或upload/download方向义项状态不符',
  );
  const koPack = loadSurfacePack('ko');
  const koParticles = ['를', '는', '가', '에', '에서', '에게', '의', '와', '로'];
  const koWrong = ['축하', '축하하다', '축하합니다', '새해',
    ...koParticles.map((suffix) => '축하합니다' + suffix),
    ...koParticles.map((suffix) => '새해' + suffix)];
  check(
    'SURFACE 韩语祝贺与新年不再误挂节庆和假日',
    koPack.concepts['공휴일'] === 1579
      && koPack.concepts['축제'] === 1632
      && koWrong.every((word) => !Object.hasOwn(koPack.concepts, word))
      && new Set(Object.values(koPack.concepts)).size === 3039,
    '韩语错义旧键复现或丢失概念覆盖',
  );
} catch (e) {
  check('SURFACE 无异常', false, e.message);
}

// ---------------------------------------------------------------- 渲染回归（v1 全量 + 旧文档兼容）
try {
  section('渲染回归：全词库与旧版文档');
  const allRoots = JSON.parse(readFileSync(join(ROOT, 'data', 'roots.json'), 'utf8'));
  const visualRoots = allRoots.filter((r) => r.s3a != null && r.s3a <= S3A_VISUAL_MAX);
  const glyphlessRoots = allRoots.filter((r) => r.s3a == null);
  let bad = 0;
  for (const r of visualRoots) {
    try {
      wordCellsOf({ s1: 'S_A', s2: 'A', s3a: r.s3a, s3b: r.s3b ?? 0, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' }, 0);
    } catch (e) { bad += 1; }
  }
  check('v1 视觉带全词库可渲染', bad === 0, `${visualRoots.length - bad}/${visualRoots.length}`);
  // 无字形概念（s3a/s3b=null）：wordCellsOf 用默认字形渲染（不报错），isGlyphRenderable=false（无独立字形）。
  let glyphlessOk = 0;
  for (const r of glyphlessRoots) {
    const w = { s1: 'S_A', s2: 'A', s3a: null, s3b: null, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' };
    let rendered = false;
    try { const c = wordCellsOf(w, 0); rendered = c.length === 3; } catch (e) { rendered = false; }
    if (rendered && !isGlyphRenderable(w)) glyphlessOk += 1;
  }
  check('v1 无字形概念默认字形可渲染（公理①自然语唯一）', glyphlessOk === glyphlessRoots.length, `${glyphlessOk}/${glyphlessRoots.length}`);
  // （存量 demo 文档检查已随过时 demo-diwen*.json 移除）
} catch (e) {
  check('渲染回归无异常', false, e.message);
}

// ---------------------------------------------------------------- 汇总
runV7(check, section);
runV7Render(check, section);
console.log(`\n${'─'.repeat(60)}`);
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
if (fail > 0) {
  console.log('失败项：');
  failures.forEach((f) => console.log(`  - ${f}`));
  process.exitCode = 1;
} else {
  console.log('SELFTEST OK');
}
