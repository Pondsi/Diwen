// 结构视图：把机器层的 scope 树与 relations 边画成 SVG。
//
// 定位：这是**人类辅助视图**，不是机器层格式。
//   · 9 格图仍是"一个词怎么读"；
//   · 结构图回答"词与词怎么连"（从句、共指、因果、证据）。
// 二者都从同一份 JSON 派生，互不回写。

const NODE_W = 148;
const NODE_H = 58;
const GAP_X = 64;
const GAP_Y = 74;
const MARGIN = 32;
const HEADER_H = 52;

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function nodeId(w, i) {
  return w && typeof w === 'object' && typeof w.wid === 'string' ? w.wid : 'w' + i;
}

function wordLabel(w, i) {
  const id = nodeId(w, i);
  const pair = (Number.isInteger(w.s3a) ? w.s3a : '?') + '-' + (Number.isInteger(w.s3b) ? w.s3b : '?');
  const role = w.s6 || '?';
  const ref = w.ref && w.ref.id ? ' · ' + w.ref.id : '';
  return { id, pair, role, ref };
}

/**
 * 渲染结构视图。
 * @param {object} doc 迪文文档
 * @param {{columns?:number, title?:string}} opts
 */
export function toStructureSVG(doc, opts = {}) {
  const words = Array.isArray(doc && doc.words) ? doc.words : [];
  const cols = Math.max(1, Math.min(opts.columns ?? Math.min(words.length || 1, 4), Math.max(words.length, 1)));
  const rows = Math.max(1, Math.ceil(words.length / cols));
  const width = MARGIN * 2 + cols * NODE_W + (cols - 1) * GAP_X;
  const height = MARGIN * 2 + HEADER_H + rows * NODE_H + (rows - 1) * GAP_Y;

  const pos = new Map();
  words.forEach((w, i) => {
    const x = MARGIN + (i % cols) * (NODE_W + GAP_X);
    const y = MARGIN + HEADER_H + Math.floor(i / cols) * (NODE_H + GAP_Y);
    pos.set(nodeId(w, i), { x, y, i, w });
  });

  const edges = [];
  words.forEach((w, i) => {
    if (w && Number.isInteger(w.scope) && pos.has(nodeId(w, i))) {
      const parent = words[w.scope];
      if (parent !== undefined) edges.push({ from: nodeId(parent, w.scope), to: nodeId(w, i), type: 'SCOPE' });
    }
  });
  for (const e of Array.isArray(doc && doc.relations) ? doc.relations : []) {
    if (e && typeof e.from === 'string' && typeof e.to === 'string') {
      edges.push({ from: e.from, to: e.to, type: e.type || 'REL' });
    }
  }
  edges.sort((a, b) => (a.from + a.to + a.type < b.from + b.to + b.type ? -1 : 1));

  const parts = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">');
  parts.push('<defs><marker id="arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 z" fill="#555"/></marker></defs>');
  parts.push('<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="#fbfbf8"/>');
  parts.push('<text x="' + MARGIN + '" y="' + (MARGIN + 16) + '" font-family="sans-serif" font-size="16" fill="#222">' + esc(opts.title || '迪文结构视图') + '</text>');

  for (const e of edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    const x1 = a.x + NODE_W / 2;
    const y1 = a.y + NODE_H;
    const x2 = b.x + NODE_W / 2;
    const y2 = b.y;
    const dashed = e.type === 'SCOPE' ? ' stroke-dasharray="5,4"' : '';
    parts.push('<path class="edge" data-type="' + esc(e.type) + '" d="M' + x1 + ',' + y1 + ' L' + x2 + ',' + y2 + '" stroke="#555" stroke-width="1.4" fill="none" marker-end="url(#arrow)"' + dashed + '/>');
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    parts.push('<text class="edge-label" x="' + mx + '" y="' + (my - 4) + '" font-family="sans-serif" font-size="11" fill="#666" text-anchor="middle">' + esc(e.type) + '</text>');
  }

  words.forEach((w, i) => {
    const p = pos.get(nodeId(w, i));
    const l = wordLabel(w, i);
    parts.push('<g class="node" data-id="' + esc(l.id) + '">');
    parts.push('<rect x="' + p.x + '" y="' + p.y + '" width="' + NODE_W + '" height="' + NODE_H + '" rx="8" fill="#fff" stroke="#333" stroke-width="1.2"/>');
    parts.push('<text x="' + (p.x + 10) + '" y="' + (p.y + 20) + '" font-family="sans-serif" font-size="13" fill="#111">' + esc(l.id) + ' · ' + esc(l.pair) + '</text>');
    parts.push('<text x="' + (p.x + 10) + '" y="' + (p.y + 38) + '" font-family="sans-serif" font-size="12" fill="#444">' + esc(l.role) + esc(l.ref) + '</text>');
    parts.push('</g>');
  });

  parts.push('</svg>');
  return parts.join('\n');
}
