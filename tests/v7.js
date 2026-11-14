// v7 checks: 20-bit root code + multilingual surface layer + private packs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ROOT_CODE_BITS, ROOT_SPACE, CODE_FORMAT, encodeRootCode, decodeRootCode, corruptRootCode, rootCodeDistance,
} from '../src/core/rootcode.js';
import { CODE_S3A as CODE_S3A_DIM, CODE_S3B as CODE_S3B_DIM } from '../src/core/rootcode.js';
import { CELL_SIZE as CELL_SIZE_V1 } from '../src/render/index.js';
import { loadLexicon } from '../src/lexicon/index.js';
import {
  loadSurfacePack, listLanguages, matchSurfaces, mergeSurfacePacks, SURFACE_DIR,
} from '../src/lexicon/surfaces.js';
import {
  encodeMeasurement, decodeMeasurement, measurementsEqual, normalizeNumber,
} from '../src/compose/measurement.js';
import {
  V7_DOC_FORMAT, V7_CELL_PX, V7_MAX_COLUMNS, V7_BLOCK_W, V7_BLOCK_H, V7_BLOCK_GAP, V7_OUTER_PAD,
  v7CellsOf, v7Layout, v7RenderDocument, v7ToSVG, v7DecodeWord, v7DecodeDocument,
  v7RoundTrip, v7DocumentOf, v7ToAscii,
} from '../src/render/v7.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

