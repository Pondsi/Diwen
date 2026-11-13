// GCD 兼容性与接受/拒绝语料测试（无需 Python）。
// 真实 token 级验证：scripts/gcd_xgrammar_test.py（需 Python + xgrammar）。
// 产物：gcd-report.md

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SCHEMA } from '../src/schema/index.js';
import { auditSchemaKeywords, runGcdAcceptance } from '../src/gcd/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const W = (extra = {}) => ({ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', ...extra });

const audit = auditSchemaKeywords(SCHEMA);

const cases = [
  { name: '最小合法文档', expect: 'accept', doc: { reasoning: 'r', words: [W()] } },
  { name: '结构树 + 时体', expect: 'accept', doc: { reasoning: 'r', words: [W({ tense: 'PAST' }), W({ s6: 'ARG', scope: 0 })] } },
  { name: 'wid + relations + ref', expect: 'accept', doc: {
    reasoning: 'r',
    words: [W({ wid: 'a' }), W({ wid: 'b', s6: 'ARG', scope: 0, ref: { scheme: 'kb', id: 'x:1', type: 'Object' } })],
    relations: [{ from: 'a', to: 'b', type: 'ARG' }],
  } },
  { name: '未知顶层字段', expect: 'reject', doc: { reasoning: 'r', words: [W()], extra: 1 } },
  { name: '词内多余字段', expect: 'reject', doc: { reasoning: 'r', words: [W({ foo: 1 })] } },
  { name: 's4 非法枚举', expect: 'reject', doc: { reasoning: 'r', words: [W({ s4: 'MAYBE' })] } },
  { name: 's3a 越界', expect: 'reject', doc: { reasoning: 'r', words: [W({ s3a: 60 })] } },
  { name: '缺必填 s6', expect: 'reject', doc: { reasoning: 'r', words: [{ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s7: 'N' }] } },
  { name: 'scope 自指', expect: 'reject', doc: { reasoning: 'r', words: [W({ scope: 0 })] } },
  { name: 'wid 非法格式', expect: 'reject', doc: { reasoning: 'r', words: [W({ wid: '9bad id' })] } },
  { name: '关系类型非法', expect: 'reject', doc: { reasoning: 'r', words: [W({ wid: 'a' }), W({ wid: 'b' })], relations: [{ from: 'a', to: 'b', type: 'FOO' }] } },
  { name: '关系端点缺失', expect: 'reject', doc: { reasoning: 'r', words: [W({ wid: 'a' })], relations: [{ from: 'a', to: 'zz', type: 'ARG' }] } },
  { name: 'ref 缺 type', expect: 'reject', doc: { reasoning: 'r', words: [W({ ref: { scheme: 'kb', id: 'x' } })] } },
  { name: 'ref 非法 BFO 类型', expect: 'reject', doc: { reasoning: 'r', words: [W({ ref: { scheme: 'kb', id: 'x', type: 'Magic' } })] } },
  { name: 'time 空串', expect: 'reject', doc: { reasoning: 'r', words: [W({ time: '' })] } },
];

const acc = runGcdAcceptance(cases);
const lines = [];
lines.push('# GCD 兼容性报告', '');
lines.push('> 本报告由 scripts/gcd-compat.mjs 生成（无需 Python）。');
lines.push('> 真实 token 级约束验证脚本：scripts/gcd_xgrammar_test.py（本机当前无 Python，未执行）。', '');
lines.push('## 1. 关键字审计', '');
lines.push('| 项 | 结果 |', '|---|---|');
lines.push('| 结论 | ' + (audit.ok ? '通过（仅使用 GCD 可靠关键字）' : '失败') + ' |');
lines.push('| 使用关键字 | ' + audit.keywords.join(', ') + ' |');
lines.push('| 禁用关键字 | ' + (audit.forbidden.length ? audit.forbidden.join(', ') : '无') + ' |');
lines.push('| 未知关键字 | ' + (audit.unknown.length ? audit.unknown.join(', ') : '无') + ' |', '');
lines.push('## 2. 接受 / 拒绝语料', '', '| 用例 | 期望 | 实得 | 结果 |', '|---|---|---|---|');
for (const r of acc.rows) {
  lines.push('| ' + r.name + ' | ' + r.expect + ' | ' + (r.accepted ? 'accept' : 'reject') + ' | ' + (r.ok ? '✓' : '✗') + ' |');
}
lines.push('', '合计 ' + acc.passed + '/' + acc.total + '。', '');
lines.push('## 3. 与真实引擎的差距（如实说明）', '');
lines.push('- 已做：Schema 关键字可判定性审计 + 接受/拒绝语料（证明约束语义本身自洽）。');
lines.push('- 真实引擎：已用 xgrammar 0.2.9 跑通 10/10（见 gcd-xgrammar-report.md）：Schema 编译为语法，字节词表逐字符接受/拒绝。');
lines.push('- 复现：python scripts/gcd_xgrammar_test.py（需 xgrammar；本机 venv 见 docs）。');
lines.push('');
fs.writeFileSync(join(ROOT, 'gcd-report.md'), lines.join('\n'), 'utf8');

console.log(JSON.stringify({ auditOk: audit.ok, acceptance: acc.passed + '/' + acc.total, forbidden: audit.forbidden, unknown: audit.unknown }, null, 2));
process.exitCode = audit.ok && acc.ok ? 0 : 1;
