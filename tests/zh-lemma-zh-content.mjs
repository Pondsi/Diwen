import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateLexicon } from '../src/lexicon/index.js';

// lemma_zh 内容门禁（2026-11-16 第64轮新增）
//
// 起因：概念 289(enforce) 的 lemma_zh 曾被写成 "执行_g"（带内部语义标签）。
// 该形态永远不会出现在自然文本里，导致此概念在中文侧长期不可达。
// 原有 validateLexicon 只检查「lemma_zh 是否缺失」，内容错误可一路通过，
// 直到第61轮清理表层包时才偶然发现；而概念层的同一错误又留到第64轮。
//
// 本门禁确保：中文名必须是纯文本，不得含内部标记。

const ROOT = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const roots = JSON.parse(fs.readFileSync(`${ROOT}/data/roots.json`, 'utf8'));
let passed = 0;

// 1) 现有数据必须全部合规
const withUnderscore = roots.filter((r) => typeof r.lemma_zh === 'string' && r.lemma_zh.includes('_'));
assert.equal(
  withUnderscore.length,
  0,
  '存在含下划线的 lemma_zh: ' + JSON.stringify(withUnderscore.map((r) => ({ id: r.id, zh: r.lemma_zh }))),
);
passed++;

// 2) 现有词表整体校验通过
const check = validateLexicon(roots);
assert.equal(check.valid, true, '词表校验应通过，实际错误: ' + JSON.stringify(check.errors.slice(0, 3)));
passed++;

// 3) 反向：注入非法中文名必须被拦
const mutated = JSON.parse(JSON.stringify(roots));
mutated[0].lemma_zh = '测试_v';
const bad = validateLexicon(mutated);
assert.equal(bad.valid, false, '注入 测试_v 后应校验失败');
assert.ok(bad.errors.some((e) => /下划线/.test(e)), '错误信息应指出下划线问题');
passed += 2;

// 4) 反向：注入控制字符必须被拦
const mutated2 = JSON.parse(JSON.stringify(roots));
mutated2[0].lemma_zh = '测试\u0000';
const bad2 = validateLexicon(mutated2);
assert.equal(bad2.valid, false, '注入控制字符后应校验失败');
passed++;

// 5) 确认 289 已改为规范名（防回退）
const c289 = roots.find((r) => r.id === 289);
assert.ok(c289, '概念 289 应存在');
assert.equal(c289.lemma_zh, '强制执行', '289 的 lemma_zh 应为 强制执行');
assert.equal(c289.lemma_zh.includes('_'), false, '289 不应含下划线');
passed += 2;

console.log(
  JSON.stringify(
    { passed, total: passed, role: 'lemma_zh content gate (no internal tags in Chinese names)' },
    null,
    2,
  ),
);
