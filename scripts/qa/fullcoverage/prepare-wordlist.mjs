// 全覆盖词表准备：从 jieba 词典过滤常用复合词（未收录），分片供 3-5 个 1-D 策展 worker 并行。
// 用法：node scripts/qa/fullcoverage/prepare-wordlist.mjs [minFreq=100] [shards=5]
import fs from 'node:fs';
import { loadLexicon } from '../../../src/lexicon/index.js';
const D = new URL('../../../', import.meta.url);
const minFreq = parseInt(process.argv[2] || '100', 10);
const shards = parseInt(process.argv[3] || '5', 10);
const lex = loadLexicon();
const covered = new Set(lex.roots.map((r) => r.lemma_zh));
const dictPath = new URL('node_modules/@node-rs/jieba/dict.txt', D);
const lines = fs.readFileSync(dictPath, 'utf8').split('\n');
const CJK = /^[\u3400-\u9fff\uf900-\ufaff]+$/;
const words = [];
const seen = new Set();
for (const line of lines) {
  const parts = line.trim().split(/\s+/);
  if (parts.length < 2) continue;
  const w = parts[0]; const freq = parseInt(parts[1], 10);
  if (!CJK.test(w)) continue;            // 纯汉字
  if (w.length < 2 || w.length > 4) continue; // 复合词 2-4 字
  if (freq < minFreq) continue;          // 常用
  if (covered.has(w) || seen.has(w)) continue; // 未收录 + 去重
  seen.add(w);
  words.push({ word: w, freq });
}
words.sort((a, b) => b.freq - a.freq); // 高频优先
const outDir = new URL('tmp/fullcoverage/', D);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(new URL('wordlist.json', outDir), JSON.stringify({ format: 'diwen-fullcoverage-wordlist/1', source: 'jieba-dict(MIT)', minFreq, total: words.length, words }, null, 1) + '\n');
// 轮转分片（高频均匀分布到各 shard）
const shardWords = Array.from({ length: shards }, () => []);
words.forEach((w, i) => shardWords[i % shards].push(w));
for (let i = 0; i < shards; i++) {
  fs.writeFileSync(new URL('shard-' + i + '.json', outDir), JSON.stringify({ shard: i, n: shardWords[i].length, words: shardWords[i] }, null, 1) + '\n');
}
console.log('total common uncovered compounds:', words.length, '| minFreq', minFreq, '| shards', shards, '| per-shard ~', Math.ceil(words.length / shards));
console.log('top20:', words.slice(0, 20).map((w) => w.word + ':' + w.freq).join(' '));