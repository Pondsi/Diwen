// 把 roots 中 zh/en 表层缺失的概念（id 1117-1362）补进 data/surfaces/zh.json / en.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const roots = JSON.parse(readFileSync(join(root, 'data', 'roots.json'), 'utf8'));
const zhPath = join(root, 'data', 'surfaces', 'zh.json');
const enPath = join(root, 'data', 'surfaces', 'en.json');
const zh = JSON.parse(readFileSync(zhPath, 'utf8'));
const en = JSON.parse(readFileSync(enPath, 'utf8'));

const zhIds = new Set(Object.values(zh.concepts));
const enIds = new Set(Object.values(en.concepts));

let addZh = 0, addEn = 0, zhEmpty = 0, enEmpty = 0;
for (const r of roots) {
  if (!zhIds.has(r.id)) {
    const lemma = (r.lemma_zh || '').trim();
    if (!lemma) { zhEmpty++; continue; }
    if (zh.concepts[lemma] !== undefined && zh.concepts[lemma] !== r.id) {
      console.error(`ZH 冲突: ${lemma} 已属于 id ${zh.concepts[lemma]}，跳过 id ${r.id}`);
      continue;
    }
    zh.concepts[lemma] = r.id;
    zhIds.add(r.id);
    addZh++;
  }
  if (!enIds.has(r.id)) {
    const lemma = (r.lemma_en || '').trim();
    if (!lemma) { enEmpty++; continue; }
    if (en.concepts[lemma] !== undefined && en.concepts[lemma] !== r.id) {
      console.error(`EN 冲突: ${lemma} 已属于 id ${en.concepts[lemma]}，跳过 id ${r.id}`);
      continue;
    }
    en.concepts[lemma] = r.id;
    enIds.add(r.id);
    addEn++;
  }
}

zh.size = Object.keys(zh.concepts).length;
en.size = Object.keys(en.concepts).length;
writeFileSync(zhPath, JSON.stringify(zh, null, 2) + '\n', 'utf8');
writeFileSync(enPath, JSON.stringify(en, null, 2) + '\n', 'utf8');

console.log(`zh 新增 ${addZh} 条（lemma 为空 ${zhEmpty}），en 新增 ${addEn} 条（lemma 为空 ${enEmpty}）`);
console.log(`zh.size=${zh.size}（roots=${roots.length}），en.size=${en.size}`);
const ok = zh.size === roots.length && en.size === roots.length;
console.log(ok ? 'SYNC OK：zh/en 表层与 roots 完全对齐' : 'SYNC PARTIAL：仍有缺口');