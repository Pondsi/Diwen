// 外环标记 ↔ 机器层 双向映射（规格 §4.4）
//
// 设计原则：外环是**稀疏信标通道**，只承载 4 类可在小面积内精确编码的字段；
// 超过通道容量的信息（grounding_id 全串）以 32 位指纹形式上环，
// 全串保留在机器层。这样外环既可被另一实现独立读回，又不会假装能装下任意字符串。
//
// 四个扇区（每词块局部坐标，块尺寸 w×h）：
//   左上  notch        12×12 白色缺口 —— 方向标记，无数据，始终存在
//   右上  prag-class   3..7 边形，边数 = 3 + classIdx     ← 5 类语用可直接from边数读回
//   右下  prag-force   半径 7 圆，data-force-level 0..4    ← 力度五档
//   左下  confidence   0..20 刻度上的上下两根刻度线        ← 置信区间两端（步长 0.05）
//   左上带 grounding   8×4 点阵 = 32 位 FNV-1a 指纹         ← 接地标记存在性 + 可核验指纹
//
// 不变式（外环幂等）：
//   encodeOuter(decodeOuter(d)) 与 d 在规范化域上完全相同
//   即 render(decode(render(x))) === render(x) 对外环同样成立

import { PRAGMATIC_CLASSES } from '../core/constants.js';

export const OUTER_CONF_STEP = 0.05;   // 置信度量化步长（20 级）
export const OUTER_CONF_TICKS = 20;    // 刻度总数
export const OUTER_GROUND_BITS = 32;   // 接地指纹位数
export const OUTER_GROUND_COLS = 8;    // 点阵列数（32 位 → 8 列 × 4 行）
export const OUTER_GROUND_ROWS = 4;

/** 语用力度五档（有序）。schema 里 force 是自由字符串，此处给规范化阶梯。 */
export const FORCE_LEVELS = [
  { level: 0, label: 'NONE', synonyms: ['none', 'zero', '无', '0'] },
  { level: 1, label: 'LOW', synonyms: ['low', 'weak', 'mild', '低', '弱', '1'] },
  { level: 2, label: 'MEDIUM', synonyms: ['medium', 'mid', 'moderate', 'normal', 'default', '中', '中等', '2'] },
  { level: 3, label: 'HIGH', synonyms: ['high', 'strong', 'firm', '高', '强', '3'] },
  { level: 4, label: 'MAX', synonyms: ['max', 'maximum', 'total', 'absolute', 'very_high', 'highest', '极高', '最强', '4'] },
];

/** 力度字符串 → {label, level, approx}；无法识别时落到 MEDIUM 并标记 approx。 */
export function normalizeForce(input) {
  if (input === undefined || input === null || input === '') {
    return { label: null, level: null, approx: false, present: false };
  }
  const raw = String(input).trim();
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  for (const row of FORCE_LEVELS) {
    if (row.label.toLowerCase() === key || row.synonyms.includes(key)) {
      return { label: row.label, level: row.level, approx: false, present: true };
    }
  }
  // 纯数字 0..4
  if (/^[0-4]$/.test(key)) {
    const lv = Number(key);
    return { label: FORCE_LEVELS[lv].label, level: lv, approx: false, present: true };
  }
  return { label: 'MEDIUM', level: 2, approx: true, present: true, raw };
}

