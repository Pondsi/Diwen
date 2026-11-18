// C12 WSD 质量监控（round143）：对 holdout 多义子集跑增强 decision 模型，报告准确率+与基线漂移。
// 用法：node scripts/qa/wsd-monitor.mjs [model] [threshold] [pd]。定期运行，acc 低于基线-3pp 告警。
//   第3参 'pd' 启用按域阈值（#59 方案A，读 data/wsd-thresholds.json perDomain）；省略=全局阈值。
import fs from 'node:fs';
import { decisionSelect } from '../../src/mapping/decision-provider.js';
import { loadCandidates } from '../../src/mapping/pipeline.js';
const D = new URL('../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const model = process.argv[2] || 'd3:4b';
const threshold = parseInt(process.argv[3] || '60', 10);
const perDomain = process.argv[4] === 'pd';
const ho = readJ('data/zh-sense-gold-holdout.json');
const cand = loadCandidates();
const cs = new Map(cand.entries.map((e) => [e.surface, e.senses]));
const cases = ho.entries.filter((e) => (cs.get(e.surface) || []).length >= 2).map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
const gById = new Map(ho.entries.map((e) => [e.id, e.sense_key]));
const r = decisionSelect(cases, cand, { model, threshold, perDomain });
let ok = 0;
for (const [id, p] of Object.entries(r.predictions)) {
  const pk = (p.sense_key === 'none__' || p.sense_key === '__none__') ? null : p.sense_key;
  const gk = gById.get(id);
  const good = (gk === null) ? (pk === null || p.verbatim) : (pk === gk);
  if (good) ok++;
}
const acc = +(ok / cases.length).toFixed(4);
const BASELINE = 0.9636; // round141 clean holdout enhanced d3 t60
const drift = acc < BASELINE - 0.03;
const report = { model, threshold, perDomain, n: cases.length, ok, acc, baseline: BASELINE, drift, alert: drift ? 'ACC DRIFT >3pp' : 'ok', semanticApproval: false, date: new Date().toISOString() };
fs.writeFileSync(new URL('tmp/wsd-monitor-latest.json', D), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 1));
process.exit(drift ? 2 : 0);