// GCF 会话去重收益评测（需求 §九 #8 剩余项：真实流量口径）。
//
// 口径：同一 GcfSession 连续编码一批"结构高度相似"的文档，
// 统计每轮字符数与相对 JSON 的节省率；这才是 GCF 的真实收益形态
// （单条小文档节省有限，重复结构才是大头）。

import { encode, GcfSession } from './gcf.js';

export function benchmarkDedup(docs, options = {}) {
  const rounds = Math.max(1, options.rounds ?? 5);
  const session = new GcfSession();
  const jsonChars = docs.reduce((s, d) => s + JSON.stringify(d).length, 0);
  const rows = [];
  for (let r = 1; r <= rounds; r += 1) {
    let chars = 0;
    for (const d of docs) chars += encode(d, session).text.length;
    rows.push({
      round: r,
      chars,
      savedVsJson: Number((1 - chars / jsonChars).toFixed(4)),
      defsCreated: session.defsCreated,
      dedupHits: session.hits,
    });
  }
  const first = rows[0].chars;
  const last = rows[rows.length - 1].chars;
  return {
    docs: docs.length,
    rounds,
    jsonChars,
    rows,
    firstRoundChars: first,
    lastRoundChars: last,
    secondRoundSaving: Number((1 - last / first).toFixed(4)),
    sessionStats: session.stats(),
  };
}

export function formatDedupReport(result) {
  const lines = [];
  lines.push('# GCF 会话去重收益报告', '');
  lines.push('> 口径：同一会话连续编码同一批文档；对照为等量 JSON 字符数。');
  lines.push('> 用例：' + result.docs + ' 条结构相似的文档 × ' + result.rounds + ' 轮。', '');
  lines.push('| 轮次 | 字符数 | 相对 JSON 节省 | 新建定义 | 去重命中 |', '|---|---|---|---|---|');
  for (const r of result.rows) {
    lines.push('| ' + r.round + ' | ' + r.chars + ' | ' + (r.savedVsJson * 100).toFixed(1) + '% | ' + r.defsCreated + ' | ' + r.dedupHits + ' |');
  }
  lines.push('', '- 首轮 ' + result.firstRoundChars + ' 字符 → 末轮 ' + result.lastRoundChars + ' 字符（再降 ' + (result.secondRoundSaving * 100).toFixed(1) + '%）。');
  lines.push('- 结论：GCF 的收益来自**会话内重复结构**，单条小文档不能作为评测口径。');
  lines.push('');
  return lines.join('\n');
}
