// SVG → 文档完整逆向（decodeSVG）
//
// 定位：第 3 项 segment.js 只回答「几个词块、在哪」，本模块继续往下读：
//   词块外框内 9 个格子的相对位置 → 每格内像素级点阵 → 图案查表 → 词对象 → 文档。
// 坐标全部由几何（绝对坐标 + 格间距）反推，不依赖 data-slot / data-row 等提示属性。
// 外环（语用/力度/置信/接地）按 SVG 片段解析，缺失时如实留空。
import { parseSvgGeometry, segmentRects } from './segment.js';
import { CELL_SIZE, CELL_GAP, decodeCells } from './index.js';
import { parseOuterSvg, decodeOuter } from './outer.js';

const TOL = 0.5;

/** 取矩形内（严格内部）的所有矩形 */
function insideOf(rects, x, y, w, h, tol) {
  return rects.filter((r) => r.x >= x - tol && r.y >= y - tol
    && r.x + r.w <= x + w + tol && r.y + r.h <= y + h + tol);
}

/**
 * 推断单格显示边长：词块内「恰出现 9 次」的最大正方形边长即格边长。
 * （像素点阵块数量随图案变化，只有 9 个格框恒为 9 个）
 */
export function inferCellSize(block, rects, tol = TOL) {
  const inside = insideOf(rects, block.x, block.y, block.width, block.height, tol)
    .filter((r) => Math.abs(r.w - r.h) <= tol && r.w < block.width - tol);
  const counts = new Map();
  for (const r of inside) {
    const key = Math.round(r.w * 100) / 100;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const nine = [...counts.entries()].filter(([, n]) => n === 9).map(([s]) => s);
  return nine.length ? Math.max(...nine) : null;
}

/** 单格内的像素矩形 → 点阵（n×n，n 由像素块边长反推） */
export function matrixAt(x0, y0, cell, rects, tol = TOL) {
  const pixels = insideOf(rects, x0, y0, cell, cell, tol).filter((r) => r.w < cell - tol);
  if (pixels.length === 0) return null;
  // 取最频繁的方块边长作像素块边长（外环 notch 12px、刻度线等装饰会被滤掉）
  const counts = new Map();
  for (const r of pixels) {
    if (Math.abs(r.w - r.h) > tol) continue;
    const key = Math.round(r.w * 100) / 100;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const px = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const n = Math.round(cell / px);
  if (!Number.isInteger(n) || n < 2 || n > 24) return null;
  const blocks = pixels.filter((r) => Math.abs(r.w - px) <= tol && Math.abs(r.h - px) <= tol);
  const matrix = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const r of blocks) {
    const col = Math.round((r.x - x0) / px);
    const row = Math.round((r.y - y0) / px);
    if (row < 0 || row >= n || col < 0 || col >= n) continue;
    matrix[row][col] = 1;
  }
  return matrix;
}

/** 从整幅 SVG 里按词切出片段（供外环解析用；切不到就返回整幅） */
function wordFragments(svgText) {
  const out = [];
  const re = /<g class="word"[^>]*data-index="(\d+)"[^>]*>([\s\S]*?)\n  <\/g>/g;
  let m;
  while ((m = re.exec(svgText)) !== null) out.push({ index: Number(m[1]), text: m[2] });
  return out;
}

/**
 * 整幅 SVG → 机器层文档（完整逆向）。
 * @param {string} svgText
 * @param {{cell?:number, gap?:number, blockW?:number}} [opts]
 * @returns {{ok:boolean, doc:object|null, words:Array, layout:object, anomalies:object, errors:string[]}}
 */
export function decodeSVG(svgText, opts = {}) {
  const errors = [];
  const geo = parseSvgGeometry(svgText);
  if (!geo.rects.length) {
    return {
      ok: false, doc: null, words: [], layout: { rows: 0, columns: 0 },
      anomalies: { missing: [], overlaps: [], duplicates: [] },
      errors: ['NO_RECTS: 图里没有任何矩形'],
    };
  }

  const segOpts = {};
  if (Number.isFinite(geo.width)) segOpts.canvasW = geo.width;
  if (Number.isFinite(geo.height)) segOpts.canvasH = geo.height;
  if (Number.isFinite(opts.blockW)) segOpts.blockW = opts.blockW;
  const seg = segmentRects(geo.rects, segOpts);

  if (seg.blocks.length === 0) {
    return {
      ok: false, doc: null, words: [], layout: { rows: 0, columns: 0 },
      anomalies: { missing: [], overlaps: [], duplicates: [] },
      errors: [...seg.errors, 'NO_BLOCKS: 图上没有可识别的词块'],
    };
  }

  // 格边长与间距：先按几何推断，允许显式覆盖
  const cell = opts.cell ?? inferCellSize(seg.blocks[0], geo.rects) ?? CELL_SIZE;
  const gap = opts.gap ?? (seg.blocks[0].width - cell * 3) / 2;
  if (!(gap >= 0)) errors.push(`GEOMETRY: 格数与外框不匹配（cell=${cell}, blockW=${seg.blocks[0].width}）`);

  const frags = wordFragments(String(svgText));
  const words = [];
  const outers = [];

  for (const block of seg.blocks) {
    const cells = [];
    let cellErr = null;
    for (let r = 0; r < 3; r += 1) {
      const row = [];
      for (let c = 0; c < 3; c += 1) {
        const x0 = block.x + c * (cell + gap);
        const y0 = block.y + r * (cell + gap);
        const m = matrixAt(x0, y0, cell, geo.rects);
        if (!m) cellErr = `words[${block.index}] cell(${r},${c}) 没有可读点阵`;
        row.push(m);
      }
      cells.push(row);
    }
    if (cellErr) { errors.push(cellErr); continue; }

    const res = decodeCells(cells);
    if (!res.ok) {
      errors.push(...res.errors.map((e) => `words[${block.index}] ${e}`));
      continue;
    }

    const frag = frags.find((f) => f.index === block.index)?.text ?? (block.index === 0 ? String(svgText) : null);
    const outer = frag ? parseOuterSvg(frag) : null;
    outers.push(outer);

    const decoded = outer ? decodeOuter(outer) : null;
    const word = { ...res.word };
    if (decoded?.confidence && typeof decoded.confidence === 'object'
      && (decoded.confidence.lower > 0 || decoded.confidence.upper > 0)) {
      word.confidence = { lower: decoded.confidence.lower, upper: decoded.confidence.upper };
    }
    if (decoded?.grounding?.present && typeof decoded.grounding.id === 'string') {
      word.grounding_id = decoded.grounding.id;
    }
    words.push(word);
  }

  // 语用类别取第一个成功解析出外环的词
  let pragmatics = null;
  for (const outer of outers) {
    const d = outer ? decodeOuter(outer) : null;
    if (d?.pragmatics && Object.keys(d.pragmatics).length) { pragmatics = d.pragmatics; break; }
  }

  const anomalies = { missing: seg.missing, overlaps: seg.overlaps, duplicates: seg.duplicates };
  if (seg.missing.length) errors.push(`MISSING_BLOCK: 缺 ${seg.missing.length} 块（${seg.missing.map((m) => `${m.row},${m.col}`).join(' ')}）`);
  if (seg.overlaps.length) errors.push(`OVERLAP: ${seg.overlaps.length} 处词块重叠`);
  if (seg.duplicates.length) errors.push(`DUPLICATE_SLOT: ${seg.duplicates.length} 处同槽重复`);

  const doc = errors.length === 0
    ? { reasoning: '', words, ...(pragmatics ? { pragmatics } : {}) }
    : null;

  return {
    ok: errors.length === 0,
    doc,
    words,
    layout: {
      rows: seg.grid.rows,
      columns: seg.grid.columns,
      cell,
      gap,
      blockW: seg.blocks[0].width,
      blockH: seg.blocks[0].height,
      width: geo.width,
      height: geo.height,
    },
    anomalies,
    errors,
  };
}
