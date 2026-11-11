// 整幅位图几何分词切块（纯几何，无 OCR）
//
// 输入：整幅 SVG 文本，或矩形列表（可来自任意位图轮廓/连通域分析器）。
// 只用外框尺寸、格间距、画布几何反推 N 个词块位置，不读任何语义内容。
// 检测：缺块（网格空槽且后续仍有词块）、重叠（外框相交）、同槽重复。
//
// 几何约定（与 render/index.js 一致）：
//   画布宽 = 2*pad + columns*blockW + (columns-1)*wordGap
//   词块 x = pad + col*(blockW + wordGap)，y 同理。
import { CELL_SIZE, CELL_GAP, OUTER_PAD, WORD_GAP } from './index.js';

export const SEGMENT_TOL = 0.5;

/** SVG 属性串 → 对象 */
function parseAttrs(tag) {
  const out = {};
  const re = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(tag)) !== null) out[m[1]] = m[2];
  return out;
}

/**
 * 解析 SVG 几何：根画布尺寸 + 全部 rect 的绝对坐标。
 * 按 token 顺序维护 <g translate> 栈，把局部坐标换算为绝对坐标。
 * @param {string} svgText
 * @returns {{width:number|null, height:number|null, rects:Array<{x:number,y:number,w:number,h:number}>}}
 */
