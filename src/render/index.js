// 9 格渲染与逆向解析（规格 §4.4 / §4.5）
//
// 前向：JSON → 每词 9 格图案 → 文档级版面（多词按网格排布）→ SVG / ASCII
// 逆向：文档格阵 → 逐词逐格查封闭图案集 → JSON
// 不变式：render(decode(render(json))) === render(json)（逐像素相同）
//
// S8 只存在于视觉层（第 9 格右下），由前 8 格确定性计算，不进 JSON。
// 多词版面：每个词一个 3×3 块，块间距 WORD_GAP；词序=阅读顺序（左→右、上→下）。
import {
  GRID_LAYOUT, READING_ORDER, SLOT_TO_FIELD, DATA_SLOTS,
  PRAGMATIC_CLASSES, DIWEN_VERSION, S3A_VISUAL_MAX, DEFAULT_GLYPH,
} from '../core/constants.js';
import { computeS8, hamming, localizeS8, s8Code, s8Matrix } from '../core/s8.js';
import { patternFor, valueForPattern } from './pattern.js';
import { encodeOuter, decodeOuter, renderOuterSpec } from './outer.js';
import { glyphToAscii } from '../glyph/primitives.js';

export const CELL_SIZE = 72;      // 单格显示尺寸（CSS px）
export const CELL_GAP = 6;        // 格间距
export const OUTER_PAD = 28;      // 外环留白

/** 槽位 → 3×3 网格行列（0 基），供篡改定位说明用 */
export const SLOT_POSITION = (() => {
  const out = {};
  GRID_LAYOUT.forEach((row, r) => row.forEach((slot, c) => { out[slot] = { row: r, col: c }; }));
  return out;
})();
export const CORNER_SIZE = 12;    // 角标尺寸
export const WORD_GAP = 28;       // 词块间距
export const MAX_COLUMNS = 6;     // 单行最多词块数
export const DOC_FORMAT = 'diwen-doc/1';

/** 8 个数据槽的取值提取（S8 不参与） */
export function slotsOf(word) {
  const out = {};
  for (const slot of DATA_SLOTS) out[slot] = word[SLOT_TO_FIELD[slot]];
  return out;
}

/** S8 校验格算法版本：v2 = 逐格签名（当前默认）· legacy = 加权和+LCG（d138c46 之前，用于复现旧文档） */
export const S8_MODES = ['v2', 'legacy'];

/** 是否有独立字形：s3a 为整数且 ≤127（视觉带）。无字形概念（s3a/s3b=null）共用默认字形（此谓词返回 false）。 */
export function isGlyphRenderable(word) {
  return Number.isInteger(word?.s3a) && word.s3a <= S3A_VISUAL_MAX;
}

/**
 * 单个词 → 3×3 点阵（含 S8 校验格）。
 * @param {object} word 机器层词对象（s1..s7）
 * @param {number} [index] 词序（仅用于报错定位）
 * @param {{s8Mode?: 'v2'|'legacy'}} [opts] s8Mode=legacy 用旧算法算校验格，可逐字节复现历史文档
 * @returns {Array<Array<Array<number>>>}
 */
export function wordCellsOf(word, index = 0, opts = {}) {
  if (!word || typeof word !== 'object') throw new TypeError(`words[${index}] 不是对象`);
  // 无字形概念（s3a/s3b=null，私有/部分扩样）：视觉层用 DEFAULT_GLYPH 替值渲染（机器层 JSON 保持 null）。
  // 默认字形是多对一别名，字形往返不再身份往返；身份唯一性由 id/lemma_zh（describeConcept）承担（公理①）。
  const w = (word.s3a == null && word.s3b == null)
    ? { ...word, s3a: DEFAULT_GLYPH.s3a, s3b: DEFAULT_GLYPH.s3b }
    : word;
  if (Number.isInteger(w.s3a) && w.s3a > S3A_VISUAL_MAX) throw new Error(`words[${index}] s3a=${w.s3a}>${S3A_VISUAL_MAX}：超出视觉带（机器带已删除）；自然语渲染用 describeConcept`);
  const s8Mode = opts.s8Mode ?? 'v2';
  if (!S8_MODES.includes(s8Mode)) throw new Error(`s8Mode 只能是 ${S8_MODES.join(' / ')}（实际 ${s8Mode}）`);
  const bySlot = new Map();
  for (const slot of DATA_SLOTS) {
    const field = SLOT_TO_FIELD[slot];
    const value = w[field];
    if (value === undefined) throw new Error(`words[${index}].${field} 缺失`);
    bySlot.set(slot, patternFor(slot, value));
  }
  // 旧算法：加权和 → LCG 点阵；新算法：8 行签名（每格一行，可定位篡改）。
  bySlot.set('S8', s8Mode === 'legacy' ? s8Matrix(s8Code(w)) : computeS8(w));
  return GRID_LAYOUT.map((row) => row.map((slot) => bySlot.get(slot)));
}

