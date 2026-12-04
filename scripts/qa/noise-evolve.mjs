// noise-evolve.mjs —— P5 自进化层的离线聚合器（round262）。
//
//   node scripts/qa/noise-evolve.mjs [--out=tmp/noise-evolve-report.json]
//
// 读 tmp/noise-gate-events.jsonl（recordNoiseEvent 账本，不含原文），做统计并产出
// 「阈值/一致门调整建议」。**只产建议不自动应用**——阈值变更须人工批准后改源码常量
// 并走回归（ACI 式闭环的离线半环，防止自动漂移）。semanticApproval=false。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const LEDGER = path.join(ROOT, 'tmp', 'noise-gate-events.jsonl');
const OUT = path.join(ROOT, arg('out', 'tmp/noise-evolve-report.json'));

if (!fs.existsSync(LEDGER)) {
  console.log('账本不存在（tmp/noise-gate-events.jsonl）——尚无事件。先跑 runNoiseLayers(record:true) 产生事件。');
  process.exit(0);
}
const events = fs.readFileSync(LEDGER, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const flagTotals = {};
let suggestions = 0;
for (const e of events) {
  for (const [k, v] of Object.entries(e.flagCounts || {})) flagTotals[k] = (flagTotals[k] || 0) + v;
  suggestions += e.suggestions || 0;
}
const n = events.length;
const report = {
  semanticApproval: false,
  role: 'P5 自进化离线聚合（只产建议不自动应用）',
  events: n,
  flagTotals,
  suggestionsAccepted: suggestions,
  // 建议规则（启发式，人工批准才生效）：
  //  · CORRECTED 占比 > 20% → 提示收紧 P1 一致门/置信阈值（疑似过度纠正）
  //  · MISUSE 占比 > 30% → 提示收紧 P2 全体一致门（疑似过宽）
  //  · 零 flag 事件占比 > 90% → 提示层可能失效（传输/解析失败检查）
  suggestionsList: [],
};
const corrected = flagTotals.CORRECTED || 0;
const misuse = flagTotals.MISUSE || 0;
const zeroFlag = events.filter((e) => Object.keys(e.flagCounts || {}).length === 0).length;
if (n > 0 && corrected / n > 0.2) report.suggestionsList.push('CORRECTED 事件占比 ' + Math.round((corrected / n) * 100) + '% > 20%：建议收紧 P1 agreementNeed 或 threshold（须人工批准后改 src/mapping/noise-layers.js）');
if (n > 0 && misuse / n > 0.3) report.suggestionsList.push('MISUSE 事件占比 ' + Math.round((misuse / n) * 100) + '% > 30%：建议检查 P2 判据（须人工批准）');
if (n > 0 && zeroFlag / n > 0.9) report.suggestionsList.push('零 flag 事件占比 ' + Math.round((zeroFlag / n) * 100) + '% > 90%：检查模型传输/JSON 解析是否静默失败');
if (!report.suggestionsList.length) report.suggestionsList.push('无阈值调整建议（当前分布健康）');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify(report, null, 1));
console.log('已写', path.relative(ROOT, OUT));
