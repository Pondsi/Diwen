// 决策⑭第四步：义项选择混淆矩阵基线。
// 基线选择器 = 现行生产匹配器 matchSpans（贪心最长匹配 + jieba 分词边界过滤），
// 对歧义句集中每个目标 surface 跨度，取覆盖该跨度的命中词根 id 作为"预测概念"。
// 与人工策展 gold 义项概念对比，量化"静态词典匹配"与"按语境选义"之间的差距。
// 这是机器基线测量，不是语义批准；semanticApproval=false。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { matchSpans } from '../../src/mapping/index.js';

const here = (f) => new URL(f, import.meta.url);

export function runConfusionBaseline(opts = {}) {
  const lex = opts.lex || loadLexicon();
  const data = opts.data || JSON.parse(fs.readFileSync(here('../../data/zh-sense-ambiguous-sentences.json'), 'utf8'));
  const predict = (sentence, start, end) => {
    const spans = matchSpans(sentence, lex);
    const hit = spans.find((sp) => sp.start < end && sp.end > start);
    return hit ? hit.root.id : null;
  };
  const bySurface = new Map();
  let correct = 0, total = 0, overMap = 0, underMap = 0;
  const rows = [];
  for (const s of data.sentences) {
    const pred = predict(s.sentence, s.start, s.end);
    const goldC = s.concept;
    const ok = pred === goldC;
    total++; if (ok) correct++;
    if (goldC === null && pred !== null) overMap++;
    if (goldC !== null && pred === null) underMap++;
    if (!bySurface.has(s.surface)) bySurface.set(s.surface, new Map());
    const m = bySurface.get(s.surface);
    if (!m.has(s.sense_key)) m.set(s.sense_key, { gold: goldC, n: 0, ok: 0, preds: new Map() });
    const cell = m.get(s.sense_key);
    cell.n++; if (ok) cell.ok++;
    const pk = pred === null ? 'none' : String(pred);
    cell.preds.set(pk, (cell.preds.get(pk) || 0) + 1);
    rows.push({ surface: s.surface, sense_key: s.sense_key, sentence: s.sentence, gold: goldC, pred, ok });
  }
  const matrix = {};
  for (const [surface, m] of bySurface) {
    matrix[surface] = {};
    for (const [sk, cell] of m) matrix[surface][sk] = { gold: cell.gold, n: cell.n, correct: cell.ok, accuracy: +(cell.ok / cell.n).toFixed(3), predictions: Object.fromEntries(cell.preds) };
  }
  const report = { baseline: 'matchSpans (greedy longest-match + jieba token-boundary filter)', semanticApproval: false, total, correct, accuracy: +(correct / total).toFixed(4), overMapVerbatim: overMap, underMapMissed: underMap, matrix };
  return { report, rows };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { report, rows } = runConfusionBaseline();
  const outDir = here('../../tmp/research-20261117/round106-sense-sentences/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('confusion-baseline.json', outDir), JSON.stringify(report, null, 2) + '\n', 'utf8');
  fs.writeFileSync(new URL('confusion-rows.json', outDir), JSON.stringify(rows, null, 2) + '\n', 'utf8');
  console.log(`基线: ${report.baseline}`);
  console.log(`总句 ${report.total}，概念级命中 ${report.correct}，accuracy=${report.accuracy}`);
  console.log(`verbatim 被强映射 ${report.overMapVerbatim} 句；有概念却未覆盖 ${report.underMapMissed} 句`);
  console.log('\n按词形义项命中率（gold→预测分布）:');
  for (const [surface, m] of Object.entries(report.matrix)) for (const [sk, c] of Object.entries(m)) console.log(`  ${surface}/${sk} gold=${c.gold} n=${c.n} acc=${c.accuracy} preds=${JSON.stringify(c.predictions)}`);
}