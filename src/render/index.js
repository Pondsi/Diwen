// 9 格渲染与逆向解析（规格 §4.4 / §4.5）
//
// 前向：JSON → 9 格图案 → SVG / ASCII
// 逆向：图案矩阵 → 逐格查封闭图案集 → JSON
// 不变式：render(decode(render(json))) === render(json)（逐像素相同）
//
// S8 只存在于视觉层（第 9 格右下），由前 8 格确定性计算，不进 JSON。
import {
  GRID_LAYOUT, READING_ORDER, SLOT_TO_FIELD, DATA_SLOTS,
  PRAGMATIC_CLASSES, DIWEN_VERSION,
} from '../core/constants.js';
import { computeS8, hamming, verifyS8 } from '../core/s8.js';
import { patternFor, valueForPattern, SLOT_VALUES } from './pattern.js';
import { glyphToAscii } from '../glyph/primitives.js';

export const CELL_SIZE = 72;   // 单格显示尺寸（CSS px）
export const CELL_GAP = 6;     // 格间距
export const OUTER_PAD = 28;   // 外环留白
export const CORNER_SIZE = 12; // 角标尺寸

/** 8 个数据槽的取值提取（S8 不参与） */
export function slotsOf(word) {
  const out = {};
  for (const slot of DATA_SLOTS) out[slot] = word[SLOT_TO_FIELD[slot]];
  return out;
}

/**
 * JSON → 9 格点阵（含 S8）。
 * @returns {{cells: Array<Array<Array<number>>>, grid: string[][], warnings: string[]}}
 */
export function renderCells(doc) {
  if (!doc || typeof doc !== 'object') throw new TypeError('renderCells 需要 JSON 对象');
  const words = doc.words;
  if (!Array.isArray(words) || words.length !== 1) {
    throw new Error(`渲染目前支持单词文档（words 长度必须为 1），实际 ${Array.isArray(words) ? words.length : '非数组'}`);
  }
  const word = words[0];
  const warnings = [];

  const bySlot = new Map();
  for (const slot of DATA_SLOTS) {
    const value = word[SLOT_TO_FIELD[slot]];
    if (value === undefined) throw new Error(`words[0].${SLOT_TO_FIELD[slot]} 缺失`);
    bySlot.set(slot, patternFor(slot, value));
  }
  bySlot.set('S8', computeS8(word));

  const cells = GRID_LAYOUT.map((row) => row.map((slot) => bySlot.get(slot)));
  return { cells, grid: GRID_LAYOUT, warnings, word, doc };
}

/** 9 格点阵 → 点阵数组（行主序，便于序列化与测试） */
export function flattenCells(cells) {
  return cells.flat();
}

/**
 * 逆向解析：9 格点阵 → 单词语义槽（并校验 S8）。
 * @param {Array<Array<Array<number>>>} cells
 * @returns {{ok:boolean, word:object|null, errors:string[]}}
 */
