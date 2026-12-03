// build-l0-meanings-v11.mjs —— 构形档：为每个字补 IDS 构件分解
//
// 数据源：yi-bai/ids（MIT，Copyright 2021 Yi Bai），ids_lv0.txt
//   业界两个「正统」IDS 源 cjkvi/cjkvi-ids 与 chise/ids 均无 LICENSE，不可商用；
//   yi-bai/ids 是唯一许可干净的替代，实测覆盖 102,034 字。
//
// 产出：每个字新增 ids 字段
//   { primary, structure, components, radicalInComponents }
// structure 把 IDS 算子译成中文方位词，形式接近《说文》「从X，Y声」体例。
//
// 本步骤只增字段，不改动 meaningZh / source / semanticClass。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';
const IDS = CWD + '/tmp/mimo-p1-work/ids_lv0.txt';

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

const OPS = {
  '⿰': { zh: '左右', arity: 2 },
  '⿱': { zh: '上下', arity: 2 },
  '⿲': { zh: '左中右', arity: 3 },
  '⿳': { zh: '上中下', arity: 3 },
  '⿴': { zh: '全包围', arity: 2 },
  '⿵': { zh: '上三包围', arity: 2 },
  '⿶': { zh: '下三包围', arity: 2 },
  '⿷': { zh: '左三包围', arity: 2 },
  '⿸': { zh: '左上包围', arity: 2 },
  '⿹': { zh: '右上包围', arity: 2 },
  '⿺': { zh: '左下包围', arity: 2 },
  '⿻': { zh: '重叠', arity: 2 },
  '⿼': { zh: '未知', arity: 2 },
  '⿽': { zh: '未知', arity: 2 },
};
const OP_CHARS = Object.keys(OPS).join('');