/** FNV-1a 32 位（对 UTF-8 字节），用于 grounding_id 指纹 */
export function fnv1a32(str) {
  const bytes = new TextEncoder().encode(String(str));
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 32 位整数 → 位数组（低位在前） */
export function bitsOf32(n) {
  const out = [];
  for (let i = 0; i < OUTER_GROUND_BITS; i += 1) out.push((n >>> i) & 1);
  return out;
}

/** 位数组 → 32 位整数（校验位数正好 32） */
export function bitsTo32(bits) {
  if (bits.length !== OUTER_GROUND_BITS) {
    throw new Error(`GROUND_BITS: 需要 ${OUTER_GROUND_BITS} 位，实际 ${bits.length}`);
  }
  let n = 0;
  for (let i = 0; i < bits.length; i += 1) if (bits[i]) n |= 1 << i;
  return n >>> 0;
}

/**
 * 置信区间 → 刻度对（0..20，步长 0.05）。
 * 缺省时返回 null（不画置信标记）。
 */
export function confidenceTicks(confidence) {
  if (!confidence || typeof confidence !== 'object') return null;
  const { lower = 0, upper = 1 } = confidence;
  const lo = clamp01(Number(lower));
  const hi = clamp01(Number(upper));
  const tl = Math.round(lo * OUTER_CONF_TICKS);
  const th = Math.round(hi * OUTER_CONF_TICKS);
  return {
    lower: tl,
    upper: Math.max(tl, th),
    quantized: Math.abs(tl / OUTER_CONF_TICKS - lo) > 1e-9 || Math.abs(th / OUTER_CONF_TICKS - hi) > 1e-9,
  };
}

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/**
 * 机器层文档/词 → 外环描述符（纯数据，无 SVG）。
 * @param {{pragmatics?:object, confidence?:object, grounding_id?:string}} [outer]
 */
export function encodeOuter(outer = {}) {
  const prag = outer.pragmatics ?? {};
  const classIdx = PRAGMATIC_CLASSES.indexOf(prag.class);
  const force = normalizeForce(prag.force);
  const ticks = confidenceTicks(outer.confidence);

  let grounding = { present: false, id: null, hash: null, bits: null };
  if (typeof outer.grounding_id === 'string' && outer.grounding_id.length > 0) {
    const h = fnv1a32(outer.grounding_id);
    grounding = {
      present: true,
      id: outer.grounding_id,
      hash: h.toString(16).padStart(8, '0'),
      value: h,
      bits: bitsOf32(h),
    };
  }

  return {
    notch: true,
    class: classIdx >= 0 ? PRAGMATIC_CLASSES[classIdx] : null,
    classIdx: classIdx >= 0 ? classIdx : null,
    classSides: classIdx >= 0 ? 3 + classIdx : null,
    force: force.label,
    forceLevel: force.level,
    forceInput: prag.force ?? null,
    forceApprox: force.approx,
    confidence: ticks ? { lower: ticks.lower / OUTER_CONF_TICKS, upper: ticks.upper / OUTER_CONF_TICKS } : null,
    confTicks: ticks ? { lower: ticks.lower, upper: ticks.upper } : null,
    confQuantized: ticks ? ticks.quantized : false,
    degree: typeof outer.degree === 'number' ? clamp01(outer.degree) : null,
    degreeTick: typeof outer.degree === 'number' ? Math.round(clamp01(outer.degree) * OUTER_CONF_TICKS) : null,
    grounding,
  };
}

/**
 * 外环描述符 → 机器层字段（可读回部分）。
 * 注意：grounding_id 只能恢复「存在性 + 指纹」，全串需由机器层提供并用 verifyGrounding 核对。
 */
export function decodeOuter(desc = {}) {
  const out = { pragmatics: {}, confidence: null, degree: null, grounding: null, warnings: [] };

  if (Number.isInteger(desc.classIdx) && desc.classIdx >= 0 && desc.classIdx < PRAGMATIC_CLASSES.length) {
    out.pragmatics.class = PRAGMATIC_CLASSES[desc.classIdx];
  } else if (desc.classSides) {
    const idx = desc.classSides - 3;
    if (idx >= 0 && idx < PRAGMATIC_CLASSES.length) out.pragmatics.class = PRAGMATIC_CLASSES[idx];
    else out.warnings.push(`CLASS: 边数 ${desc.classSides} 超出 3..7`);
  }

  if (Number.isInteger(desc.forceLevel) && desc.forceLevel >= 0 && desc.forceLevel < FORCE_LEVELS.length) {
    out.pragmatics.force = FORCE_LEVELS[desc.forceLevel].label;
    if (desc.forceApprox) out.warnings.push('FORCE: 原始值不在五档阶梯内，落为 MEDIUM');
  }

  if (desc.confTicks && Number.isInteger(desc.confTicks.lower) && Number.isInteger(desc.confTicks.upper)) {
    out.confidence = {
      lower: desc.confTicks.lower / OUTER_CONF_TICKS,
      upper: desc.confTicks.upper / OUTER_CONF_TICKS,
    };
    if (desc.confQuantized) out.warnings.push(`CONF: 已量化到 ${OUTER_CONF_STEP} 步长`);
  }

  if (typeof desc.degree === 'number') {
    out.degree = clamp01(desc.degree);
  } else if (Number.isInteger(desc.degreeTick)) {
    out.degree = desc.degreeTick / OUTER_CONF_TICKS;
  }

  if (desc.grounding?.present) {
    const value = Number.isInteger(desc.grounding.value)
      ? desc.grounding.value
      : (desc.grounding.bits ? bitsTo32(desc.grounding.bits) : null);
    out.grounding = {
      present: true,
      hash: value === null ? null : (value >>> 0).toString(16).padStart(8, '0'),
      value: value === null ? null : value >>> 0,
    };
  }

  if (out.pragmatics.class === undefined) delete out.pragmatics.class;
  if (out.pragmatics.force === undefined) delete out.pragmatics.force;
  if (Object.keys(out.pragmatics).length === 0) out.pragmatics = null;
  return out;
}

/** 用机器层的 grounding_id 核对图上指纹 */
export function verifyGrounding(desc, groundingId) {
  if (!desc?.grounding?.present) return { ok: false, reason: 'ABSENT' };
  if (typeof groundingId !== 'string' || groundingId === '') return { ok: false, reason: 'NO_VALUE' };
  const expected = fnv1a32(groundingId);
  const actual = Number.isInteger(desc.grounding.value)
    ? desc.grounding.value
    : bitsTo32(desc.grounding.bits);
  return expected === actual
    ? { ok: true, hash: expected.toString(16).padStart(8, '0') }
    : { ok: false, reason: 'HASH_MISMATCH', expected: expected.toString(16).padStart(8, '0'), actual: actual.toString(16).padStart(8, '0') };
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * 外环描述符 → SVG 片段（确定性输出，坐标保留 2 位小数）。
 */
export function renderOuterSpec(desc = {}, w, h) {
  const parts = [];
  const CS = 12; // notch 尺寸，与 CORNER_SIZE 保持一致

  // 左上方向缺口（无数据）
  parts.push(`<rect class="notch" x="0" y="0" width="${CS}" height="${CS}" fill="#fff"/>`);

  // 右上：语用类别多边形（边数 3..7）
  if (desc.classSides) {
    const sides = desc.classSides;
    const cx = w - CS - 6;
    const cy = CS + 10;
    const r = 8;
    const pts = [];
    for (let i = 0; i < sides; i += 1) {
      const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
      pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
    }
    parts.push(`<polygon class="prag-class" data-class-idx="${desc.classIdx}" data-sides="${sides}" points="${pts.join(' ')}"/>`);
  }

  // 右下：语用力度（圆填充 0..1 分四档，data-force-level 精确记录）
  if (Number.isInteger(desc.forceLevel)) {
    const cx = w - CS - 8;
    const cy = h - CS - 8;
    const lv = desc.forceLevel;
    parts.push(
      `<circle class="prag-force" data-force-level="${lv}" cx="${cx}" cy="${cy}" r="7" fill="none"/>`
      + `<circle class="prag-force-fill" data-force-level="${lv}" cx="${cx}" cy="${cy}" r="6" fill="#111" fill-opacity="${(lv / 4).toFixed(2)}"/>`,
    );
  }

  // 左下：置信区间两端刻度（0..20 竖直刻度）
  if (desc.confTicks) {
    const x = 8;
    const baseY = h - 10;
    const height = OUTER_CONF_TICKS;
    const topY = baseY - height;
    parts.push(`<rect class="confidence-rail" x="${x - 1}" y="${topY}" width="2" height="${height}" fill="#999"/>`);
    for (const [bound, tick] of [['lower', desc.confTicks.lower], ['upper', desc.confTicks.upper]]) {
      const y = baseY - tick;
      parts.push(`<rect class="confidence-tick" data-bound="${bound}" data-tick="${tick}" data-quantized="${desc.confQuantized ? 1 : 0}" x="${x - 4}" y="${y - 0.75}" width="10" height="1.5" fill="#111"/>`);
    }
  }

  // 右侧：连续程度 degree（0..20 刻度，复用置信刻度机制；D3 方案A）
  if (Number.isInteger(desc.degreeTick)) {
    const x = w - 8;
    const baseY = h - 10;
    const height = OUTER_CONF_TICKS;
    const topY = baseY - height;
    parts.push(`<rect class="degree-rail" x="${x - 1}" y="${topY}" width="2" height="${height}" fill="#999"/>`);
    const y = baseY - desc.degreeTick;
    parts.push(`<rect class="degree-tick" data-tick="${desc.degreeTick}" data-degree="${desc.degree}" x="${x - 4}" y="${y - 0.75}" width="10" height="1.5" fill="#111"/>`);
  }

  // 左上带：接地指纹 8×4 点阵
  if (desc.grounding?.present && desc.grounding.bits) {
    const x0 = CS + 4;
    const y0 = 4;
    const px = 3;
    const gap = 1;
    for (let i = 0; i < desc.grounding.bits.length; i += 1) {
      if (!desc.grounding.bits[i]) continue;
      const col = i % OUTER_GROUND_COLS;
      const row = Math.floor(i / OUTER_GROUND_COLS);
      const x = x0 + col * (px + gap);
      const y = y0 + row * (px + gap);
      parts.push(`<rect class="grounding-bit" data-bit="${i}" x="${x}" y="${y}" width="${px}" height="${px}"/>`);
    }
    parts.push(`<rect class="grounding-frame" x="${x0 - 1}" y="${y0 - 1}" width="${OUTER_GROUND_COLS * (px + gap) + 1}" height="${OUTER_GROUND_ROWS * (px + gap) + 1}" fill="none" stroke="#999" stroke-width="0.5"/>`);
  }

  return parts.join('\n    ');
}

/**
 * SVG 片段（单个词的 <g class="word"> 内容，或整幅 SVG）→ 外环描述符。
 * 读取的是本实现写入的结构化标记；几何量（边数/刻度位置）同时保留，
 * 因此另一实现只靠形状也能重建主要字段。
 */
export function parseOuterSvg(svg) {
  const s = String(svg);
  const desc = { notch: /class="notch"/.test(s), grounding: { present: false } };

  const polyTag = s.match(/<polygon[^>]*class="prag-class"[^>]*>/)?.[0]
    ?? s.match(/<polygon[^>]*data-sides="\d+"[^>]*>/)?.[0]
    ?? null;
  if (polyTag) {
    const idx = Number(polyTag.match(/data-class-idx="(-?\d+)"/)?.[1] ?? NaN);
    const sides = Number(polyTag.match(/data-sides="(\d+)"/)?.[1] ?? NaN);
    if (Number.isInteger(sides) && sides >= 3) {
      desc.classSides = sides;
      desc.classIdx = Number.isInteger(idx) && idx >= 0 && idx < PRAGMATIC_CLASSES.length ? idx : sides - 3;
    }
  }

  const forceTag = s.match(/<circle[^>]*class="prag-force"[^>]*>/)?.[0] ?? null;
  const forceLevel = Number(forceTag?.match(/data-force-level="(\d)"/)?.[1] ?? NaN);
  if (Number.isInteger(forceLevel)) {
    desc.forceLevel = forceLevel;
    desc.forceApprox = false;
  }

  const ticks = [...s.matchAll(/class="confidence-tick"[^>]*data-bound="(lower|upper)"[^>]*data-tick="(\d+)"/g)];
  if (ticks.length) {
    const byBound = Object.fromEntries(ticks.map((m) => [m[1], Number(m[2])]));
    if (Number.isInteger(byBound.lower) && Number.isInteger(byBound.upper)) {
      desc.confTicks = { lower: byBound.lower, upper: byBound.upper };
      desc.confQuantized = /data-quantized="1"/.test(s);
    }
  }

  const degMatch = s.match(/class="degree-tick"[^>]*data-tick="(\d+)"[^>]*data-degree="([\d.]+)"/);
  if (degMatch) {
    desc.degreeTick = Number(degMatch[1]);
    desc.degree = Number(degMatch[2]);
  }

  const bitMatches = [...s.matchAll(/class="grounding-bit"[^>]*data-bit="(\d+)"/g)];
  if (bitMatches.length || /class="grounding-frame"/.test(s)) {
    const bits = new Array(OUTER_GROUND_BITS).fill(0);
    for (const m of bitMatches) {
      const i = Number(m[1]);
      if (i >= 0 && i < OUTER_GROUND_BITS) bits[i] = 1;
    }
    desc.grounding = {
      present: true,
      bits,
      value: bitsTo32(bits),
      hash: bitsTo32(bits).toString(16).padStart(8, '0'),
    };
  }

  return desc;
}

/**
 * 外环幂等性：encode → decode → encode 必须与第一次 encode 在规范化域上一致。
 * @returns {{ok:boolean, first:object, second:object, decoded:object}}
 */
export function outerRoundTrip(outer = {}) {
  const first = encodeOuter(outer);
  const decoded = decodeOuter(first);
  const second = encodeOuter({
    pragmatics: decoded.pragmatics ?? undefined,
    confidence: decoded.confidence ?? undefined,
    grounding_id: first.grounding?.id ?? undefined,
  });
  const strip = (d) => JSON.stringify({
    classIdx: d.classIdx,
    classSides: d.classSides,
    forceLevel: d.forceLevel,
    confTicks: d.confTicks,
    confQuantized: d.confQuantized,
    groundingPresent: d.grounding?.present ?? false,
    groundingHash: d.grounding?.hash ?? null,
  });
  return { ok: strip(first) === strip(second), first, second, decoded };
}
