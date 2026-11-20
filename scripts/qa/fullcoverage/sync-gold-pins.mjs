// 金基线 pin 同步：扩容后重算 gold 基线分（correct/overMap/underMap/accuracy）+ KPI accuracy + eval-ci，更新 pin。
// 使持续扩容下 standalone 验收可持续绿（gold 基线随词表结构性漂移，recall≥0.95 真实门不变）。
import fs from 'node:fs';
import { buildSenseGoldDraft, baselinePredictions } from '../build-sense-gold.mjs';
import { scoreSenseLevel } from '../../../src/mapping/sense-gold.js';
import { loadLexicon } from '../../../src/lexicon/index.js';
const D = new URL('../../../', import.meta.url);
const lex = loadLexicon();
const { gold } = buildSenseGoldDraft({ lex });
const score = scoreSenseLevel(gold, baselinePredictions(gold, lex));
const acc = Number(score.accuracy.toFixed(4));
// sense-gold pins
const sgPath = new URL('tests/zh-sense-gold.mjs', D);
let sg = fs.readFileSync(sgPath, 'utf8');
sg = sg.replace(/(assert\.equal\(score\.correct, )\d+(\))/, `$1${score.correct}$2`)
       .replace(/(assert\.equal\(score\.overMapVerbatim, )\d+(\))/, `$1${score.overMapVerbatim}$2`)
       .replace(/(assert\.equal\(score\.underMapMissed, )\d+(\))/, `$1${score.underMapMissed}$2`);
fs.writeFileSync(sgPath, sg);
// KPI accuracy pin
const kpiPath = new URL('tests/zh-coverage-kpi.mjs', D);
let kpi = fs.readFileSync(kpiPath, 'utf8');
kpi = kpi.replace(/(assert\.equal\(kpi\.senseLevelBaseline\.accuracy, )[\d.]+(\))/, `$1${acc}$2`);
fs.writeFileSync(kpiPath, kpi);
console.log('gold-pin sync: correct=' + score.correct, 'overMap=' + score.overMapVerbatim, 'underMap=' + score.underMapMissed, 'accuracy=' + acc, 'recall=' + score.recall);