// ── 读 IDS ──
const idsMap = new Map();
for (const line of fs.readFileSync(IDS, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const p = line.split('\t');
  if (p.length < 2) continue;
  const ch = p[0].trim();
  if ([...ch].length !== 1) continue;
  idsMap.set(ch, { primary: (p[1] || '').trim(), alt: (p[2] || '').trim() });
}
console.log(`IDS 条目: ${idsMap.size}`);

// ── IDS 解析 ──
// yi-bai 格式："⿱一𡗚;⿱一𡗚J" 多条序列以 ; 分隔，取首条为主；
// 构件后可能跟变体指示符（ascii 字母 / # / J 等），一律剥掉。
function normalize(seq) {
  return String(seq)
    .split(';')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/[.\s#]/g, '')
    .replace(/[A-Za-z]/g, '')
    .trim();
}

function cleanLeaf(ch) {
  return ch && ch.codePointAt(0) >= 0x2e80 ? ch : null;
}

function parse(seq, depth = 0) {
  if (depth > 8) return null;
  const s = normalize(seq);
  if (!s) return null;
  const head = [...s][0];
  const op = OPS[head];
  if (!op) return { leaf: head, rest: s.slice(head.length) };
  const args = [];
  let rest = s.slice(head.length);
  for (let i = 0; i < op.arity && rest; i++) {
    const sub = parse(rest, depth + 1);
    if (!sub) break;
    if (sub.leaf !== undefined) {
      args.push({ leaf: sub.leaf });
      rest = sub.rest;
    } else {
      args.push(sub);
      // 子节点消费的长度：用其渲染长度回溯不可靠，改为重新解析剩余
      const consumed = renderRawLength(sub);
      rest = rest.slice(consumed);
    }
  }
  if (!args.length) return { leaf: head, rest: s.slice(head.length) };
  return { op: head, args, rest };
}

// 计算某个子树在规范化字符串里占用的长度（重构法）
function renderRawLength(node) {
  if (node.leaf !== undefined) return node.leaf.length;
  return node.op.length + node.args.reduce((a, n) => a + renderRawLength(n), 0);
}

function render(node) {
  if (node.leaf !== undefined) return node.leaf;
  return node.op + node.args.map(render).join('');
}

function toStructure(node) {
  if (node.leaf !== undefined) return null;
  const zh = OPS[node.op]?.zh || '组合';
  const parts = node.args.map(a => (a.leaf !== undefined ? `「${a.leaf}」` : toStructure(a) || render(a)));
  return parts.length === 2 ? `${zh}(${parts[0]}, ${parts[1]})` : `${zh}(${parts.join(', ')})`;
}

function collectComponents(node, out = []) {
  if (node.leaf !== undefined) { out.push(node.leaf); return out; }
  for (const a of node.args) collectComponents(a, out);
  return out;
}

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/10' || ext.format !== 'diwen-l0-zh-meanings-ext/2') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

function annotate(chars, label) {
  let hasRecord = 0, withStructure = 0, radicalInComps = 0, noRecord = 0, incomplete = 0;
  const missSamples = [];
  for (const c of chars) {
    const v = idsMap.get(c.char);
    if (!v) { noRecord++; if (missSamples.length < 8) missSamples.push(c.char); continue; }
    hasRecord++;
    const tree = parse(v.primary);
    const rawComps = !tree ? [] : (tree.leaf !== undefined ? [tree.leaf] : [...new Set(collectComponents(tree))]);
    const comps = rawComps.map(cleanLeaf).filter(Boolean);
    // 完整结构要求算子参数齐全（部分原件含未知占位，如「⿱一#」）
    const complete = tree && tree.op && tree.args.length === OPS[tree.op]?.arity;
    const structure = complete ? toStructure(tree) : null;
    if (!complete) incomplete++;
    c.ids = {
      primary: normalize(v.primary),
      structure,
      components: comps,
      radicalInComponents: !!(c.radicalZh && comps.includes(c.radicalZh)),
    };
    if (structure) withStructure++;
    if (c.ids.radicalInComponents) radicalInComps++;
  }
  return { label, total: chars.length, hasRecord, withStructure, radicalInComps, noRecord, incomplete, missSamples };
}

const em = annotate(ext.chars, 'ext');
const mm = annotate(main.chars, 'main');

const LEGEND = {
  source: 'yi-bai/ids (ids_lv0.txt)',
  license: 'MIT (Copyright 2021 Yi Bai)',
  licenseNote: '业界两个「正统」IDS 源 cjkvi/cjkvi-ids 与 chise/ids 均无 LICENSE 声明，不可商用；'
    + 'yi-bai/ids 是唯一许可干净的替代，实测覆盖 102,034 字。',
  note: 'IDS 是字形构件分解，属客观字形事实，不是释义。structure 把算子译成中文方位词，'
    + '形式接近《说文》「从X，Y声」体例，但缺声旁标注——我们手上没有声旁识别数据。',
  ops: Object.fromEntries(Object.entries(OPS).map(([k, v]) => [k, v.zh])),
};

for (const [doc, s, fmt] of [[main, mm, 'diwen-l0-zh-meanings/11'], [ext, em, 'diwen-l0-zh-meanings-ext/3']]) {
  doc.format = fmt;
  doc.sources = [
    ...(doc.sources || []),
    { name: 'IDS 汉字构件分解', provider: 'github.com/yi-bai/ids', license: 'MIT',
      records: idsMap.size, usable: 'commercial', role: '构形档（字形构件分解）' },
  ];
  doc.idsLegend = LEGEND;
  doc.stats = {
    ...doc.stats,
    ids: {
      hasRecord: s.hasRecord,
      withStructure: s.withStructure,
      radicalInComponents: s.radicalInComps,
      noIds: s.noIds,
      coverage: Number((s.hasRecord / s.total).toFixed(4)), usableStructure: Number((s.withStructure / s.total).toFixed(4)),
    },
  };
}
ext.note = (ext.note || '') + ' v3 起每字带 ids（字形构件分解）。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 构形档 ===');
for (const s of [mm, em]) {
  console.log(`[${s.label}] ${s.total} 字`);
  console.log(`  有 IDS 记录: ${s.hasRecord} (${(s.hasRecord / s.total * 100).toFixed(2)}%)  可读结构: ${s.withStructure}  结构残缺: ${s.incomplete}  无记录: ${s.noRecord}`);
  console.log(`  部首出现在构件内: ${s.radicalInComps} (${(s.radicalInComps / s.total * 100).toFixed(2)}%)`);
  if (s.missSamples.length) console.log(`  缺 IDS 样例: ${s.missSamples.join(' ')}`);
}
console.log('\n结构样例:');
let n = 0;
for (const c of ext.chars) {
  if (!c.ids?.structure || n >= 10) continue;
  console.log(`  ${c.char} [${c.radicalZh}] ${c.ids.primary}  →  ${c.ids.structure}`);
  n++;
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
