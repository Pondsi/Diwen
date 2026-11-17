// 迪文云端 WSD 增强（round142）：C4 两遍自校验 / C5 分歧升级 / C6 检索增强 few-shot（bge-m3）。
// C3 ensemble / C14 云内级联 需多 cloud key（主人决策）；C12 监控 / C13 可靠性 见 scripts/qa。
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../data-dir.js';
const DEV_PATH = join(dataDir(), 'zh-sense-ambiguous-sentences.json');
let _devEmb = null;
function embed(texts, model = 'bge-m3:latest') {
  // ollama /api/embed 批量嵌入（本地，仅测试/检索用）
  const out = execSync(`curl -s -m 60 http://localhost:11434/api/embed -d '${JSON.stringify({ model, input: texts }).replace(/'/g, "'\\''")}'`, { encoding: 'utf8' });
  return JSON.parse(out).embeddings;
}
function cos(a, b) { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / (Math.sqrt(na) * Math.sqrt(nb) || 1); }
// C6 检索增强：为目标句检索最相似 dev 句（同 surface）作动态 few-shot
export function retrieveFewshot(surface, sentence, k = 2, model = 'bge-m3:latest') {
  const dev = JSON.parse(fs.readFileSync(DEV_PATH, 'utf8')).sentences.filter((s) => s.surface === surface && s.sense_key);
  if (!dev.length) return [];
  if (!_devEmb) _devEmb = new Map();
  const key = model + ':' + surface;
  if (!_devEmb.has(key)) { _devEmb.set(key, embed(dev.map((s) => s.sentence), model)); }
  const embs = _devEmb.get(key);
  const q = embed([sentence], model)[0];
  const scored = dev.map((s, i) => ({ s, score: cos(q, embs[i]) })).sort((a, b) => b.score - a.score);
  return scored.slice(0, k).map((x) => ({ sentence: x.s.sentence, sense_key: x.s.sense_key, source: 'retrieved', score: +x.score.toFixed(3) }));
}
// C5 分歧升级：投票不一致或低置信→标记 requiresReview（不硬选）
export function escalationFlag(votes, conf = null, threshold = 60) {
  const uniq = new Set(votes.filter((v) => v != null));
  const disagree = uniq.size > 1;
  const lowConf = conf != null && conf < threshold;
  return { requiresReview: disagree || lowConf, disagree, lowConf };
}
// C4 两遍自校验：第一遍选义后，对分歧/低置信例做第二遍批判复核（transport 注入批判 prompt）
export function buildCritiquePrompt(sentence, surface, firstPick, senses) {
  const defs = senses.map((s) => s.sense_key + '=' + (s.definitionZh || '')).join('; ');
  return `复核：句「${sentence}」中「${surface}」初判为 ${firstPick ?? 'null'}。候选:${defs}。请批判初判是否正确；若错误给出正确 sense_key，若正确重复初判。只输出 sense_key 或 null。`;
}