// noise-shadow-run.mjs —— P5 自进化闭环演练（round266）：影子跑批 → 账本 → evolve 聚合。
//
//   node scripts/qa/noise-shadow-run.mjs [--n=12]
//
// 用生产建议三族（gemma3:12b + qwen3:8b + mimo-v2.6-flash，P1 2/3 门、P2/P4 全体一致门）
// 对确定性语料（gold 干净句 + 注错句 + 矛盾句对）跑 runNoiseLayers(record:true)。
// 只产事件账本与聚合报告，不改任何数据；文本不落盘（P5 账本只记哈希/计数）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runNoiseLayers } from '../../src/mapping/noise-layers.js';
import { loadLexicon } from '../../src/lexicon/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const N = parseInt(arg('n', '12'), 10); // 每类句数
const lex = loadLexicon();

// 语料（确定性）：gold 干净句 / 形近注错句 / 反义矛盾句
const gold = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zh-sense-gold-draft.json'), 'utf8'));
const clean = gold.entries.map((e) => e.text).filter((t) => t && t.length >= 8 && t.length <= 28).slice(0, N);
const CONFUSIONS = [['己', '已'], ['未', '末'], ['士', '土'], ['日', '曰']];
const typo = [];
for (const t of gold.entries.map((e) => e.text)) {
  if (typo.length >= N) break;
  if (!t || t.length < 8) continue;
  for (const [right, wrong] of CONFUSIONS) {
    const i = t.indexOf(right);
    if (i >= 0) { typo.push(t.slice(0, i) + wrong + t.slice(i + 1)); break; }
  }
}
const disc = [];
const pairs = [['干', '湿'], ['单身', '已婚'], ['真', '假'], ['开', '关'], ['高', '低'], ['黑', '白'], ['生', '死'], ['大', '小'], ['冷', '热'], ['善', '恶'], ['增加', '减少'], ['快', '慢']];
for (const [a, b] of pairs.slice(0, N)) disc.push('这个东西的状态是' + a + '。但另一个说法是它其实很' + b + '。');
const corpus = [...clean.map((t) => ({ kind: 'clean', text: t })), ...typo.map((t) => ({ kind: 'typo', text: t })), ...disc.map((t) => ({ kind: 'discourse', text: t }))];
console.log('影子语料:', corpus.length, '句（clean', clean.length, 'typo', typo.length, 'disc', disc.length, '）');

// 生产建议三族：本地两个 + 云一个（mimo key 只进内存）
const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');
const mimoModel = {
  label: 'mimo-v2.6-flash',
  call: async (prompt) => {
    const r = await fetch(MBASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MKEY },
      body: JSON.stringify({ model: 'mimo-v2.6-flash', temperature: 0.1, max_tokens: 1200, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(120000),
    });
    const j = await r.json();
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  },
};

const tally = {};
let i = 0;
for (const c of corpus) {
  i += 1;
  const r = await runNoiseLayers(c.text, {
    lex,
    models: ['gemma3:12b', 'qwen3:8b', mimoModel],
    record: true,
    eventSource: 'shadow',
    model: 'off', baseModel: 'off',
    misuseNLI: c.kind === 'clean', // 影子演练：误用门只在干净句上测 FPR，控制时长
  });
  for (const f of r.noise.flags) {
    const key = c.kind + '/' + f.type;
    tally[key] = (tally[key] || 0) + 1;
  }
  if (i % 10 === 0) console.log('  进度', i + '/' + corpus.length, JSON.stringify(tally));
}
console.log('影子跑批完成:', JSON.stringify(tally, null, 1));
console.log('下一步: node scripts/qa/noise-evolve.mjs');