/**
 * 单词文档 → 9 格点阵（向后兼容入口）。
 * 多词请用 renderDocument。
 */
export function renderCells(doc, opts = {}) {
  if (!doc || typeof doc !== 'object') throw new TypeError('renderCells 需要 JSON 对象');
  const words = doc.words;
  if (!Array.isArray(words) || words.length !== 1) {
    throw new Error(
      `renderCells 只处理单词文档；多词请用 renderDocument（实际 ${Array.isArray(words) ? words.length : '非数组'} 词）`,
    );
  }
  const word = words[0];
  return { cells: wordCellsOf(word, 0, opts), grid: GRID_LAYOUT, warnings: [], word, doc };
}

/**
 * 文档 → 多词版面（确定性：同输入必得同版面）。
 * @param {object} doc 机器层文档
 * @param {{columns?:number, maxWidth?:number, cell?:number, gap?:number, pad?:number, wordGap?:number}} [opts]
 *   columns  显式指定列数（与 maxWidth 互斥）
 *   maxWidth 最大版面宽度（px）→ 自动换行算列数；放不下一块时仍排 1 列并在 layout.fits=false 声明
 * @returns {{words:Array<object>, layout:object, grid:string[][], doc:object}}
 */
export function renderDocument(doc, opts = {}) {
  if (!doc || typeof doc !== 'object') throw new TypeError('renderDocument 需要 JSON 对象');
  if (!Array.isArray(doc.words) || doc.words.length === 0) {
    throw new Error('renderDocument 需要 words 数组且至少 1 个词');
  }
  if (opts.columns !== undefined && opts.maxWidth !== undefined) {
    throw new Error('columns 与 maxWidth 互斥：要么显式指定列数，要么让版面按宽度自动换行');
  }

  const cell = opts.cell ?? CELL_SIZE;
  const gap = opts.gap ?? CELL_GAP;
  const pad = opts.pad ?? OUTER_PAD;
  const wordGap = opts.wordGap ?? WORD_GAP;
  const blockW = cell * 3 + gap * 2;
  const blockH = blockW;

  // 自动换行：maxWidth → 能容纳的最多列数（确定性纯算术）
  let wanted;
  if (Number.isFinite(opts.maxWidth)) {
    if (opts.maxWidth <= 0) throw new Error('maxWidth 需要正数');
    wanted = Math.floor((opts.maxWidth - pad * 2 + wordGap) / (blockW + wordGap));
  } else {
    wanted = opts.columns ?? Math.min(doc.words.length, 4);
  }
  const columns = Math.max(1, Math.min(wanted, MAX_COLUMNS, doc.words.length));
  const rows = Math.ceil(doc.words.length / columns);

  const width = pad * 2 + columns * blockW + (columns - 1) * wordGap;
  const height = pad * 2 + rows * blockH + (rows - 1) * wordGap;
  const fits = Number.isFinite(opts.maxWidth) ? width <= opts.maxWidth : true;

  const words = doc.words.map((word, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = pad + col * (blockW + wordGap);
    const y = pad + row * (blockH + wordGap);
    const outer = encodeOuter({
      pragmatics: doc.pragmatics,
      confidence: word.confidence,
      degree: word.degree,
      grounding_id: word.grounding_id,
    });
    return { index, word, cells: wordCellsOf(word, index, opts), outer, x, y, width: blockW, height: blockH };
  });

  const layout = {
    cell, gap, pad, wordGap, blockW, blockH, columns, rows, width, height,
  };
  // layoutExtras=false 复现旧版 payload（旧版 layout 没有 maxWidth/fits 两个字段）。
  if (opts.layoutExtras !== false) {
    layout.maxWidth = Number.isFinite(opts.maxWidth) ? opts.maxWidth : null;
    layout.fits = fits;
  }
  return { words, layout, grid: GRID_LAYOUT, doc };
}

