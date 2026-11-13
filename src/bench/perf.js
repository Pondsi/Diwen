// 性能基准：长文档 / 大关系图 / 词表规模下的核心操作耗时。
//
// 目的不是刷分，而是给"能不能上真实负载"一个可复跑的数字。
// 口径：同进程内重复 N 次，取 p50/p95；GC 与 JIT 都会影响结果，仅供量级参考。

import { validateDocument } from '../schema/index.js';
import { normalizeDoc, canonicalJson } from '../normalize/index.js';
import { renderDocument, toSVG } from '../render/index.js';
import { encode, GcfSession } from '../codec/gcf.js';
import { diffDocument, applyPatch } from '../codec/patch.js';

export function timeIt(fn, iterations = 20) {
  const samples = [];
  for (let i = 0; i < iterations; i += 1) {
    const t0 = process.hrtime.bigint();
    fn();
    const t1 = process.hrtime.bigint();
    samples.push(Number(t1 - t0) / 1e6);
  }
  samples.sort((a, b) => a - b);
  const pick = (q) => samples[Math.min(samples.length - 1, Math.floor(q * samples.length))];
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  return {
    iterations,
    min: Number(samples[0].toFixed(3)),
    p50: Number(pick(0.5).toFixed(3)),
    p95: Number(pick(0.95).toFixed(3)),
    max: Number(samples[samples.length - 1].toFixed(3)),
    mean: Number(mean.toFixed(3)),
    opsPerSec: Number((1000 / mean).toFixed(1)),
  };
}

const W = (i) => ({
  s1: 'S_A', s2: 'A', s3a: i % 60, s3b: i % 25,
  s4: 'OBS', s5: 'LG', s6: i === 0 ? 'PRED' : 'ARG', s7: 'N',
});

function makeDoc(n, edges = 0) {
  const words = Array.from({ length: n }, (_, i) => W(i));
  const relations = Array.from({ length: Math.min(edges, n * (n - 1)) }, (_, k) => ({
    from: 'w' + (k % n),
    to: 'w' + ((k + 1) % n),
    type: 'ARG',
  })).filter((e) => e.from !== e.to);
  return {
    reasoning: '性能基准 ' + n + ' 词',
    words: words.map((w, i) => ({ ...w, wid: 'w' + i })),
    ...(relations.length ? { relations } : {}),
  };
}

export function runPerfSuite(options = {}) {
  const iterations = options.iterations ?? 10;
  const sizes = options.sizes ?? [20, 100, 300];
  const edgeCounts = options.edgeCounts ?? [10, 100];
  const rows = [];

  for (const n of sizes) {
    const doc = makeDoc(n, 0);
    rows.push({ scene: 'validate ' + n + ' 词', ...timeIt(() => validateDocument(doc), iterations) });
    rows.push({ scene: 'normalize ' + n + ' 词', ...timeIt(() => canonicalJson(normalizeDoc(doc)), iterations) });
    rows.push({ scene: 'render ' + n + ' 词', ...timeIt(() => renderDocument(doc), iterations) });
    rows.push({ scene: 'svg ' + n + ' 词', ...timeIt(() => toSVG(doc), Math.max(3, Math.floor(iterations / 2))) });
    rows.push({ scene: 'gcf ' + n + ' 词', ...timeIt(() => encode(doc, new GcfSession()).text, iterations) });
    const next = JSON.parse(JSON.stringify(doc));
    next.words[1].s1 = 'T_A';
    const patch = diffDocument(doc, next);
    rows.push({ scene: 'patch-apply ' + n + ' 词', ...timeIt(() => applyPatch(doc, patch), iterations) });
  }

  for (const edges of edgeCounts) {
    const doc = makeDoc(Math.max(20, edges + 1), edges);
    rows.push({ scene: 'relations ' + edges + ' 边', ...timeIt(() => validateDocument(doc), iterations) });
    rows.push({ scene: 'normalize+sort ' + edges + ' 边', ...timeIt(() => canonicalJson(normalizeDoc(doc)), iterations) });
  }

  const heap = process.memoryUsage();
  return {
    iterations,
    rows,
    memoryMb: {
      heapUsed: Number((heap.heapUsed / 1024 / 1024).toFixed(1)),
      rss: Number((heap.rss / 1024 / 1024).toFixed(1)),
    },
  };
}

export function formatPerfReport(result) {
  const lines = [];
  lines.push('# 迪文性能基准', '');
  lines.push('> 同进程重复 ' + result.iterations + ' 次取分位；GC/JIT 会影响绝对值，看量级与趋势即可。');
  lines.push('> 内存：heapUsed ' + result.memoryMb.heapUsed + ' MB / rss ' + result.memoryMb.rss + ' MB。', '');
  lines.push('| 场景 | p50 (ms) | p95 (ms) | max (ms) | ops/s |', '|---|---|---|---|---|');
  for (const r of result.rows) {
    lines.push('| ' + r.scene + ' | ' + r.p50 + ' | ' + r.p95 + ' | ' + r.max + ' | ' + r.opsPerSec + ' |');
  }
  lines.push('', '解读：validate/normalize 随词数近似线性；render 的常数开销大于线性项；patch 只与变更规模相关。');
  lines.push('');
  return lines.join('\n');
}
