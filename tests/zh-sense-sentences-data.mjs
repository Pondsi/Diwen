// 决策⑭第四步歧义句集数据门禁：data/zh-sense-ambiguous-sentences.json。
// 机械校验：每义项≥2句、surface 唯一出现且 start/end 自洽、gold 与候选索引一致、覆盖全部义项。
// 句子为创作语境句（非语料来源），义项标签来自人工策展候选层；semanticApproval=false，不声称语义批准。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateSenseCandidates } from '../scripts/qa/validate-zh-sense-candidates.mjs';
import { loadLexicon } from '../src/lexicon/index.js';

const cand = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const data = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-ambiguous-sentences.json', import.meta.url), 'utf8'));
const rootIds = new Set(loadLexicon().roots.map((r) => r.id));
assert(validateSenseCandidates(cand, { rootIds }).valid);

assert.equal(data.format, 'diwen-zh-sense-sentences/1');
assert.equal(data.sourceLanguage, 'zh');
assert.equal(data.independentGold, false);
assert.equal(data.semanticApproval, false);
assert(Array.isArray(data.sentences) && data.sentences.length > 0);

const gold = new Map();
for (const e of cand.entries) for (const s of e.senses) gold.set(e.surface + '|' + s.sense_key, s);

const counts = new Map();
const seen = new Set();
for (const s of data.sentences) {
  const key = s.surface + '|' + s.sense_key;
  const g = gold.get(key);
  assert(g, '句集义项不在候选索引: ' + key);
  assert(/[㐀-鿿]/u.test(s.sentence), '句子须含中文: ' + key);
  assert.equal(s.sentence.split(s.surface).length - 1, 1, 'surface 须恰好出现一次: ' + key);
  assert.equal(s.sentence.slice(s.start, s.end), s.surface, 'start/end 须定位 surface: ' + key);
  assert.equal(s.end - s.start, s.surface.length);
  assert.equal(s.concept, g.concept, 'gold concept 须与候选一致: ' + key);
  assert.equal(s.verbatim, g.verbatim);
  const dedup = key + '|' + s.sentence;
  assert(!seen.has(dedup), '句集重复: ' + dedup);
  seen.add(dedup);
  counts.set(key, (counts.get(key) || 0) + 1);
}
for (const [key] of gold) assert((counts.get(key) || 0) >= 2, '每义项须≥2句: ' + key + ' 实际 ' + (counts.get(key) || 0));
assert.equal(counts.size, gold.size, '须覆盖候选索引全部义项');
console.log(`中文歧义句集门禁：${data.sentences.length} 句覆盖 ${counts.size} 义项（每义项≥2句），start/end 自洽、gold 与候选一致；无语义批准`);