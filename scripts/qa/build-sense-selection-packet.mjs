// 策略 B 待判提示词包生成（机械）：把 210 义项用例渲染成模型选择提示词 + 元数据。
// 不在线调用模型；semanticApproval=false。模型实际选义属语义判断（阶段2-4 接入）。
import fs from 'node:fs';
import { loadLexicon } from '../../src/lexicon/index.js';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { buildSenseSelectionPrompt } from '../../src/mapping/sense-selection.js';

const lex = loadLexicon();
const candidates = JSON.parse(fs.readFileSync(new URL('../../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { gold } = buildSenseGoldDraft({ lex });
const cases = gold.entries.map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
const prompt = buildSenseSelectionPrompt(cases, candidates);

const outDir = new URL('../../tmp/research-20261117/round110-sense-selection/', import.meta.url);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(new URL('selection-prompt.txt', outDir), prompt, 'utf8');
const meta = {
  format: 'diwen-zh-sense-selection-packet/1',
  strategy: 'B',
  cases: cases.length,
  surfaces: [...new Set(cases.map((c) => c.surface))].length,
  modelPhase: true,
  semanticApproval: false,
  note: '提示词由候选库机械渲染；模型选义结果须经 parseSenseSelectionResponse→senseSelectionPredictions→evaluateSenseSelection 评测。gold 为独立中文草案（semanticApproval=false）。',
};
fs.writeFileSync(new URL('packet-meta.json', outDir), JSON.stringify(meta, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(meta, null, 2));