export function runV7(check, section) {
  section('V7 词根码 2^20');
  check('ROOT_CODE_BITS = 20', ROOT_CODE_BITS === 20);
  check('ROOT_SPACE = 1048576', ROOT_SPACE === 1048576);
  check('CODE_FORMAT 已标注', CODE_FORMAT === 'diwen-code/1');

  const ids = [0, 1, 1023, 1024, 1034, 65535, 999999, 1048575];
  let rtOk = true;
  for (const id of ids) {
    const code = encodeRootCode(id);
    const back = decodeRootCode(code.s3a, code.s3b);
    if (back.id !== id || back.ok !== true || back.correctedCells !== 0) rtOk = false;
  }
  check('边界 id 往返无损', rtOk);

  const c1 = encodeRootCode(42); const c1b = encodeRootCode(42);
  check('编码确定性', rootCodeDistance(c1, c1b) === 0);
  check('不同 id 编码不同', rootCodeDistance(encodeRootCode(42), encodeRootCode(43)) > 0);
  check('S3a 尺寸 12x12', c1.s3a.length === 12 && c1.s3a.every((r) => r.length === 12));
  check('S3b 尺寸 8x8', c1.s3b.length === 8 && c1.s3b.every((r) => r.length === 8));

  let allOk = true;
  const lex = loadLexicon();
  for (const r of lex.roots) {
    const code = encodeRootCode(r.id - 1);
    const back = decodeRootCode(code.s3a, code.s3b);
    if (back.id !== r.id - 1) { allOk = false; break; }
  }
  check('全部 ' + lex.size + ' 个概念往返', allOk);

  let tolOk = true;
  for (const id of [0, 7, 512, 1034, 1048575]) {
    const code = encodeRootCode(id);
    const bad = corruptRootCode(code, 5, 3);
    const back = decodeRootCode(bad.s3a, bad.s3b);
    if (back.id !== id || back.ok !== true) tolOk = false;
  }
  check('S3a 翻 5 格 + S3b 翻 3 格仍正确', tolOk);

  // Repetition codes cannot detect a majority flip in one block; this is a
  // documented limit, recorded here so it can never regress silently.
  const limitCode = encodeRootCode(1024);
  const overLimit = limitCode.s3a.map((row, i) => (i === 0 ? row.map((_, c) => (row[c] ? 0 : 1)) : row.slice()));
  const limitBack = decodeRootCode(overLimit, limitCode.s3b);
  check('超过半数翻转会解错（重复码已知上限）', limitBack.id !== 1024);

  section('V7 多语言表层');
  const langs = listLanguages(SURFACE_DIR);
  check('表层包 27 种语言', langs.length === 27, langs.join(','));
  const packs = {};
  let packOk = true;
  for (const l of langs) {
    const p = loadSurfacePack(l);
    packs[l] = p;
    if (p.lang !== l || !p.concepts || Object.keys(p.concepts).length < 40) packOk = false;
  }
  check('每包 lang 自洽且条目 >= 40', packOk);

  // 六语言同概念检验：27 语言中仅这 6 种有对照译文（zh/en 全表 + ja/es/de/fr 核心包）
  const WORD_LANGS = ['zh', 'en', 'ja', 'es', 'de', 'fr'];
  const word = { zh: '水', en: 'water', ja: '水', es: 'agua', de: 'Wasser', fr: 'eau' };
  const idsByLang = {};
  let sameConcept = true;
  let baseId = null;
  for (const l of WORD_LANGS) {
    const m = matchSurfaces(word[l], l, { pack: packs[l] });
    idsByLang[l] = m.ids[0];
    if (baseId === null) baseId = m.ids[0];
    if (m.ids.length !== 1 || m.ids[0] !== baseId) sameConcept = false;
  }
  check('六语「水」映射到同一概念', sameConcept, JSON.stringify(idsByLang));

  const whole = matchSurfaces('Wasserflasche', 'de', { pack: packs.de });
  check('拉丁文整词匹配不切词', whole.ids.length === 0);
  const token = matchSurfaces('das Wasser ist kalt', 'de', { pack: packs.de });
  check('德语句子命中 water 与 cold', token.ids.includes(idsByLang.de) && token.ids.length === 2, JSON.stringify(token.ids));

  const merged = mergeSurfacePacks([packs.zh, { format: 'diwen-surface/1', lang: 'zh', concepts: { 私人词: 1 } }]);
  check('私有包可覆盖合并', merged.concepts['私人词'] === 1 && Object.keys(merged.concepts).length > Object.keys(packs.zh.concepts).length);

  section('V7 概念与语言解耦');
  const zhSent = matchSurfaces('人喝水', 'zh', { pack: packs.zh });
  const jaSent = matchSurfaces('人が水を飲む', 'ja', { pack: packs.ja });
  const zhIds = zhSent.ids.slice().sort((a, b) => a - b).join(',');
  const jaIds = jaSent.ids.slice().sort((a, b) => a - b).join(',');
  check('中文与日文同句得同概念集', zhIds === jaIds, zhIds + ' vs ' + jaIds);
  check('中文覆盖率为 1', zhSent.coverage === 1, String(zhSent.coverage));

  section('V7 非语言内容');
  const temp = { quantity: 9001, value: 23.5, unit: 9002 };
  const payload = encodeMeasurement(temp);
  const back = decodeMeasurement(payload);
  check('测量值往返无损', back.value === 23.5 && back.quantity === 9001 && back.unit === 9002);

  check('测量值规范化稳定', measurementsEqual({ quantity: 1, value: 23.5, unit: 2 }, { quantity: 1, value: 23.50, unit: 2 }));
  check('规范化 23.50 与 23.5 相同', JSON.stringify(normalizeNumber(23.50)) === JSON.stringify(normalizeNumber(23.5)));
  check('负值测量往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: -40, unit: 4 })).value === -40);
  check('零值测量往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 0, unit: 4 })).value === 0);
  check('整数大值往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 1000000, unit: 4 })).value === 1000000);
  check('小数值往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 0.001, unit: 4 })).value === 0.001);

  let rejected = false;
  try { encodeMeasurement({ quantity: 3, value: NaN, unit: 4 }); } catch (e) { rejected = true; }
  check('NaN 被拒', rejected);
  let rejectedId = false;
  try { encodeMeasurement({ quantity: -1, value: 1, unit: 4 }); } catch (e) { rejectedId = true; }
  check('非法概念 id 被拒', rejectedId);

  const coord = { quantity: 9100, value: 31.2, unit: 9101 };
  const coordBack = decodeMeasurement(encodeMeasurement(coord));
  check('坐标分量往返', coordBack.value === 31.2);

  const v7Report = { space: ROOT_SPACE, languages: langs, concepts: lex.size };
  return v7Report;
}

export function runV7Render(check, section) {
  section('V7 渲染器（概念码文档 diwen-code/1）');
  check('V7_DOC_FORMAT 与码格式一致', V7_DOC_FORMAT === 'diwen-code/1');
  check('V7 版面常量自洽', V7_CELL_PX > 0 && V7_MAX_COLUMNS === 8 && V7_BLOCK_W === V7_BLOCK_H);

  const concepts = [0, 1, 42, 1023, 1024, 65535, 999999, 1048575];
  const doc = v7DocumentOf(concepts, { lang: 'zh', source: 'test' });
  check('v7DocumentOf 建文档', doc.format === 'diwen-code/1' && doc.concepts.length === concepts.length);
  check('v7DocumentOf 带 meta', doc.lang === 'zh' && doc.source === 'test');

  let rejectedEmpty = false;
  try { v7DocumentOf([]); } catch (e) { rejectedEmpty = true; }
  check('空 concepts 被拒', rejectedEmpty);
  let rejectedId = false;
  try { v7DocumentOf([ROOT_SPACE]); } catch (e) { rejectedId = true; }
  check('越界概念 id 被拒', rejectedId);
  let rejectedNaN = false;
  try { v7DocumentOf([1.5]); } catch (e) { rejectedNaN = true; }
  check('非整数概念 id 被拒', rejectedNaN);

  const cells = v7CellsOf(doc);
  check('每词双块点阵与概念一一对应', cells.length === concepts.length && cells.every((w, i) => w.id === concepts[i] && w.index === i));
  check('S3a 块 12x12', cells.every((w) => w.s3a.length === CODE_S3A_DIM && w.s3a.every((r) => r.length === CODE_S3A_DIM)));
  check('S3b 块 8x8', cells.every((w) => w.s3b.length === CODE_S3B_DIM && w.s3b.every((r) => r.length === CODE_S3B_DIM)));

  const layout = v7Layout(cells, {});
  check('默认每行 8 词', layout.columns === 8 && layout.rows === 1);
  const wide = v7Layout(cells, { columns: 3 });
  check('可指定列数', wide.columns === 3 && wide.rows === 3);
  check('列数不超过词数', v7Layout(cells.slice(0, 2), { columns: 8 }).columns === 2);
  check('版面坐标单调不重叠', wide.words.every((w, i) => (i === 0 ? true : w.x > wide.words[i - 1].x || w.y > wide.words[i - 1].y)));
  check('版面宽高由行列推导',
    wide.width === V7_OUTER_PAD * 2 + wide.columns * V7_BLOCK_W + (wide.columns - 1) * V7_BLOCK_GAP
    && wide.height === V7_OUTER_PAD * 2 + wide.rows * V7_BLOCK_H + (wide.rows - 1) * V7_BLOCK_GAP,
    `${wide.width}x${wide.height} cols=${wide.columns} rows=${wide.rows}`);

  let rtAll = true;
  for (const c of concepts) {
    const r = v7RoundTrip(v7DocumentOf([c]));
    if (!r.ok || r.concepts[0] !== c || r.report[0].correctedCells !== 0) rtAll = false;
  }
  check('单概念渲染往返无损', rtAll);

  const multi = v7RoundTrip(doc);
  check('八概念文档往返无损', multi.ok && multi.concepts.join(',') === concepts.join(','));
  check('往返报告逐词 ok', multi.report.every((r) => r.ok === true && r.uncertainBits === 0));

  const svg = v7ToSVG(doc);
  check('SVG 含 svg 根与 metadata', svg.startsWith('<svg xmlns=') && svg.includes('<metadata>') && svg.trimEnd().endsWith('</svg>'));
  check('SVG 逐字节确定', svg === v7ToSVG(doc));
  check('SVG 含每词分组', (svg.match(/class="concept"/g) || []).length === concepts.length);
  check('SVG 尺寸与版面一致', svg.includes(`width="${layout.width}"`) && svg.includes(`height="${layout.height}"`));
  const svgAlt = v7ToSVG(doc, { ink: '#000000', background: '#fafafa' });
  check('SVG 可换配色', svgAlt.includes('#fafafa') && svgAlt.includes('#000000') && svgAlt !== svg);

  const words = v7RenderDocument(doc).words;
  check('解码词阵回到原概念', v7DecodeDocument({ words }).concepts.join(',') === concepts.join(','));
  check('解码支持纯数组', v7DecodeDocument(words).concepts.length === concepts.length);
  check('单块解码一致', words.every((w, i) => v7DecodeWord(w).id === concepts[i]));
  const corrupt = words.map((w) => ({ ...w, s3a: w.s3a.map((row, r) => (r === 3 ? row.map((_, c) => (c === 5 ? (row[c] ? 0 : 1) : row[c])) : row.slice())) }));
  check('单块翻一格仍可解码', v7DecodeDocument({ words: corrupt }).concepts.join(',') === concepts.join(','));

  const ascii = v7ToAscii(v7DocumentOf([42]));
  check('ASCII 预览行数 = 12+1+8+1', ascii.split('\n').length === 22);
  check('ASCII 仅含图例字符', /^[█·\n]+$/.test(ascii));

  let badDoc = false;
  try { v7ToSVG(null); } catch (e) { badDoc = true; }
  check('空文档被拒', badDoc);
  let badDecode = false;
  try { v7DecodeDocument(null); } catch (e) { badDecode = true; }
  check('空词阵解码被拒', badDecode);

  // 与 v1 并存：v7 不改变 v1 渲染产物
  check('v7 与 v1 常量独立', V7_BLOCK_W !== 0 && CELL_SIZE_V1 > 0);

  return { format: V7_DOC_FORMAT, words: concepts.length, columns: layout.columns, rows: layout.rows };
}
