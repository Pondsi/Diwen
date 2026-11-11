// ============================================================================
// 迪文（Diwen）组合引擎性能基准 —— 深度 / 宽度增长曲线
//
// 度量对象：src/compose/engine.js 的 composeRecursive（类型化合一 + 递归组合）。
//   - 深度曲线：链式嵌套 spec（每层 1 个一元构式 PASSIVE，实参为下一层），
//     深度 1..MAX_DEPTH 合法，超出被 DEPTH_EXCEEDED 拒绝（拒绝成本同样入表）；
//   - 宽度曲线：满二叉树 spec（二元构式 CAUSAL，叶子 2^d，节点 2^(d+1)-1），
//     树深 1..5（叶宽 2..32）。
//
// 时钟可注入（opts.now），保证测试可确定性复现；本模块不读写外部状态。
// ============================================================================

import { composeRecursive, MAX_DEPTH } from './engine.js';

// ---------------------------------------------------------------------------
// 基准用例构造
// ---------------------------------------------------------------------------

/**
 * 链式嵌套 spec：深度 d（d 个组合节点 + d+1 个叶子，共 2d+1 节点）。
 * @param {number} d 嵌套深度（0 = 只有叶子）
 * @returns {object} composeRecursive 可接受的 spec
 */
export function makeChainSpec(d) {
  if (d <= 0) return { bfo_type: 'Occurrent' };
  return {
    leaf: { bfo_type: 'Occurrent' },
    steps: [{ construction: 'PASSIVE', args: [makeChainSpec(d - 1)] }],
  };
}

/**
 * 满二叉树 spec：树深 d（叶子 2^d，节点 2^(d+1)-1）。
 * @param {number} d 树深（0 = 只有叶子）
 * @returns {object} composeRecursive 可接受的 spec
 */
export function makeTreeSpec(d) {
  if (d <= 0) return { bfo_type: 'Occurrent' };
  return {
    leaf: { bfo_type: 'Occurrent' },
    steps: [{ construction: 'CAUSAL', args: [makeTreeSpec(d - 1), makeTreeSpec(d - 1)] }],
  };
}

/**
 * 统计 spec 树的节点数（组合节点 + 叶子）。
 * @param {object} spec spec 树
 * @returns {number} 节点总数
 */
export function countSpecNodes(spec) {
  if (!spec || typeof spec !== 'object') return 0;
  if (!Array.isArray(spec.steps)) return 1;
  let n = 1;
  if (spec.leaf) n += countSpecNodes(spec.leaf);
  for (const step of spec.steps) {
    for (const a of step.args || []) n += countSpecNodes(a);
  }
  return n;
}

// ---------------------------------------------------------------------------
// 计时
// ---------------------------------------------------------------------------

/**
 * 固定迭代次数计时。
 * @param {() => void} fn 被测函数（无返回值要求）
 * @param {number} iterations 迭代次数
 * @param {() => number} [now] 时钟（毫秒，默认 performance.now）
 * @returns {{iterations: number, totalMs: number, avgMs: number, opsPerSec: number|null}} 计时结果
 */
export function measure(fn, iterations, now) {
  const n = Number.isFinite(iterations) && iterations > 0 ? Math.floor(iterations) : 1;
  const clock = typeof now === 'function' ? now : () => performance.now();
  const t0 = clock();
  for (let i = 0; i < n; i += 1) fn();
  const t1 = clock();
  const totalMs = t1 - t0;
  return {
    iterations: n,
    totalMs,
    avgMs: totalMs / n,
    opsPerSec: totalMs > 0 ? (n / totalMs) * 1000 : null,
  };
}

// ---------------------------------------------------------------------------
// 基准运行
// ---------------------------------------------------------------------------

/**
 * 跑完整基准：深度曲线 + 宽度增长曲线。
 * @param {object} [opts]
 * @param {number} [opts.iterationsDepth=200] 深度曲线每档迭代次数
 * @param {number} [opts.iterationsWidth=50] 宽度曲线每档迭代次数
 * @param {number} [opts.maxDepthCase=7] 深度曲线最大档（含超限档）
 * @param {number} [opts.maxTreeDepth=5] 宽度曲线最大树深
 * @param {() => number} [opts.now] 时钟（毫秒）
 * @returns {{meta: object, depth: Array<object>, width: Array<object>}} 基准结果
 */
