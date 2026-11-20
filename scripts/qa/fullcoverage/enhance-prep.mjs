// verified-bulk 多义面增强生成 — 备料分片（task #102，round186-续）。
// 提取 verified-bulk 中 ≥2 content 义且尚未 enhance 的多义面，分 N 片供子代理生成 contrastive 定义+few-shot。
// 同时导出 holdout 文本（防火墙用，公理：冻结 holdout 不被污染）。
// 用法：node scripts/qa/fullcoverage/enhance-prep.mjs [shards=4]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const SHARDS = parseInt(process.argv[2] || '4', 10);
const verified = readJ('data/zh-sense-candidates-verified.json');
const vEntries = verified.entries || verified;
const enh = readJ('data/wsd-enhance.json');
const holdout = readJ('data/zh-sense-gold-holdout.json');
const holdoutTexts = (holdout.entries || []).map((e) => e.text).filter(Boolean);
// 多义面：≥2 个 content 义（concept!==null），且未在现有 enhance（gold 154 面）中。
const poly = [];
for (const e of vEntries) {
  const content = (e.senses || []).filter((s) => s.concept !== null && !s.verbatim);
  if (content.length < 2) continue;
  if (enh[e.surface]) continue;
  poly.push({
    surface: e.surface,
    senses: content.map((s) => ({ sense_key: s.sense_key, definitionZh: s.definitionZh || '', concept: s.concept, pinyin: s.pinyin || null })),
  });
}
const outDir = new URL('tmp/enhance-gen/', D);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(new URL('holdout-texts.json', outDir), JSON.stringify({ n: holdoutTexts.length, texts: holdoutTexts }, null, 1) + '\n');
const shards = Array.from({ length: SHARDS }, () => []);
poly.forEach((p, i) => shards[i % SHARDS].push(p));
shards.forEach((s, i) => fs.writeFileSync(new URL('shard-' + i + '.json', outDir), JSON.stringify({ shard: i, n: s.length, surfaces: s }, null, 1) + '\n'));
console.log('poly surfaces', poly.length, '| shards', SHARDS, '| per-shard', shards.map((s) => s.length).join('/'), '| holdout texts', holdoutTexts.length);