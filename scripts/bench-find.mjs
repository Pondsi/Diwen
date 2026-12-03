// bench-find.mjs —— findChars 单次检索耗时：倒排索引 vs 全表扫描
//
//   node scripts/bench-find.mjs [--rounds 200] [--json] [--out docs/bench-find.json]
//
// 两个实现都在同一个进程里跑同一批查询，交替取样，取中位数：
//   索引版：src/grounding.mjs 的 findChars（round250 起走倒排索引）
//   扫描版：把 round249 之前的实现原样保留在下面（全表遍历 + 排序）
//
// 之所以把旧实现留在基准里：这样「快了多少」是当场测出来的，不是引用别人的历史数字。
// 交替取样 + 中位数是为了躲开这台机器上那种会翻转结论的噪声。

import fs from 'node:fs';
import path from 'node:path';
import { loadLangBase, findChars, findIndexFor } from '../src/grounding.mjs';
import { compareRecord } from '../src/find-index.mjs';

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const ROUNDS = Number(argOf('--rounds', 200));
const OUT = argOf('--out', null);
const AS_JSON = argv.includes('--json') || Boolean(OUT);

const NO_MEANING_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

// round249 及之前的实现，逐字保留
function scanFindChars(base, filters = {}) {
  const scope = filters.scope || 'all';
  const out = [];
  for (const [ch, rec] of base.meaningMap) {
    const sc = base.meaningScope.get(ch);
    if (scope === 'main' && sc !== 'main') continue;
    if (scope === 'ext' && sc !== 'extension') continue;
    const hasMeaning = !NO_MEANING_SOURCES.has(rec.source);
    if (filters.gap && hasMeaning) continue;
    if (filters.meaning && !hasMeaning) continue;
    if (filters.class && rec.semanticClass?.class !== filters.class) continue;
    if (filters.radical && (rec.radicalZh || rec.semanticClass?.radical) !== filters.radical) continue;
    if (filters.phonetic && rec.phoneticCandidate?.char !== filters.phonetic) continue;
    if (filters.compositionFrom && rec.composition?.radical !== filters.compositionFrom) continue;
    if (filters.liushu && rec.liushuClass?.type !== filters.liushu) continue;
    if (filters.liushuSource && rec.liushuClass?.source !== filters.liushuSource) continue;
    out.push(rec);
  }
  out.sort(compareRecord);
  const offset = Math.max(0, Number(filters.offset) || 0);
  const limit = filters.limit ? Math.max(0, Number(filters.limit)) : null;
  const page = limit === null ? out.slice(offset) : out.slice(offset, offset + limit);
  return {
    total: out.length, offset, limit, returned: page.length,
    hasMore: offset + page.length < out.length,
    nextOffset: offset + page.length < out.length ? offset + page.length : null,
    scope, filters, chars: page,
  };
}

function median(xs) {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const base = loadLangBase('zh');
const idx = findIndexFor();
const byClass = [...idx.byClass.keys()];
const byRadical = [...idx.byRadical.keys()];
const byPhonetic = [...idx.byPhonetic.keys()];

const CASES = [
  ['radical=水 limit=50', { radical: '水', limit: 50 }],
  ['radical=水 limit=500', { radical: '水', limit: 500 }],
  ['class=自然·水火 limit=500', { class: '自然·水火', limit: 500 }],
  ['liushu=形声 limit=500', { liushu: '形声', limit: 500 }],
  ['phonetic 单字 limit=50', { phonetic: byPhonetic[0], limit: 50 }],
  ['gap=1 scope=ext limit=500', { gap: true, scope: 'ext', limit: 500 }],
  ['meaning=1 scope=main limit=500', { meaning: true, scope: 'main', limit: 500 }],
  ['class+gap+scope ext limit=50', { class: byClass[0], gap: true, scope: 'ext', limit: 50 }],
  ['from=水 limit=50', { compositionFrom: byRadical[0], limit: 50 }],
  ['无筛选 limit=500', { limit: 500 }],
];

const rows = [];
// 预热：让 JIT 与索引都稳定下来，别把首次编译算进成绩
for (const [, f] of CASES) { findChars(f); scanFindChars(base, f); }

for (const [name, filters] of CASES) {
  const idxMs = [];
  const scanMs = [];
  let idxResult = null;
  let scanResult = null;
  let mismatch = false;
  for (let i = 0; i < ROUNDS; i += 1) {
    // 交替取样：奇偶轮换顺序，避免「第二个总是更热」这类系统性偏差
    if (i % 2 === 0) {
      const t1 = process.hrtime.bigint();
      idxResult = findChars(filters);
      idxMs.push(Number(process.hrtime.bigint() - t1) / 1e6);
      const t2 = process.hrtime.bigint();
      scanResult = scanFindChars(base, filters);
      scanMs.push(Number(process.hrtime.bigint() - t2) / 1e6);
    } else {
      const t2 = process.hrtime.bigint();
      scanResult = scanFindChars(base, filters);
      scanMs.push(Number(process.hrtime.bigint() - t2) / 1e6);
      const t1 = process.hrtime.bigint();
      idxResult = findChars(filters);
      idxMs.push(Number(process.hrtime.bigint() - t1) / 1e6);
    }
    if (idxResult.total !== scanResult.total) mismatch = true;
    if (idxResult.chars.length !== scanResult.chars.length) mismatch = true;
    else for (let k = 0; k < idxResult.chars.length; k += 1) {
      if (idxResult.chars[k].char !== scanResult.chars[k].char) { mismatch = true; break; }
    }
  }
  const a = median(idxMs);
  const b = median(scanMs);
  rows.push({
    query: name,
    total: idxResult.total,
    returned: idxResult.returned,
    indexMs: Number(a.toFixed(3)),
    scanMs: Number(b.toFixed(3)),
    speedup: Number((b / a).toFixed(1)),
    identical: !mismatch,
  });
}

const payload = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform} ${process.arch}`,
  rounds: ROUNDS,
  note: '每个查询交替跑索引版与扫描版各 rounds 次，取中位数（ms）。同一进程内同批查询，可直接对比。',
  indexBuildMs: Number(idx.builtMs.toFixed(1)),
  rows,
};

if (OUT) {
  const abs = path.resolve(OUT);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(payload, null, 1) + '\n', 'utf8');
  console.log(`已写入 ${abs}`);
} else if (AS_JSON) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log(`倒排索引建表 ${idx.builtMs.toFixed(1)}ms；每项 ${ROUNDS} 次取中位数；结果逐条比对一致 = 必须全为 true\n`);
  console.log(['查询', '命中', '返回', '索引 ms', '扫描 ms', '加速', '结果一致'].join('\t'));
  for (const r of rows) {
    console.log([r.query, r.total, r.returned, r.indexMs, r.scanMs, '×' + r.speedup, r.identical].join('\t'));
  }
}
