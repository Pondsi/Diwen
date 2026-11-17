// 独立中文义项级 gold 首批草案（MATH-REVIEW §4.C2）。
// 来源：data/zh-sense-ambiguous-sentences.json（210 句，策展 zdic 证据，每义项≥2句）。
// 这些句子已携带义项级中文标注（concept id + sense_key + verbatim），**不是英文 lemma**，
// 故可作为独立中文 gold 的首批草案。semanticApproval=false，待代批签署。
// 本脚本只机械派生+结构校验+基线打分，不做语义批准。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { matchSpans } from '../../src/mapping/index.js';
import { validateSenseGold, scoreSenseLevel, bootstrapCI } from '../../src/mapping/sense-gold.js';

const here = (f) => new URL(f, import.meta.url);

export function buildSenseGoldDraft(opts = {}) {
  const lex = opts.lex || loadLexicon();
  const rootById = new Map(lex.roots.map((r) => [r.id, r]));
  const rootIds = new Set(lex.roots.map((r) => r.id));
  const sentences = opts.sentences || JSON.parse(fs.readFileSync(here('../../data/zh-sense-ambiguous-sentences.json'), 'utf8'));
  const candidates = opts.candidates || JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  const polysemy = new Map(candidates.entries.map((e) => [e.surface, (e.senses || []).length]));
  const entries = sentences.sentences.map((s, i) => {
    const root = s.concept === null ? null : rootById.get(s.concept);
    return {
      id: 'g' + String(i + 1).padStart(4, '0'),
      text: s.sentence,
      surface: s.surface,
      sense_key: s.sense_key,
      span: [s.start, s.end],
      conceptId: s.concept,
      verbatim: s.verbatim,
      domain: root ? root.field : 'verbatim',
      polysemyDegree: polysemy.get(s.surface) || 1,
    };
  });
  const gold = {
    format: 'diwen-zh-sense-gold/1',
    sourceLanguage: 'zh',
    independentGold: true,
    semanticApproval: false,
    provenance: 'derived from data/zh-sense-ambiguous-sentences.json (curated zdic evidence); pending human approval',
    entries,
  };
  const validation = validateSenseGold(gold, { rootIds, candidates });
  return { gold, validation };
}

// 基线预测：matchSpans 取覆盖目标 span 的命中词根 id（与 sense-confusion-baseline 同口径）。
export function baselinePredictions(gold, lex = loadLexicon()) {
  const preds = {};
  for (const e of gold.entries) {
    const spans = matchSpans(e.text, lex);
    const hit = spans.find((sp) => sp.start < e.span[1] && sp.end > e.span[0]);
    preds[e.id] = { conceptId: hit ? hit.root.id : null, verbatim: !hit };
  }
  return preds;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lex = loadLexicon();
  const { gold, validation } = buildSenseGoldDraft({ lex });
  const outDir = here('../../tmp/research-20261117/round108-gold/');
  fs.mkdirSync(outDir, { recursive: true });
  if (!validation.valid) {
    console.error('gold 草案结构校验失败：', validation.errors);
    process.exit(1);
  }
  fs.writeFileSync(here('../../data/zh-sense-gold-draft.json'), JSON.stringify(gold, null, 2) + '\n', 'utf8');
  const preds = baselinePredictions(gold, lex);
  const score = scoreSenseLevel(gold, preds);
  const ci = bootstrapCI(score.rows.map((r) => (r.ok ? 1 : 0)), { nResamples: 2000, seed: 1 });
  const report = { validation, score, bootstrapCI: ci };
  fs.writeFileSync(new URL('gold-baseline-report.json', outDir), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('gold 草案条目', gold.entries.length, '结构校验', validation.valid, 'semanticApproval', validation.semanticApproval);
  console.log('基线义项级 accuracy', score.accuracy, `(${score.correct}/${score.total})`, 'bootstrap95%CI', `[${ci.lo}, ${ci.hi}]`);
  console.log('verbatim 正确拒答', score.verbatim.correctRefusals, '/', score.verbatim.goldCount, 'precision', score.verbatim.precision, 'recall', score.verbatim.recall);
  console.log('过度映射', score.overMapVerbatim, '漏映射', score.underMapMissed);
}