export function parseSvgGeometry(svgText) {
  const text = String(svgText);
  const svgTag = /<svg\b[^>]*>/.exec(text);
  const root = svgTag ? parseAttrs(svgTag[0]) : {};
  const width = Number.parseFloat(root.width);
  const height = Number.parseFloat(root.height);

  const stack = [{ x: 0, y: 0 }];
  const rects = [];
  const tokenRe = /<g\b[^>]*>|<\/g>|<rect\b[^>]*\/?>/g;
  let m;
  while ((m = tokenRe.exec(text)) !== null) {
    const tok = m[0];
    if (tok.startsWith('</g')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (tok.startsWith('<g')) {
      const a = parseAttrs(tok);
      const t = /translate\(\s*(-?[\d.]+)(?:[ ,]+(-?[\d.]+))?/.exec(a.transform || '');
      const dx = t ? Number.parseFloat(t[1]) : 0;
      const dy = t && t[2] !== undefined ? Number.parseFloat(t[2]) : 0;
      const top = stack[stack.length - 1];
      stack.push({ x: top.x + dx, y: top.y + dy });
      continue;
    }
    const a = parseAttrs(tok);
    const x = Number.parseFloat(a.x ?? '0');
    const y = Number.parseFloat(a.y ?? '0');
    const w = Number.parseFloat(a.width ?? '0');
    const h = Number.parseFloat(a.height ?? '0');
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    const top = stack[stack.length - 1];
    rects.push({ x: top.x + x, y: top.y + y, w, h });
  }
  return { width: Number.isFinite(width) ? width : null, height: Number.isFinite(height) ? height : null, rects };
}

/**
 * 从矩形几何反推词块外框边长（不给 opts.blockW 时用）。
 * 规则：正方形 A 内含 ≥9 个同尺寸小方块（3×3 格），取最大的候选。
 * 画布底/外圈因为内含尺寸混杂或小方块不足 9 个而被排除。
 * @returns {number|null}
 */
export function inferFrameSize(rects, tol = SEGMENT_TOL) {
  const candidates = [];
  for (const a of rects) {
    if (Math.abs(a.w - a.h) > tol) continue;
    const inner = rects.filter((b) => b !== a
      && b.x >= a.x - tol && b.y >= a.y - tol
      && b.x + b.w <= a.x + a.w + tol && b.y + b.h <= a.y + a.h + tol
      && (b.w < a.w - tol || b.h < a.h - tol));
    if (inner.length < 9) continue;
    const maxSize = Math.max(...inner.map((b) => b.w));
    if (maxSize <= a.w * 0.2 || maxSize >= a.w * 0.9) continue;
    const same = inner.filter((b) => Math.abs(b.w - maxSize) <= tol && Math.abs(b.h - maxSize) <= tol);
    if (same.length >= 9) candidates.push(a.w);
  }
  return candidates.length ? Math.max(...candidates) : null;
}

/**
 * 几何分词切块：矩形列表 → 词块位置 + 缺块/重叠检测。
 * @param {Array<{x:number,y:number,w:number,h:number}>} rects 绝对坐标矩形
 * @param {{blockW?:number, blockH?:number, canvasW?:number, canvasH?:number, pad?:number, wordGap?:number, tol?:number}} [opts]
 * @returns {{ok:boolean, blocks:Array, grid:{rows:number,columns:number}, missing:Array, overlaps:Array, duplicates:Array, errors:string[], frameSize:{width:number,height:number}, spacing:{dx:number,dy:number}, canvas:{width:number|null,height:number|null}}}
 */
export function segmentRects(rects, opts = {}) {
  if (!Array.isArray(rects)) throw new TypeError('segmentRects 需要矩形数组');
  const tol = opts.tol ?? SEGMENT_TOL;
  const pad = opts.pad ?? OUTER_PAD;
  const wordGap = opts.wordGap ?? WORD_GAP;
  const blockW = opts.blockW ?? inferFrameSize(rects, tol) ?? (CELL_SIZE * 3 + CELL_GAP * 2);
  const blockH = opts.blockH ?? blockW;
  const canvasW = Number.isFinite(opts.canvasW) ? opts.canvasW : null;
  const canvasH = Number.isFinite(opts.canvasH) ? opts.canvasH : null;

  const frames = rects.filter((r) => Math.abs(r.w - blockW) <= tol && Math.abs(r.h - blockH) <= tol);
  if (frames.length === 0) {
    return {
      ok: false, blocks: [], grid: { rows: 0, columns: 0 }, missing: [], overlaps: [], duplicates: [],
      errors: ['NO_FRAMES: 未找到词块外框矩形'],
      frameSize: { width: blockW, height: blockH },
      spacing: { dx: null, dy: null },
      canvas: { width: canvasW, height: canvasH },
    };
  }

  const pitchX0 = blockW + wordGap;
  const pitchY0 = blockH + wordGap;

  // 网格列/行数：观测值与画布几何取大者（画布能揭示「中间缺块」造成的假小网格）
  let columns = Math.max(...frames.map((f) => Math.round((f.x - pad) / pitchX0))) + 1;
  let rows = Math.max(...frames.map((f) => Math.round((f.y - pad) / pitchY0))) + 1;
  if (canvasW !== null) columns = Math.max(columns, Math.max(1, Math.round((canvasW - 2 * pad + wordGap) / pitchX0)));
  if (canvasH !== null) rows = Math.max(rows, Math.max(1, Math.round((canvasH - 2 * pad + wordGap) / pitchY0)));

  const pitchX = (columns > 1 && canvasW !== null) ? (canvasW - 2 * pad - blockW) / (columns - 1) : pitchX0;
  const pitchY = (rows > 1 && canvasH !== null) ? (canvasH - 2 * pad - blockH) / (rows - 1) : pitchY0;

  const clamp = (v, n) => Math.min(Math.max(v, 0), n - 1);
  const slots = new Map(); // "r,c" → [frameIndex...]
  const blocks = frames.map((f, i) => {
    const col = clamp(Math.round((f.x - pad) / pitchX), columns);
    const row = clamp(Math.round((f.y - pad) / pitchY), rows);
    const key = `${row},${col}`;
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key).push(i);
    return {
      index: i, row, col, x: f.x, y: f.y, width: f.w, height: f.h,
      expectedX: pad + col * pitchX, expectedY: pad + row * pitchY,
    };
  });

  // 阅读顺序（左→右、上→下）重排编号
  blocks.sort((a, b) => (a.row - b.row) || (a.col - b.col) || (a.index - b.index));
  blocks.forEach((b, i) => { b.index = i; });

  // 缺块：网格空槽，且行主序之后仍有词块（尾部自然空缺不算）
  const occupied = new Set([...slots.keys()]);
  const missing = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns; c += 1) {
      const key = `${r},${c}`;
      if (occupied.has(key)) continue;
      let after = false;
      for (const k of occupied) {
        const [kr, kc] = k.split(',').map(Number);
        if (kr > r || (kr === r && kc > c)) { after = true; break; }
      }
      if (after) missing.push({ row: r, col: c, x: pad + c * pitchX, y: pad + r * pitchY });
    }
  }

  // 重叠：外框两两相交（面积 > 0）
  const overlaps = [];
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i]; const b = blocks[j];
      const ix = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const iy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ix > tol && iy > tol) overlaps.push({ a: a.index, b: b.index, overlapW: ix, overlapH: iy });
    }
  }

  // 同槽重复
  const duplicates = [...slots.entries()]
    .filter(([, idxs]) => idxs.length > 1)
    .map(([key]) => {
      const [row, col] = key.split(',').map(Number);
      return { row, col, indices: blocks.filter((b) => b.row === row && b.col === col).map((b) => b.index) };
    });

  const errors = [];
  if (frames.length > rows * columns) errors.push(`FRAME_OVERFLOW: 外框数 ${frames.length} 超出网格 ${rows}×${columns}`);

  return {
    ok: errors.length === 0 && missing.length === 0 && overlaps.length === 0 && duplicates.length === 0,
    blocks,
    grid: { rows, columns },
    missing,
    overlaps,
    duplicates,
    errors,
    frameSize: { width: blockW, height: blockH },
    spacing: { dx: pitchX, dy: pitchY },
    canvas: { width: canvasW, height: canvasH },
  };
}

/**
 * 整幅 SVG → 几何分词切块。
 * @param {string} svgText
 * @param {object} [opts] 同 segmentRects；canvasW/canvasH 缺省从 <svg> 根取。
 */
export function segmentSvg(svgText, opts = {}) {
  const geo = parseSvgGeometry(svgText);
  const merged = { ...opts };
  if (merged.canvasW === undefined && Number.isFinite(geo.width)) merged.canvasW = geo.width;
  if (merged.canvasH === undefined && Number.isFinite(geo.height)) merged.canvasH = geo.height;
  return segmentRects(geo.rects, merged);
}
