// 覆盖度量：词表到底能覆盖多少自然语文本（不是"映射准不准"）。
//
// 指标：命中词根数、字符覆盖率、三态分布、未命中片段（用于补词表）。
// 同时给出容量口径：词根数 / 组合空间（1500）。

import { loadLexicon } from '../lexicon/index.js';
import { mapText, resolveMode } from './index.js';

const CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const ASCII_WORD = /[A-Za-z]/;

// 功能词（不承载命题内容；且不在词表中时才剔除）
const STOPWORDS = new Set([
  '的','了','在','是','我','你','他','她','它','我们','你们','他们','这','那','这个','那个','一个',
  '和','与','及','或','但','而','就','都','也','还','很','更','最','不','没','会','能','要','把','被',
  '对','从','到','向','往','于','为','以','因为','所以','如果','虽然','但是','然后','而且','并且','以及',
  '等','啊','呢','吧','吗','呀','哦','嗯','着','过','地','得','之','其','此','该','每','各','些','么','什么',
  '怎么','为什么','哪','哪里','谁','可以','应该','必须','需要','进行','通过','根据','按照','为了','或者',
]);

function unmatchedText(text, spans) {
  const covered = new Set();
  for (const s of spans) for (let i = s.start; i < s.end; i += 1) covered.add(i);
  let out = '';
  for (let i = 0; i < text.length; i += 1) out += covered.has(i) ? ' ' : text[i];
  return out;
}

function bigrams(text) {
  const out = [];
  const clean = text.replace(/\s+/g, '');
  for (let i = 0; i + 1 < clean.length; i += 1) {
    const pair = clean.slice(i, i + 2);
    if (CJK.test(pair[0]) && CJK.test(pair[1])) out.push(pair);
  }
  return out;
}

export function measureCoverage(cases, options = {}) {
  // 在循环之前验证，空用例也不能绕过显式中文入口合同。
  const mode = resolveMode(options); // 决策⑥：唯一默认点解析，空用例同样校验
  const lex = options.lexicon || loadLexicon();
  const statusCount = { STRUCTURED: 0, FALLBACK_TEXT: 0, REJECT: 0 };
  const gapCount = new Map();
  const rows = [];
  let hit = 0;
  let coverageSum = 0;
  let contentSum = 0;

  for (const c of cases) {
    const r = mapText(c.text, lex, { ...options, lang: mode });
    statusCount[r.status] += 1;
    if (r.roots.length > 0) hit += 1;
    coverageSum += r.coverage;
    const isContent = (ch) => /\p{L}/u.test(ch) && !STOPWORDS.has(ch);
    const contentChars = [...c.text].filter(isContent).length;
    const spanChars = new Set();
    for (const s of r.spans || []) for (let i = s.start; i < s.end; i += 1) spanChars.add(i);
    let matchedContent = 0;
    for (let i = 0; i < c.text.length; i += 1) if (spanChars.has(i) && isContent(c.text[i])) matchedContent += 1;
    const contentCoverage = contentChars === 0 ? 0 : matchedContent / contentChars;
    contentSum += contentCoverage;
    const gaps = bigrams(unmatchedText(c.text, r.spans || []));
    for (const g of gaps) gapCount.set(g, (gapCount.get(g) || 0) + 1);
    rows.push({
      id: c.id,
      status: r.status,
      roots: r.roots,
      coverage: Number(r.coverage.toFixed(3)),
      contentCoverage: Number(contentCoverage.toFixed(3)),
      gapBigrams: [...new Set(gaps)],
    });
  }

  const roots = lex.roots;
  const fields = {};
  for (const r of roots) fields[r.field] = (fields[r.field] || 0) + 1;
  const capacity = 128 * 25; // 视觉带组合空间（机器带已删除，round181）
  const topGaps = [...gapCount.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 20);

  return {
    cases: rows.length,
    ...(mode === 'zh' ? { mappingMode: 'zh', independentChineseEvaluation: false } : {}),
    hitRate: Number((hit / rows.length).toFixed(4)),
    avgCoverage: Number((coverageSum / rows.length).toFixed(4)),
    avgContentCoverage: Number((contentSum / rows.length).toFixed(4)),
    statusCount,
    inventory: {
      roots: roots.length,
      capacity,
      utilization: Number((roots.length / capacity).toFixed(4)),
      fields,
    },
    topGaps,
    rows,
  };
}

export function formatCoverageReport(result, meta = {}) {
  const lines = [];
  lines.push('# 词表覆盖度量报告', '');
  if (result.mappingMode === 'zh') lines.push('> 预测入口：显式中文；仅词形与字符覆盖度量，不构成独立中文语义验收，覆盖率不等于准确率。', '');
  if (meta.label) lines.push('> 数据集：' + meta.label);
  lines.push('> 用例：' + result.cases + '；命中率（≥1 词根）：' + (result.hitRate * 100).toFixed(1) + '%；平均字符覆盖率：' + (result.avgCoverage * 100).toFixed(1) + '%；内容词覆盖率：' + (result.avgContentCoverage * 100).toFixed(1) + '%。');
  lines.push('> 三态：STRUCTURED ' + result.statusCount.STRUCTURED + ' / FALLBACK_TEXT ' + result.statusCount.FALLBACK_TEXT + ' / REJECT ' + result.statusCount.REJECT + '。', '');
  lines.push('## 词表容量', '', '| 项 | 值 |', '|---|---|');
  lines.push('| 词根数 | ' + result.inventory.roots + ' |');
  lines.push('| 组合空间 | ' + result.inventory.capacity + ' |');
  lines.push('| 利用率 | ' + (result.inventory.utilization * 100).toFixed(1) + '% |');
  lines.push('| 语义场 | ' + Object.entries(result.inventory.fields).map(([k, v]) => k + ' ' + v).join('、') + ' |', '');
  lines.push('## 未命中二元片段（Top 20）', '', '| 片段 | 次数 |', '|---|---|');
  for (const [g, n] of result.topGaps) lines.push('| ' + g + ' | ' + n + ' |');
  lines.push('', '## 逐条', '', '| id | 状态 | 覆盖率 | 词根 |', '|---|---|---|---|');
  for (const r of result.rows) lines.push('| ' + r.id + ' | ' + r.status + ' | ' + (r.coverage * 100).toFixed(0) + '% | ' + r.roots.join(',') + ' |');
  return lines.join('\n') + '\n';
}