export function runBenchmark(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const iterationsDepth = Number.isFinite(o.iterationsDepth) && o.iterationsDepth > 0 ? Math.floor(o.iterationsDepth) : 200;
  const iterationsWidth = Number.isFinite(o.iterationsWidth) && o.iterationsWidth > 0 ? Math.floor(o.iterationsWidth) : 50;
  const maxDepthCase = Number.isFinite(o.maxDepthCase) && o.maxDepthCase > 0 ? Math.floor(o.maxDepthCase) : 7;
  const maxTreeDepth = Number.isFinite(o.maxTreeDepth) && o.maxTreeDepth > 0 ? Math.floor(o.maxTreeDepth) : 5;
  const now = typeof o.now === 'function' ? o.now : undefined;

  const withGrowth = (rows) => {
    let prevAvg = null;
    return rows.map((r) => {
      const growth = prevAvg !== null && prevAvg > 0 ? r.avgMs / prevAvg : null;
      prevAvg = r.avgMs;
      return Object.assign({}, r, { growth });
    });
  };

  // 深度曲线
  const depthRows = [];
  for (let d = 1; d <= maxDepthCase; d += 1) {
    const spec = makeChainSpec(d);
    const nodes = countSpecNodes(spec);
    const last = { ok: false, errors: [] };
    const m = measure(() => {
      const r = composeRecursive(spec);
      last.ok = r.ok;
      last.errors = r.errors;
    }, iterationsDepth, now);
    depthRows.push({
      depth: d,
      nodes,
      status: last.ok ? 'ok' : 'rejected',
      errors: last.errors.slice(0, 2),
      iterations: m.iterations,
      totalMs: m.totalMs,
      avgMs: m.avgMs,
      opsPerSec: m.opsPerSec,
    });
  }

  // 宽度曲线
  const widthRows = [];
  for (let d = 1; d <= maxTreeDepth; d += 1) {
    const spec = makeTreeSpec(d);
    const nodes = countSpecNodes(spec);
    const leaves = 2 ** d;
    const last = { ok: false, errors: [] };
    const m = measure(() => {
      const r = composeRecursive(spec);
      last.ok = r.ok;
      last.errors = r.errors;
    }, iterationsWidth, now);
    widthRows.push({
      treeDepth: d,
      leaves,
      nodes,
      status: last.ok ? 'ok' : 'rejected',
      errors: last.errors.slice(0, 2),
      iterations: m.iterations,
      totalMs: m.totalMs,
      avgMs: m.avgMs,
      opsPerSec: m.opsPerSec,
    });
  }

  return {
    meta: {
      maxDepth: MAX_DEPTH,
      iterationsDepth,
      iterationsWidth,
      maxDepthCase,
      maxTreeDepth,
    },
    depth: withGrowth(depthRows),
    width: withGrowth(widthRows),
  };
}

// ---------------------------------------------------------------------------
// Markdown 报告
// ---------------------------------------------------------------------------

function fmt(x, digits = 4) {
  if (x === null || x === undefined) return '—';
  if (typeof x !== 'number' || !Number.isFinite(x)) return '—';
  return x.toFixed(digits).replace(/\.?0+$/, '') || '0';
}

/**
 * 把基准结果排版成 bench.md 文本（两级表：深度 / 宽度）。
 * @param {{meta: object, depth: Array<object>, width: Array<object>}} result runBenchmark 的输出
 * @param {object} [info] 附加信息
 * @param {string} [info.at] 生成时间文本
 * @param {string} [info.node] Node 版本文本
 * @returns {string} Markdown 全文
 */
export function formatBenchMarkdown(result, info = {}) {
  const r = result && typeof result === 'object' ? result : { meta: {}, depth: [], width: [] };
  const meta = r.meta || {};
  const lines = [];
  lines.push('# 迪文组合引擎性能基准');
  lines.push('');
  lines.push(`- 生成时间：${info.at || '未标注'}`);
  lines.push(`- Node：${info.node || '未标注'}`);
  lines.push(`- 度量对象：composeRecursive（类型化合一 + 递归组合，MAX_DEPTH=${meta.maxDepth ?? MAX_DEPTH}）`);
  lines.push(`- 迭代次数：深度 ${meta.iterationsDepth ?? '—'} / 宽度 ${meta.iterationsWidth ?? '—'}`);
  lines.push('');
  lines.push('## 深度增长曲线（链式嵌套，超限档含拒绝成本）');
  lines.push('');
  lines.push('| 深度 | 节点数 | 状态 | 迭代 | 总耗时 ms | 平均 ms | ops/s | 相对上一行 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const row of r.depth || []) {
    lines.push(`| ${row.depth} | ${row.nodes} | ${row.status} | ${row.iterations} | ${fmt(row.totalMs)} | ${fmt(row.avgMs, 6)} | ${fmt(row.opsPerSec, 1)} | ${fmt(row.growth, 3)} |`);
  }
  lines.push('');
  lines.push('## 宽度增长曲线（满二叉树，叶子 2^d）');
  lines.push('');
  lines.push('| 树深 | 叶子数 | 节点数 | 状态 | 迭代 | 总耗时 ms | 平均 ms | ops/s | 相对上一行 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const row of r.width || []) {
    lines.push(`| ${row.treeDepth} | ${row.leaves} | ${row.nodes} | ${row.status} | ${row.iterations} | ${fmt(row.totalMs)} | ${fmt(row.avgMs, 6)} | ${fmt(row.opsPerSec, 1)} | ${fmt(row.growth, 3)} |`);
  }
  lines.push('');
  return lines.join('\n');
}
