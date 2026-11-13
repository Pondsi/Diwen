// 真实模型映射评测：调用本地 Ollama，把 29 条领域句映射到词表内 lemma，
// 再与金标准比对。用法：
//   node scripts/mapping-model-eval.mjs [model] [--dry]
// 产物：data/mapping-predictions-<model>.json、mapping-model-report.md

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadLexicon } from '../src/lexicon/index.js';
import { evaluatePredicted, formatModelReport } from '../src/mapping/model-eval.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const model = process.argv[2] || 'qwen3:8b';
const dry = process.argv.includes('--dry');

const spec = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'mapping-eval.json'), 'utf8'));
const lex = loadLexicon();
const lemmas = [...new Set(lex.roots.flatMap((r) => [r.lemma_zh, r.lemma_en]).filter(Boolean))];

const prompt = [
  '你是迪文词根映射器。任务：把每个句子映射到给定词表中最相关的词根 lemma。',
  '规则：',
  '1) 只能从词表里选，原样输出 lemma（中文或英文均可）；',
  '2) 只输出句子中**实际表达**的概念，不要推测未出现的概念；',
  '3) 一个句子 0–4 个 lemma；若句中概念都不在词表，输出空数组；',
  '4) 严格输出 JSON：{"results":[{"id":"...","lemmas":["..."]}]}，不要解释。',
  '',
  '词表：' + lemmas.join('、'),
  '',
  '句子：',
  ...spec.cases.map((c) => c.id + ' | ' + c.text),
].join('\n');

if (dry) {
  console.log(prompt.slice(0, 800));
  process.exit(0);
}

function extractJson(text) {
  const t = String(text).trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch {}
  }
  return null;
}

async function callOllama(body) {
  const res = await fetch('http://127.0.0.1:11434/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300000),
  });
  if (!res.ok) {
    const detail = await res.text();
    const err = new Error('Ollama HTTP ' + res.status + ': ' + detail.slice(0, 200));
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const baseBody = {
  model,
  prompt,
  stream: false,
  options: { temperature: 0, num_predict: 2000 },
};
let payload;
try {
  payload = await callOllama({ ...baseBody, format: 'json', think: false });
} catch (e) {
  if (e.status !== 400) throw e;
  // 部分模型不支持 format=json / think，退回纯文本并自行抽取 JSON
  payload = await callOllama(baseBody);
}
const parsed = extractJson(payload.response || '');
if (!parsed || !Array.isArray(parsed.results)) {
  fs.writeFileSync(join(ROOT, 'data', 'mapping-predictions-' + model.replace(/[^a-z0-9.-]/gi, '_') + '.raw.txt'), payload.response || '', 'utf8');
  throw new Error('模型输出无法解析为 JSON');
}

const predictions = {};
for (const r of parsed.results) {
  if (r && typeof r.id === 'string') predictions[r.id] = Array.isArray(r.lemmas) ? r.lemmas : [];
}
for (const c of spec.cases) if (!predictions[c.id]) predictions[c.id] = [];

const result = evaluatePredicted(spec.cases, predictions);
fs.writeFileSync(
  join(ROOT, 'data', 'mapping-predictions-' + model.replace(/[^a-z0-9.-]/gi, '_') + '.json'),
  JSON.stringify({ model, generatedAt: new Date().toISOString(), predictions }, null, 2) + '\n',
  'utf8',
);
fs.writeFileSync(join(ROOT, 'mapping-model-report.md'), formatModelReport(result, { model }), 'utf8');

console.log(JSON.stringify({
  model,
  cases: result.cases,
  precision: result.precision,
  recall: result.recall,
  f1: result.f1,
  exact: result.exact,
  statusRate: result.statusRate,
  unknownLemmas: result.unknownLemmas,
}, null, 2));