/** 9 格点阵 → 点阵数组（行主序，便于序列化与测试） */
export function flattenCells(cells) {
  return cells.flat();
}

/** 文档版面 → 可序列化的纯数据（用于存档/传输/回解） */
export function flattenDocument(rendered) {
  const { words, layout } = rendered;
  return {
    format: DOC_FORMAT,
    version: DIWEN_VERSION,
    layout,
    words: words.map((w) => ({
      index: w.index,
      x: w.x,
      y: w.y,
      cells: w.cells,
      outer: w.outer,
    })),
  };
}

function assert3x3(cells) {
  return Array.isArray(cells)
    && cells.length === 3
    && cells.every((r) => Array.isArray(r) && r.length === 3);
}

/**
 * 逆向解析：9 格点阵 → 单词语义槽（并校验 S8）。
 * @param {Array<Array<Array<number>>>} cells
 * @returns {{ok:boolean, word:object|null, errors:string[]}}
 */
export function decodeCells(cells) {
  const errors = [];
  if (!assert3x3(cells)) {
    return { ok: false, word: null, errors: ['GRID_SHAPE: 必须是 3×3 点阵'] };
  }

  const word = {};
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const slot = GRID_LAYOUT[r][c];
      const matrix = cells[r][c];
      if (slot === 'S8') continue;
      const value = valueForPattern(slot, matrix);
      if (value === null) errors.push(`${slot}: 图案不在封闭图案集内（未知图案）`);
      else word[SLOT_TO_FIELD[slot]] = value;
    }
  }
  if (errors.length > 0) return { ok: false, word: null, errors, s8: null };

  // 统一按机器层字段顺序输出（s1,s2,s3a,s3b,s4,s5,s6,s7），保证与输入结构可比
  const ordered = {};
  for (const slot of DATA_SLOTS) ordered[SLOT_TO_FIELD[slot]] = word[SLOT_TO_FIELD[slot]];

  const expected = computeS8(ordered);
  const actual = cells[2][2];
  const dist = hamming(expected, actual);
  let s8 = { ok: true, dist: 0, reason: 'CLEAN', culprits: [] };
  if (dist !== 0) {
    // 向后兼容：d138c46 之前生成的文档用的是「加权和 → LCG 点阵」老算法。
    // 老算法命中就不算篡改（只标记 LEGACY），否则才做逐格篡改定位。
    const legacyDist = hamming(s8Matrix(s8Code(ordered)), actual);
    if (legacyDist === 0) {
      s8 = { ok: true, dist: 0, reason: 'LEGACY', culprits: [], legacy: true };
    } else {
      s8 = localizeS8(ordered, actual);
      errors.push(`S8: 校验格不匹配（${describeS8(s8)}）`);
    }
  }

  return { ok: errors.length === 0, word: errors.length === 0 ? ordered : null, errors, s8 };
}

/**
 * S8 检验结果 → 人类可读的篡改定位说明（带格子行列号）。
 * @param {object|null} s8 localizeS8 的返回值
 * @returns {string}
 */
