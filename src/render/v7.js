// v7 渲染器：概念码文档（diwen-code/1）→ 视觉点阵 → SVG / ASCII
//
// 与 v1 渲染器（src/render/index.js）并列，互不替代：
//   · v1 文档 `diwen-doc/1`：每个词是 3×3 个 9 格图案块，承载 s1..s7 + S8。
//   · v7 文档 `diwen-code/1`：每个词只是一个概念编号（20 bit），
//     由 S3a 12×12（高 12 bit）+ S3b 8×8（低 8 bit）重复码承载。
//
// 不变式（与 v1 同构）：
//   render(decode(render(doc))) === render(doc)
//   decode(render(doc)).id === doc.id（逐词）
//
// 旧 v1 文档不需要迁移：v1 的 (s3a,s3b) 与 v7 编号是两套独立坐标，
// 本模块只处理 v7，v1 仍由 renderDocument 处理。

import { encodeRootCode, decodeRootCode, CODE_FORMAT, CODE_S3A, CODE_S3B, ROOT_SPACE } from '../core/rootcode.js';
import { DIWEN_VERSION } from '../core/constants.js';

export const V7_DOC_FORMAT = CODE_FORMAT;          // 'diwen-code/1'
export const V7_CELL_PX = 8;                        // 单 bit 格显示尺寸
export const V7_CELL_GAP = 2;                       // 格间距
export const V7_BLOCK_GAP = 24;                     // 词块间距
export const V7_OUTER_PAD = 24;                     // 外环留白
export const V7_MAX_COLUMNS = 8;                    // 单行最多词块数
export const V7_BLOCK_W = CODE_S3A * (V7_CELL_PX + V7_CELL_GAP) - V7_CELL_GAP; // 12 格宽
export const V7_BLOCK_H = V7_BLOCK_W;                                          // 词块为正方形

function assertDoc(doc) {
  if (!doc || typeof doc !== 'object') throw new TypeError('v7 文档必须是对象');
  if (!Array.isArray(doc.concepts) || doc.concepts.length === 0) {
    throw new TypeError('v7 文档需要非空 concepts 数组（概念 id 列表）');
  }
  for (const id of doc.concepts) {
    if (!Number.isInteger(id) || id < 0 || id >= ROOT_SPACE) {
      throw new Error('概念 id 超出 0..' + (ROOT_SPACE - 1) + '：' + id);
    }
  }
}

/** 概念 id 列表 → 每词的双块点阵 */
export function v7CellsOf(doc) {
  assertDoc(doc);
  return doc.concepts.map((id, index) => {
    const code = encodeRootCode(id);
    return { index, id, s3a: code.s3a, s3b: code.s3b };
  });
}

/** 每词双块点阵 → 版面（纯算术，无随机） */
export function v7Layout(words, opts = {}) {
  const maxColumns = Number.isInteger(opts.columns) && opts.columns > 0 ? opts.columns : V7_MAX_COLUMNS;
  const columns = Math.min(maxColumns, Math.max(1, words.length));
  const rows = Math.ceil(words.length / columns);
  const width = V7_OUTER_PAD * 2 + columns * V7_BLOCK_W + (columns - 1) * V7_BLOCK_GAP;
  const height = V7_OUTER_PAD * 2 + rows * V7_BLOCK_H + (rows - 1) * V7_BLOCK_GAP;
  const placed = words.map((w, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    return {
      ...w,
      col,
      row,
      x: V7_OUTER_PAD + col * (V7_BLOCK_W + V7_BLOCK_GAP),
      y: V7_OUTER_PAD + row * (V7_BLOCK_H + V7_BLOCK_GAP),
    };
  });
  return { columns, rows, width, height, words: placed };
}

export function v7RenderDocument(doc, opts = {}) {
  return v7Layout(v7CellsOf(doc), opts);
}

