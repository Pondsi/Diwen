// find-export.mjs —— find 导出格式的 CLI 端回归
//
// 验的是「文件能直接喂给下游」：CSV 有 BOM 且列数固定、TSV 无 BOM、
// JSONL 一行一对象、--out 落盘行数正确、义阙行释义必须为空、
// 不给 --limit 时导出全部命中（默认 50 会静默截断）。

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIND_COLUMNS, FIND_ROW_KEYS, slimFindChar, projectRows } from '../src/find-view.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'src', 'cli.js');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-find-'));

let passed = 0;
const ok = () => { passed += 1; };

const run = (args) => {
  const r = spawnSync(process.execPath, [CLI, 'find', ...args], { encoding: 'utf8', timeout: 180000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

try {
  // 1) 默认 table 输出仍可用
  const t = run(['--radical', '水', '--limit', '2']);
  assert.equal(t.code, 0);
  assert.ok(t.out.includes('命中'));
  assert.ok(t.out.includes('码位'));
  ok();

  // 2) csv → 文件：BOM 开头、列数固定、行数 = 命中数
  const csvPath = path.join(TMP, 'out.csv');
  const gapTotal = (() => {
    const r = run(['--radical', '水', '--gap', '--format', 'json']);
    assert.equal(r.code, 0);
    return JSON.parse(r.out).total;
  })();
  const c = run(['--radical', '水', '--gap', '--format', 'csv', '--out', csvPath]);
  assert.equal(c.code, 0);
  assert.ok(c.err.includes('已写入'), '写文件时确认信息应走 stderr');
  const buf = fs.readFileSync(csvPath);
  assert.deepEqual([...buf.slice(0, 3)], [0xef, 0xbb, 0xbf], 'CSV 必须带 UTF-8 BOM，否则 Excel 按 GBK 解会乱码');
  const csvLines = buf.toString('utf8').replace(/^\ufeff/, '').replace(/\r\n$/, '').split('\r\n');
  assert.equal(csvLines.length, gapTotal + 1, '应导出全部义阙字 + 表头');
  assert.equal(csvLines[0].split(',').length, FIND_COLUMNS.length, '列数必须等于共享列定义');
  ok();

  // 3) --no-bom 关掉 BOM
  const csvNoBom = path.join(TMP, 'nobom.csv');
  const c2 = run(['--radical', '水', '--format', 'csv', '--limit', '5', '--out', csvNoBom, '--no-bom']);
  assert.equal(c2.code, 0);
  assert.deepEqual([...fs.readFileSync(csvNoBom).slice(0, 3)], [...Buffer.from('字,码', 'utf8').slice(0, 3)]);
  ok();

  // 4) tsv → 文件：无 BOM、制表符分列
  const tsvPath = path.join(TMP, 'out.tsv');
  const s = run(['--radical', '水', '--format', 'tsv', '--limit', '5', '--out', tsvPath]);
  assert.equal(s.code, 0);
  const tsvText = fs.readFileSync(tsvPath, 'utf8');
  assert.ok(!tsvText.startsWith('\ufeff'), 'TSV 不应带 BOM');
  const tsvLines = tsvText.replace(/\n$/, '').split('\n');
  assert.equal(tsvLines.length, 6);
  assert.equal(tsvLines[0].split('\t').length, FIND_COLUMNS.length);
  ok();

  // 5) jsonl：一行一对象，字段可解析，含全部列键
  const j = run(['--radical', '水', '--limit', '4', '--format', 'jsonl']);
  assert.equal(j.code, 0);
  const jl = j.out.replace(/\n$/, '').split('\n');
  assert.equal(jl.length, 4);
  const row = JSON.parse(jl[0]);
  for (const key of ['char', 'cp', 'semanticClass', 'liushu', 'gap']) assert.ok(key in row, `缺字段 ${key}`);
  ok();

  // 6) 义阙行导出的释义列必须留空，不得出现「义阙」以外的填充
  const gapRows = run(['--radical', '水', '--gap', '--format', 'jsonl', '--limit', '3']).out
    .replace(/\n$/, '').split('\n').map((l) => JSON.parse(l));
  for (const g of gapRows) {
    assert.equal(g.gap, true);
    assert.equal(g.meaning, null, '义阙行释义必须为 null');
  }
  ok();

  // 7) json 格式带分页元信息
  const jm = JSON.parse(run(['--radical', '水', '--format', 'json', '--limit', '3']).out);
  for (const key of ['total', 'offset', 'returned', 'hasMore', 'nextOffset', 'filters', 'chars']) {
    assert.ok(key in jm, `json 输出缺 ${key}`);
  }
  assert.equal(jm.returned, 3);
  ok();

  // 8) 非法 format 被拒
  const bad = run(['--radical', '水', '--format', 'xlsx']);
  assert.notEqual(bad.code, 0);
  assert.ok(bad.err.includes('未支持的格式'));
  ok();

  // 9) 无筛选条件被拒（不给条件就不该扫全表）
  const empty = run(['--format', 'csv']);
  assert.notEqual(empty.code, 0);
  assert.ok(empty.err.includes('至少给一个筛选条件'));
  ok();
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

// 10) 行投影白名单必须与 slimFindChar 的真实键一一对应
// 若有人给 slimFindChar 加字段却忘了更新 FIND_ROW_KEYS，投影会永远选不出那个新键
// （用户请求它会得到「未知的字段名」）——这条断言就是那个漏的闸。
{
  const row = slimFindChar({
    char: '水', cp: 'U+6C34', radicalZh: '水', strokes: 4, pinyin: 'shui3',
    meaningZh: '义', source: 'kangxi',
  });
  assert.deepEqual([...FIND_ROW_KEYS].sort(), Object.keys(row).sort(),
    'FIND_ROW_KEYS 必须与 slimFindChar 的真实键一一对应');

  const proj = projectRows([row], ['meaning', 'char']);
  assert.deepEqual(Object.keys(proj[0]), ['meaning', 'char'], '投影按请求顺序保留键');
  assert.equal(proj[0].meaning, row.meaning, '投影后的值不得丢失');
  assert.equal(proj[0].char, '水');
  assert.ok(!('cp' in proj[0]), '未请求的键不得出现');
  ok();
}

// 11) CLI --fields：与 HTTP 同一套白名单与同一条限制
{
  const p = run(['--radical', '水', '--limit', '2', '--fields', 'meaning,char', '--format', 'json']);
  assert.equal(p.code, 0, p.err.slice(0, 200));
  const body = JSON.parse(p.out);
  assert.deepEqual(body.fields, ['meaning', 'char'], '回显必须按请求顺序');
  for (const row of body.chars) assert.deepEqual(Object.keys(row), ['meaning', 'char'], '每行只含请求的键');
  assert.equal(body.total, 1639, '投影不得改变 total');

  // 与 table 冲突：导出列定死，不接受投影
  const conflict = run(['--radical', '水', '--fields', 'char']);
  assert.notEqual(conflict.code, 0);
  assert.ok(conflict.err.includes('只能与 --format json 一起用'), conflict.err.slice(0, 120));

  // 未知字段：报错并回可用键清单
  const unknown = run(['--radical', '水', '--fields', 'nope', '--format', 'json']);
  assert.notEqual(unknown.code, 0);
  assert.ok(unknown.err.includes('未知的字段名'));
  assert.ok(unknown.err.includes('char'), '错误信息里应回可用键');
  ok();
}

// 12) CLI --after：与 --offset 互斥，且翻页结果与 offset 逐条一致
{
  const conflict = run(['--radical', '水', '--after', 'strokes|4|水', '--offset', '3']);
  assert.notEqual(conflict.code, 0);
  assert.ok(conflict.err.includes('互斥'), conflict.err.slice(0, 120));

  // 用游标翻完全部，与 offset 翻完全部逐条比对（limit=7 走满 236 页）
  const page = (args) => {
    const r = run(['--radical', '水', '--limit', '7', ...args, '--format', 'json']);
    assert.equal(r.code, 0, r.err.slice(0, 200));
    return JSON.parse(r.out);
  };
  let cur = null;
  const seen = [];
  let pages = 0;
  do {
    const p = page(cur ? ['--after', cur] : []);
    assert.equal(p.sort, 'strokes');
    if (cur) assert.equal(p.nextOffset, null, '游标模式下 nextOffset 必须为 null');
    seen.push(...p.chars.map(c => c.char));
    cur = p.nextCursor;
    pages += 1;
    assert.ok(pages < 400, '游标翻页不终止');
  } while (cur);

  let off = [];
  let offset = 0;
  for (;;) {
    const p = page(['--offset', String(offset)]);
    off.push(...p.chars.map(c => c.char));
    if (!p.hasMore) break;
    offset = p.nextOffset;
    assert.ok(off.length < 5000, 'offset 翻页不终止');
  }
  assert.deepEqual(seen, off, '游标翻页必须与 offset 翻页逐条一致');
  assert.equal(new Set(seen).size, seen.length, '游标翻页不得重复');
  assert.equal(seen.length, 1639);
  ok();
}

// 13) --columns 导出列裁剪：表头与数据列同步收窄，默认仍是全列
{
  const all = run(['--radical', '水', '--format', 'csv', '--limit', '5', '--out', path.join(TMP, 'all.csv'), '--no-bom']);
  assert.equal(all.code, 0, all.err.slice(0, 200));
  const allHead = fs.readFileSync(path.join(TMP, 'all.csv'), 'utf8').split('\r\n')[0];
  assert.equal(allHead.split(',').length, FIND_COLUMNS.length, '默认必须是全列');

  const cutPath = path.join(TMP, 'cut.csv');
  const cut = run(['--radical', '水', '--format', 'csv', '--limit', '5', '--out', cutPath, '--no-bom', '--columns', 'char,class,meaning']);
  assert.equal(cut.code, 0, cut.err.slice(0, 200));
  const cutLines = fs.readFileSync(cutPath, 'utf8').replace(/\r\n$/, '').split('\r\n');
  const cutHead = cutLines[0].split(',');
  assert.equal(cutHead.length, 3, '裁剪后列数必须是 3');
  assert.deepEqual(cutHead, ['字', '义类', '释义'], '表头必须按请求的列与顺序');
  for (const line of cutLines.slice(1)) {
    assert.equal(line.split(',').length, 3, '数据行列数必须与表头一致');
  }
  ok();

  // 与 --fields 互斥（两套键，不能混着用）
  const conflict = run(['--radical', '水', '--columns', 'char', '--format', 'json']);
  assert.notEqual(conflict.code, 0);
  assert.ok(conflict.err.includes('columns 只能与导出格式一起用'), conflict.err.slice(0, 120));

  // 未知列名：报错并回可用列清单
  const bad = run(['--radical', '水', '--columns', 'nope', '--format', 'csv']);
  assert.notEqual(bad.code, 0);
  assert.ok(bad.err.includes('未知的列名'));
  assert.ok(bad.err.includes('char'), '错误信息里应回可用列');
  ok();

  // 15) FIND_COLUMNS 的 from 路径与 get 必须指同一处取值
  // from 是「行键 → 导出列」映射（/schema 的 exportColumns）的单一事实来源；
  // 它与 get 一旦漂移，文档教客户端换算出来的列值就是错的——逐列在满值行与稀疏行上核对。
  {
    const pathValue = (row, from) => from.split('.').reduce((v, k) => (v == null ? undefined : v[k]), row);
    const full = {
      char: '水', cp: 'U+6C34', radical: '水', strokes: 4, pinyin: 'shuǐ',
      meaning: '释义', meaningSource: 'src', gap: false,
      semanticClass: { class: '自然·水火' }, ids: { primary: 'IDS1' },
      composition: { text: '构形' }, liushu: { type: '象形', source: 'shuowen' },
      liushuFinal: { type: '会意' }, phoneticCandidate: { char: '每' },
      kangxiRef: 'p1', hanyuDazidianRef: 'p2',
    };
    const sparse = { char: 'X', meaning: null };
    for (const col of FIND_COLUMNS) {
      assert.equal(col.get(full), pathValue(full, col.from),
        `列 ${col.key} 的 get 与 from=${col.from} 取值不一致`);
      assert.equal(col.get(sparse), pathValue(sparse, col.from) ?? '',
        `列 ${col.key} 在稀疏行上 get 与 from=${col.from} 不一致（缺值应落空串）`);
      assert.ok(FIND_ROW_KEYS.includes(col.from.split('.')[0]),
        `列 ${col.key} 的 from 首段 ${col.from.split('.')[0]} 不在 FIND_ROW_KEYS 里`);
    }
    // 反向验证：把 class 的 from 改错，上面的核对必须能抓到（否则断言是空转）
    const wrong = FIND_COLUMNS.find(c => c.key === 'class').get(full);
    assert.notEqual(wrong, pathValue(full, 'liushu.type'), '改错 from 后必须与 get 对不上');
    ok();
  }
}

console.log(`find 导出格式通过 ${passed} 项`);
if (passed !== 15) { console.error(`期望 15 项，实为 ${passed} 项`); process.exit(1); }