export function describeS8(s8) {
  if (!s8) return 'S8: 未做校验';
  if (s8.reason === 'CLEAN') return 'S8: 校验通过';
  if (s8.reason === 'LEGACY') return 'S8: 校验通过（旧版校验算法，属 d138c46 之前的文档）';
  if (s8.reason === 'SHAPE') return 'S8: 取值或结构非法，无法定位';
  const dataHits = s8.culprits.filter((c) => c.kind === 'DATA_CELL');
  const rowHits = s8.culprits.filter((c) => c.kind === 'S8_ROW');
  const parts = [];
  if (dataHits.length > 0) {
    const desc = dataHits.map((c) => {
      const pos = SLOT_POSITION[c.slot];
      return `${c.slot}（行 ${pos.row + 1} 列 ${pos.col + 1}）观测值 ${c.observed}，应为 ${c.value}`;
    });
    parts.push(`数据格被改：${desc.join('；')}`);
  }
  if (rowHits.length > 0) {
    const desc = rowHits.map((c) => `第 ${c.row + 1} 行（对应 ${c.slot}）`);
    parts.push(`校验格本身被涂抹：${desc.join('；')}`);
  }
  return parts.length > 0 ? `定位：${parts.join(' / ')}` : `定位：${s8.reason}`;
}

/** 完整往返：单词 JSON → cells → JSON */
export function roundTripWord(word) {
  const doc = { reasoning: '', words: [word] };
  const { cells } = renderCells(doc);
  const back = decodeCells(cells);
  return { ok: back.ok, word: back.word, errors: back.errors, cells };
}

/**
 * 文档级逆向解析。
 * 接受三种输入：① 3×3 点阵（单词）② {cells:3×3} ③ {words:[{cells}|3×3...]} / flattenDocument 产物
 * @returns {{ok:boolean, words:Array<object>, errors:string[]}}
 */
export function decodeDocument(input) {
  let groups = [];
  if (assert3x3(input)) {
    groups = [{ cells: input, index: 0 }];
  } else if (input && assert3x3(input.cells)) {
    groups = [{ cells: input.cells, index: 0, outer: input.outer }];
  } else if (input && Array.isArray(input.words)) {
    groups = input.words.map((w, i) => ({
      index: Number.isInteger(w?.index) ? w.index : i,
      cells: w?.cells,
      outer: w?.outer,
    }));
  } else {
    return { ok: false, words: [], errors: ['DOC_SHAPE: 需要 3×3 点阵、{cells} 或 {words:[...]}'] };
  }

  if (groups.length === 0) return { ok: false, words: [], errors: ['DOC_SHAPE: words 为空'] };
  groups.sort((a, b) => a.index - b.index);

  const errors = [];
  const words = [];
  let pragmatics = null;
  for (const g of groups) {
    const res = decodeCells(g.cells);
    if (res.ok) {
      words.push(applyOuterToWord(res.word, g.outer));
      if (pragmatics === null && g.outer) {
        const d = decodeOuter(g.outer);
        if (d.pragmatics && Object.keys(d.pragmatics).length) pragmatics = d.pragmatics;
      }
    } else errors.push(...res.errors.map((e) => `words[${g.index}] ${e}`));
  }
  return { ok: errors.length === 0, words, pragmatics, errors };
}

/** 把外环描述符里可恢复的字段贴回机器层词对象（只贴存在项，不填缺省） */
function applyOuterToWord(word, outer) {
  if (!outer) return word;
  const out = { ...word };
  if (outer.confidence && typeof outer.confidence === 'object') {
    out.confidence = { lower: outer.confidence.lower, upper: outer.confidence.upper };
  }
  if (typeof outer.degree === 'number') {
    out.degree = outer.degree;
  }
  if (outer.grounding?.present && typeof outer.grounding.id === 'string') {
    out.grounding_id = outer.grounding.id;
  }
  return out;
}

/** 完整往返：文档 JSON → 版面 → JSON */
export function roundTripDocument(doc, opts = {}) {
  const rendered = renderDocument(doc, opts);
  const payload = flattenDocument(rendered);
  const back = decodeDocument(payload);
  return {
    ok: back.ok,
    words: back.words,
    errors: back.errors,
    layout: rendered.layout,
    payload,
  };
}

// --- SVG 输出 -----------------------------------------------------------
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function matrixToRects(matrix, x0, y0, cell) {
  const n = matrix.length;
  const px = cell / n;
  const parts = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!matrix[r][c]) continue;
      parts.push(`<rect x="${(x0 + c * px).toFixed(2)}" y="${(y0 + r * px).toFixed(2)}" width="${px.toFixed(2)}" height="${px.toFixed(2)}"/>`);
    }
  }
  return parts.join('');
}

