// 构式公理层：给 25 个 S3b 构式补上机器可检查的语义约束。
//
// 为什么需要：类型签名只回答"能不能组合"，不回答"组合出来是什么意思"。
// 18 个构式此前只是 inferred（有名字、有元数、无公理），
// 用它们做组合与推理等于用未定义算子——看起来严谨，实则不可判定。
//
// 公理语言（刻意极小，保证可判定）：
//   requires: 实例必须成立的事实（前置条件）
//   entails:  实例必然得出的事实（后承）
//   excludes: 实例不可能同时成立的事实（冲突）
// 原子：pred(a, b, ...)；参数只能是该公理声明的变量。

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { S3B_CONSTRUCTIONS } from '../core/constants.js';
import { dataDir } from '../data-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const AXIOMS_PATH = join(dataDir(), 'construction-axioms.json');

const ATOM_RE = /^([A-Za-z][A-Za-z0-9]*)\(([^()]*)\)$/;

export function parseAtom(text) {
  const m = ATOM_RE.exec(String(text).trim());
  if (!m) throw new Error('AXIOM_ERROR: 非法原子 ' + text);
  const args = m[2].trim() === '' ? [] : m[2].split(',').map((s) => s.trim());
  return { pred: m[1], args };
}

export function loadAxioms(path = AXIOMS_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/**
 * 校验公理库与构式常量是否一致、原子是否合法。
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateAxioms(data, constructions = S3B_CONSTRUCTIONS) {
  const errors = [];
  const push = (m) => errors.push(m);

  if (!data || typeof data !== 'object') return { valid: false, errors: ['公理库必须是对象'] };
  if (!data.predicates || typeof data.predicates !== 'object') push('缺少 predicates 白名单');
  const preds = data.predicates || {};
  const list = Array.isArray(data.constructions) ? data.constructions : [];

  if (list.length !== constructions.length) {
    push('构式数量不符：' + list.length + ' vs ' + constructions.length);
  }

  const seen = new Set();
  for (const ax of list) {
    const tag = ax && ax.id ? ax.id : '<unknown>';
    if (!ax || typeof ax !== 'object') { push('公理项必须是对象'); continue; }
    if (!Number.isInteger(ax.index) || ax.index < 0 || ax.index >= constructions.length) {
      push(tag + ': index 非法');
      continue;
    }
    if (seen.has(ax.index)) push(tag + ': index 重复 ' + ax.index);
    seen.add(ax.index);

    const c = constructions[ax.index];
    if (ax.id !== c.id) push(tag + ': id 与构式表不符（期望 ' + c.id + '）');
    if (ax.arity !== c.arity) push(tag + ': arity 不符（期望 ' + c.arity + '）');
    if (JSON.stringify(ax.inputs) !== JSON.stringify(c.inputTypes)) push(tag + ': 输入类型不符');
    if (ax.output !== c.outputType) push(tag + ': 输出类型不符');
    if (ax.status !== 'axiomatized') push(tag + ': 状态不是 axiomatized');
    if (!ax.evidence) push(tag + ': 缺少理据说明');

    const vars = Array.isArray(ax.vars) ? ax.vars : [];
    if (vars.length !== ax.arity) push(tag + ': vars 数量应等于 arity');
    if (new Set(vars).size !== vars.length) push(tag + ': vars 有重复');

    const collect = (field) => (Array.isArray(ax[field]) ? ax[field] : []);
    const entailSet = new Set(collect('entails').map((a) => JSON.stringify(a)));
    for (const field of ['requires', 'entails', 'excludes']) {
      for (const atom of collect(field)) {
        if (!Array.isArray(atom) || typeof atom[0] !== 'string') { push(tag + ': ' + field + ' 原子必须是数组'); continue; }
        const [pred, ...args] = atom;
        if (!(pred in preds)) { push(tag + ': 未登记谓词 ' + pred); continue; }
        if (preds[pred] !== args.length) push(tag + ': 谓词 ' + pred + ' 元数应为 ' + preds[pred]);
        if (args.some((a) => !vars.includes(a))) push(tag + ': 谓词 ' + pred + ' 使用了未声明变量');
      }
    }
    for (const atom of collect('excludes')) {
      if (entailSet.has(JSON.stringify(atom))) push(tag + ': 同一原子同时被蕴含与排除');
    }
  }

  for (let i = 0; i < constructions.length; i += 1) {
    if (!seen.has(i)) push('缺少构式公理：index ' + i + '（' + constructions[i].id + '）');
  }

  return { valid: errors.length === 0, errors };
}

/** 按 id 或 index 取公理 */
export function axiomFor(key, data) {
  const src = data || loadAxioms();
  const list = src.constructions || [];
  return list.find((a) => a.id === key || a.index === key) || null;
}

function atomKey(atom) {
  return atom[0] + '(' + atom.slice(1).join(',') + ')';
}

/**
 * 检查一组事实是否满足某构式公理。
 * @param {object} axiom
 * @param {string[]} facts 形如 ['before(e1,e2)', 'occurs(e1)']
 * @returns {{ok: boolean, violations: string[], entailed: string[]}}
 */
export function checkInstance(axiom, facts = []) {
  const violations = [];
  const have = new Set();
  for (const f of facts) {
    try { have.add(atomKey([parseAtom(f).pred, ...parseAtom(f).args])); } catch { violations.push('非法事实：' + f); }
  }
  const keys = (field) => (axiom[field] || []).map(atomKey);
  for (const k of keys('requires')) {
    if (!have.has(k)) violations.push('缺少前置：' + k);
  }
  for (const k of keys('excludes')) {
    if (have.has(k)) violations.push('冲突事实：' + k);
  }
  return { ok: violations.length === 0, violations, entailed: keys('entails') };
}
