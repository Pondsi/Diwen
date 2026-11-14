// 将 roots 中所有概念同步到 zh/en 表层（含新 41 词 + 核心缺词补充词形）
// 1) 凡 roots 有而 zh/en 缺的，用 lemma 补
// 2) 补充常见核心词形映射（zh/en 表层增加日常词形）
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const roots = JSON.parse(readFileSync(join(root, 'data', 'roots.json'), 'utf8'));

// 补充词形（概念 lemma -> 额外常用词形列表）
const EXTRA_ZH = {
  '天空': ['天'], '土地': ['地'], '白天': ['日'], '夜晚': ['夜'],
  '给予': ['给'], '关闭': ['关'], '害怕': ['怕'], '散步': ['走'],
  '错误': ['错'], '学习': ['学'], '工作': ['干活'], '吃饭': ['吃'], '一个人': ['人'],
};
const EXTRA_EN = {
  'sky': ['heaven'], 'day': ['daytime'], 'night': ['nighttime'],
  'give': ['gift-verb'], 'close': ['shut'], 'afraid': ['scared'],
};

function sync(lang, path, extra) {
  const pack = JSON.parse(readFileSync(path, 'utf8'));
  const ids = new Set(Object.values(pack.concepts));
  // 补 root lemma
  let added = 0;
  for (const r of roots) {
    if (ids.has(r.id)) continue;
    const lemma = lang === 'zh' ? r.lemma_zh : r.lemma_en;
    if (!lemma) continue;
    if (pack.concepts[lemma] !== undefined && pack.concepts[lemma] !== r.id) continue;
    pack.concepts[lemma] = r.id;
    ids.add(r.id);
    added += 1;
  }
  // 补额外词形
  const byLemma = new Map(roots.map((r) => [lang === 'zh' ? r.lemma_zh : r.lemma_en, r]));
  let extraAdded = 0;
  for (const [lemma, forms] of Object.entries(extra)) {
    const r = byLemma.get(lemma);
    if (!r) continue;
    for (const f of forms) {
      if (pack.concepts[f] === undefined) { pack.concepts[f] = r.id; extraAdded += 1; }
    }
  }
  pack.size = Object.keys(pack.concepts).length;
  writeFileSync(path, JSON.stringify(pack, null, 2) + '\n', 'utf8');
  return { added, extraAdded, size: pack.size };
}

const zh = sync('zh', join(root, 'data', 'surfaces', 'zh.json'), EXTRA_ZH);
const en = sync('en', join(root, 'data', 'surfaces', 'en.json'), EXTRA_EN);
console.log('zh:', JSON.stringify(zh), ' en:', JSON.stringify(en));
console.log(`roots=${roots.length} 对齐: ${zh.size === roots.length && en.size === roots.length}`);