export function decodeCells(cells) {
  const errors = [];
  if (!Array.isArray(cells) || cells.length !== 3 || cells.some((r) => !Array.isArray(r) || r.length !== 3)) {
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
  if (errors.length > 0) return { ok: false, word: null, errors };

  // 统一按机器层字段顺序输出（s1,s2,s3a,s3b,s4,s5,s6,s7），保证与输入结构可比
  const ordered = {};
  for (const slot of DATA_SLOTS) ordered[SLOT_TO_FIELD[slot]] = word[SLOT_TO_FIELD[slot]];

  const expected = computeS8(ordered);
  const actual = cells[2][2];
  const dist = hamming(expected, actual);
  if (dist !== 0) errors.push(`S8: 校验格不匹配（汉明距离 ${dist}，期望 0）`);

  return { ok: errors.length === 0, word: errors.length === 0 ? ordered : null, errors };
}

/** 完整往返：JSON → cells → JSON */
export function roundTripWord(word) {
  const doc = { reasoning: '', words: [word] };
  const { cells } = renderCells(doc);
  const back = decodeCells(cells);
  return { ok: back.ok, word: back.word, errors: back.errors, cells };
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

/** 外环标记（§4.4）：右上语用类别、右下语用力、左下置信中值、左上接地 */
function renderOuter(word, doc, w, h) {
  const parts = [];
  const prag = doc.pragmatics ?? {};

  // 左上：固定方向缺口（始终存在）
  parts.push(`<rect class="notch" x="0" y="0" width="${CORNER_SIZE}" height="${CORNER_SIZE}" fill="#fff"/>`);

  // 右上：小三角形，形状编码语用类别
  if (prag.class) {
    const idx = PRAGMATIC_CLASSES.indexOf(prag.class);
    if (idx >= 0) {
      const cx = w - CORNER_SIZE - 6;
      const sides = 3 + idx; // 3..7 边形 → 用旋转多边形表示类别
      const pts = [];
      for (let i = 0; i < sides; i += 1) {
        const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
        pts.push(`${(cx + 8 * Math.cos(a)).toFixed(2)},${(6 + 8 + 8 * Math.sin(a)).toFixed(2)}`);
      }
      parts.push(`<polygon class="prag-class" points="${pts.join(' ')}"/>`);
    }
  }

  // 右下：小圆，填充编码语用力度（force 字符串哈希成 5 档填充）
  if (prag.force) {
    const level = [...String(prag.force)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 5;
    const cx = w - CORNER_SIZE - 8;
    const cy = h - CORNER_SIZE - 8;
    parts.push(`<circle class="prag-force" cx="${cx}" cy="${cy}" r="7" data-force-level="${level}" fill="${level === 0 ? 'none' : '#111'}" fill-opacity="${(level / 5).toFixed(2)}"/>`);
  }

  // 左下：短竖条，高度编码置信区间中值
  if (word?.confidence) {
    const { lower = 0, upper = 1 } = word.confidence;
    const mid = (Number(lower) + Number(upper)) / 2;
    const barH = Math.max(2, Math.round(mid * 18));
    parts.push(`<rect class="confidence" x="10" y="${h - 10 - barH}" width="4" height="${barH}"/>`);
  }

  // 左上角外侧：小方块（grounding_id 存在时）
  if (word?.grounding_id) {
    parts.push(`<rect class="grounding" x="${CORNER_SIZE + 2}" y="2" width="8" height="8"/>`);
  }

  return parts.join('\n  ');
}

/**
 * 渲染为 SVG。
 * @param {object} doc JSON 文档
 * @param {{background?:string, dark?:boolean, title?:string}} opts
 */
export function toSVG(doc, opts = {}) {
  const { cells } = renderCells(doc);
  const gap = opts.gap ?? CELL_GAP;
  const cell = opts.cell ?? CELL_SIZE;
  const pad = opts.pad ?? OUTER_PAD;
  const w = pad * 2 + cell * 3 + gap * 2;
  const h = w;

  const rows = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const x = pad + c * (cell + gap);
      const y = pad + r * (cell + gap);
      const slot = GRID_LAYOUT[r][c];
      rows.push(`  <g class="cell" data-slot="${slot}" data-row="${r}" data-col="${c}">`);
      rows.push(`    <rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="none" stroke="#999" stroke-width="1"/>`);
      rows.push(`    <g fill="${opts.dark ? '#f5f5f5' : '#111'}">${matrixToRects(cells[r][c], x, y, cell)}</g>`);
      rows.push('  </g>');
    }
  }

  const bg = opts.background ?? '#fff';
  const header = `<?xml version="1.0" encoding="UTF-8"?>`;

  return `${header}
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="迪文 ${esc(opts.title ?? 'word')}">
  <title>${esc(opts.title ?? '迪文')}</title>
  <metadata>{"generator":"diwen-render","version":"${DIWEN_VERSION}","slots":${JSON.stringify(READING_ORDER)}}</metadata>
  <rect x="0" y="0" width="${w}" height="${h}" fill="${bg}"/>
  <rect x="2" y="2" width="${w - 4}" height="${h - 4}" fill="none" stroke="#111" stroke-width="2"/>
  ${renderOuter(doc.words?.[0], doc, w, h)}
${rows.join('\n')}
</svg>
`;
}

/** ASCII 预览（终端/测试用），按行主序拼出 3×3 格 */
export function toAscii(doc, on = '█', off = '·') {
  const { cells } = renderCells(doc);
  const rows = [];
  for (let r = 0; r < 3; r += 1) {
    const blocks = cells[r].map((m) => m.map((line) => line.map((v) => (v ? on : off)).join('')));
    const height = Math.max(...blocks.map((b) => b.length));
    for (let i = 0; i < height; i += 1) {
      rows.push(blocks.map((b) => b[i] ?? ' '.repeat((b[0] ?? '').length)).join(' '));
    }
    rows.push('');
  }
  return rows.join('\n');
}

export { glyphToAscii };
