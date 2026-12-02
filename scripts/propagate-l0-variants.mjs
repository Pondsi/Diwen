// propagate-l0-variants.mjs — 用 Unihan 异体/简繁关系传递字义
import fs from 'node:fs';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const UNI = CWD + '/tmp/mimo-p1-work/unihan/Unihan_Variants.txt';
const MEAN = CWD + '/data/l0-zh-meanings.json';

// ── 1. 解析全部异体关系 ──────────────────────────────────────
const FIELDS = new Set(['kSemanticVariant', 'kSpecializedSemanticVariant', 'kSimplifiedVariant', 'kTraditionalVariant', 'kZVariant']);
const links = new Map(); // char -> Set<char>
const cpToChar = (cp) => { try { return String.fromCodePoint(parseInt(cp.replace('U+', ''), 16)); } catch { return null; } };

const rl = readline.createInterface({ input: fs.createReadStream(UNI, 'utf8'), crlfDelay: Infinity });
let n = 0;
for await (const line of rl) {
  if (!line || line.startsWith('#')) continue;
  const [cp, field, val] = line.split('\t');
  if (!FIELDS.has(field)) continue;
  const src = cpToChar(cp);
  if (!src) continue;
  if (!links.has(src)) links.set(src, new Set());
  for (const tok of String(val).split(/\s+/)) {
    const m = tok.match(/^(U\+[0-9A-Fa-f]+)/);
    if (!m) continue;
    const tgt = cpToChar(m[1]);
    if (tgt && tgt !== src) links.get(src).add(tgt);
  }
  n++;
}
console.log('异体关系行:', n, '| 源字数:', links.size);

// ── 2. 载入字义，建 char → record ────────────────────────────
const doc = JSON.parse(fs.readFileSync(MEAN, 'utf8'));
const byChar = new Map(doc.chars.map(c => [c.char, c]));

// ── 3. 传递：tier2b → 从异体继承 ─────────────────────────────
let rescued = 0;
let depth2 = 0;
const hasReal = (rec) => rec && rec.source !== 'tier2b-structural';

for (const [src, targets] of links) {
  const rec = byChar.get(src);
  if (!rec || hasReal(rec)) continue;
  // 一跳
  for (const t of targets) {
    const tr = byChar.get(t);
    if (hasReal(tr)) {
      rec.meaningZh = tr.meaningZh;
      rec.source = 'tier3-variant';
      rec.variantOf = t;
      rescued++;
      break;
    }
  }
}
// 二跳（对仍为 tier2b 的）
for (const [src, targets] of links) {
  const rec = byChar.get(src);
  if (!rec || hasReal(rec)) continue;
  for (const t of targets) {
    const tr = byChar.get(t);
    if (tr && tr.source === 'tier3-variant' && tr.variantOf) {
      const base = byChar.get(tr.variantOf);
      if (hasReal(base)) {
        rec.meaningZh = base.meaningZh;
        rec.source = 'tier3-variant';
        rec.variantOf = tr.variantOf;
        depth2++;
        break;
      }
    }
  }
}

// ── 4. 重算统计 ──────────────────────────────────────────────
const stat = {};
for (const c of doc.chars) stat[c.source] = (stat[c.source] || 0) + 1;
const real = (stat['tier1-distributional'] || 0) + (stat['tier2a-alignment'] || 0) + (stat['tier3-variant'] || 0);
doc.stats = {
  total: doc.chars.length,
  'tier1-distributional': stat['tier1-distributional'] || 0,
  'tier2a-alignment': stat['tier2a-alignment'] || 0,
  'tier3-variant': stat['tier3-variant'] || 0,
  'tier2b-structural': stat['tier2b-structural'] || 0,
  coverageByMeaning: Number((real / doc.chars.length).toFixed(4))
};
doc.note = 'L0 字义层：tier1 分布法 > tier2a 对齐翻译 > tier3 异体传递 > tier2b 结构兜底';
fs.writeFileSync(MEAN, JSON.stringify(doc, null, 1), 'utf8');

console.log('\n=== 异体传递结果 ===');
console.log('一跳救回:', rescued, '| 二跳救回:', depth2);
console.log(JSON.stringify(doc.stats, null, 1));