/** 外环标记（§4.4）：由描述符确定性绘制，可被 parseOuterSvg 读回 */
function renderOuter(word, doc, w, h) {
  const desc = encodeOuter({
    pragmatics: doc?.pragmatics,
    confidence: word?.confidence,
    grounding_id: word?.grounding_id,
  });
  return renderOuterSpec(desc, w, h);
}

/**
 * 渲染为 SVG（支持多词文档）。
 * @param {object} doc JSON 文档
 * @param {{background?:string, dark?:boolean, title?:string, columns?:number, cell?:number}} opts
 */
export function toSVG(doc, opts = {}) {
  const rendered = renderDocument(doc, opts);
  const { layout, words } = rendered;
  const { cell, gap, width, height, pad } = layout;
  const dark = opts.dark === true;
  const ink = dark ? '#f5f5f5' : '#111';

  const groups = [];
  for (const item of words) {
    groups.push(`  <g class="word" data-index="${item.index}" transform="translate(${item.x} ${item.y})">`);
    // 词块外框
    groups.push(`    <rect class="frame" x="0" y="0" width="${item.width}" height="${item.height}" fill="none" stroke="#111" stroke-width="1.5"/>`);
    groups.push(`    ${renderOuterSpec(item.outer, item.width, item.height)}`);
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        const x = c * (cell + gap);
        const y = r * (cell + gap);
        const slot = GRID_LAYOUT[r][c];
        groups.push(`    <g class="cell" data-slot="${slot}" data-row="${r}" data-col="${c}" data-word="${item.index}">`);
        groups.push(`      <rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="none" stroke="#999" stroke-width="1"/>`);
        groups.push(`      <g fill="${ink}">${matrixToRects(item.cells[r][c], x, y, cell)}</g>`);
        groups.push('    </g>');
      }
    }
    groups.push('  </g>');
  }

  const bg = opts.background ?? (dark ? '#111' : '#fff');
  const header = `<?xml version="1.0" encoding="UTF-8"?>`;
  const label = esc(opts.title ?? `迪文 ${words.length} 词`);

  return `${header}
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}" data-words="${words.length}">
  <title>${label}</title>
  <metadata>{"generator":"diwen-render","version":"${DIWEN_VERSION}","slots":${JSON.stringify(READING_ORDER)},"columns":${layout.columns},"words":${words.length}}</metadata>
  <rect x="0" y="0" width="${width}" height="${height}" fill="${bg}"/>
  <rect class="outer" x="2" y="2" width="${width - 4}" height="${height - 4}" fill="none" stroke="#111" stroke-width="2"/>
${groups.join('\n')}
</svg>
`;
}

/** ASCII 预览（终端/测试用），按版面行主序拼出每个词块 */
export function toAscii(doc, opts = {}, on = '█', off = '·') {
  // 兼容旧签名 toAscii(doc, on, off)
  if (typeof opts === 'string') {
    const legacyOn = opts;
    const legacyOff = arguments.length >= 3 ? on : off;
    opts = {};
    on = legacyOn;
    off = legacyOff;
  }
  const rendered = renderDocument(doc, opts);
  const { words, layout } = rendered;
  const lines = [];

  for (let row = 0; row < layout.rows; row += 1) {
    const rowWords = words.filter((w) => Math.floor(w.index / layout.columns) === row);
    const blocks = rowWords.map((item) => {
      const out = [];
      for (let r = 0; r < 3; r += 1) {
        const cellLines = item.cells[r].map((m) => m.map((line) => line.map((v) => (v ? on : off)).join('')));
        const height = Math.max(...cellLines.map((b) => b.length));
        for (let i = 0; i < height; i += 1) {
          out.push(cellLines.map((b) => b[i] ?? ' '.repeat((b[0] ?? '').length)).join(' '));
        }
      }
      return out;
    });
    const h = Math.max(...blocks.map((b) => b.length));
    for (let i = 0; i < h; i += 1) {
      lines.push(blocks.map((b) => b[i] ?? ' '.repeat(b[0].length)).join('   '));
    }
    lines.push('');
  }
  return lines.join('\n');
}

export { glyphToAscii };