/** 版面 → SVG（逐字节确定） */
export function v7ToSVG(doc, opts = {}) {
  const rendered = v7RenderDocument(doc, opts);
  const { width, height, words, columns } = rendered;
  const bg = opts.background || '#ffffff';
  const ink = opts.ink || '#111111';
  const step = V7_CELL_PX + V7_CELL_GAP;
  const groups = words.map((w) => {
    const bits = [];
    for (let r = 0; r < CODE_S3A; r += 1) {
      for (let c = 0; c < CODE_S3A; c += 1) {
        if (w.s3a[r][c]) {
          bits.push(`<rect x="${w.x + c * step}" y="${w.y + r * step}" width="${V7_CELL_PX}" height="${V7_CELL_PX}" fill="${ink}"/>`);
        }
      }
    }
    const bY = w.y + V7_BLOCK_W + V7_CELL_GAP * 2; // S3b 在主块下方
    for (let r = 0; r < CODE_S3B; r += 1) {
      for (let c = 0; c < CODE_S3B; c += 1) {
        if (w.s3b[r][c]) {
          bits.push(`<rect x="${w.x + c * step}" y="${bY + r * step}" width="${V7_CELL_PX}" height="${V7_CELL_PX}" fill="${ink}"/>`);
        }
      }
    }
    return `<g class="concept" data-index="${w.index}" data-x="${w.x}" data-y="${w.y}">${bits.join('')}</g>`;
  }).join('\n');
  const meta = JSON.stringify({ generator: 'diwen-render-v7', version: DIWEN_VERSION, format: V7_DOC_FORMAT, columns, words: words.length });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <metadata>${meta}</metadata>
  <rect x="0" y="0" width="${width}" height="${height}" fill="${bg}"/>
  <rect class="outer" x="2" y="2" width="${width - 4}" height="${height - 4}" fill="none" stroke="${ink}" stroke-width="2"/>
${groups}
</svg>
`;
}

/** 每词点阵 → 概念 id（多数表决，可容错） */
export function v7DecodeWord(word) {
  return decodeRootCode(word.s3a, word.s3b);
}

/** 版面/词阵 → 概念 id 列表 + 逐词纠错信息 */
export function v7DecodeDocument(input) {
  const words = Array.isArray(input) ? input : (input && Array.isArray(input.words) ? input.words : null);
  if (!words) throw new TypeError('v7 解码需要词阵或含 words 的版面对象');
  const concepts = [];
  const report = [];
  for (const w of words) {
    const r = decodeRootCode(w.s3a, w.s3b);
    concepts.push(r.id);
    report.push({ index: w.index, id: r.id, ok: r.ok, uncertainBits: r.uncertainBits, correctedCells: r.correctedCells });
  }
  return { format: V7_DOC_FORMAT, concepts, report };
}

/** 往返：渲染 → 解码，返回是否与原概念列表一致 */
export function v7RoundTrip(doc, opts = {}) {
  const rendered = v7RenderDocument(doc, opts);
  const back = v7DecodeDocument(rendered);
  const same = back.concepts.length === doc.concepts.length
    && back.concepts.every((id, i) => id === doc.concepts[i]);
  return { ok: same, concepts: back.concepts, report: back.report, rendered };
}

/** 校验并生成 v7 文档对象 */
export function v7DocumentOf(concepts, meta = {}) {
  const doc = { format: V7_DOC_FORMAT, concepts: concepts.slice() };
  if (meta.lang) doc.lang = meta.lang;
  if (meta.source) doc.source = meta.source;
  assertDoc(doc);
  return doc;
}

/** ASCII 预览（终端/测试用） */
export function v7ToAscii(doc, on = '█', off = '·') {
  const rendered = v7RenderDocument(doc);
  const lines = [];
  for (const w of rendered.words) {
    for (let r = 0; r < CODE_S3A; r += 1) {
      lines.push(w.s3a[r].map((v) => (v ? on : off)).join(''));
    }
    lines.push('');
    for (let r = 0; r < CODE_S3B; r += 1) {
      lines.push(w.s3b[r].map((v) => (v ? on : off)).join(''));
    }
    lines.push('');
  }
  return lines.join('\n');
}
