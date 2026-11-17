// 决策模型选项容量（round147，round148 改策略）。
// 决策模型 --choice 选项上限**按模型各异、非固定**：硬上限（接口 "at most N" 报错）+ 有效判别上限（准确率崩塌点）。
// 由 scripts/qa/probe-choice-capacity.mjs 实测产出 data/decision-model-caps.json。
// 策略（主人指令 round148）：**不禁止任何模型**——由使用者自行判断选用；本模块只做**建议性提示**，
//   并在使用出错时给出**错误反馈**（classifyModelError），让使用者知道这是模型能力问题（如选项超上限），自行调整。
import fs from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../data-dir.js';

export const CAPS_PATH = join(dataDir(), 'decision-model-caps.json');

export function loadCaps(path = CAPS_PATH) {
  try { return JSON.parse(fs.readFileSync(path, 'utf8')); } catch { return {}; }
}

/** 候选用例所需的最大选项数 = max(各 surface 义项数) + 1（__none__ 守公理④）。 */
export function requiredChoices(cases, candidates) {
  const bySurface = new Map(candidates.entries.map((e) => [e.surface, (e.senses || []).length]));
  let max = 0;
  for (const c of cases) max = Math.max(max, bySurface.get(c.surface) || 0);
  return max + 1;
}

/**
 * 建议性容量提示（**不禁止使用**，由使用者判断）。
 * @returns {{ok:true, model, required, known, hardMax, effectiveMax, warn, note}}
 *   known=是否已探测；warn=风险提示（unprobed/exceeds-hard-cap/exceeds-effective-cap），仅供使用者参考。
 */
export function checkModelCapacity(model, required, caps = loadCaps()) {
  const cap = caps[model];
  const known = !!(cap && typeof cap.hardMaxChoices === 'number');
  const hardMax = known ? cap.hardMaxChoices : null;
  const effectiveMax = known ? (cap.effectiveMaxChoices ?? null) : null;
  let warn = null;
  if (!known) warn = `unprobed-model（「${model}」上限未探测，由使用者自行判断；如报错请换模型或减少候选）`;
  else if (required > hardMax) warn = `exceeds-hard-cap（需${required}选项 > 已知硬上限${hardMax}，预计接口报错；请换更高上限模型或减少候选义项）`;
  else if (effectiveMax != null && required > effectiveMax) warn = `exceeds-effective-cap（需${required} > 有效判别上限${effectiveMax}，质量风险，建议升级更大模型/云端）`;
  return { ok: true, model, required, known, hardMax, effectiveMax, warn, note: '建议性提示，不禁止使用；使用者自判，出错见 classifyModelError 反馈' };
}

/** 模型是否可用：**恒 true**（不禁止；保留接口兼容，选用由使用者决定）。 */
export function modelAllowed(model, required, caps = loadCaps()) {
  return true;
}

/**
 * 使用出错时的错误反馈分类：让使用者知道这是**模型能力问题**而非迪文逻辑问题。
 * @returns {{kind, hardMax, message}} kind='choice-capacity'（选项超模型上限）|'model-error'（其他模型/接口错误）。
 */
export function classifyModelError(err) {
  const s = String(err && (err.stderr || err.message) || err || '');
  const m = s.match(/too many options\s*\((\d+)\)[^]*?at most\s*(\d+)/i) || s.match(/at most\s*(\d+)/i);
  if (/too many options|at most\s*\d+/i.test(s)) {
    const hardMax = m ? +m[m.length - 1] : null;
    return { kind: 'choice-capacity', hardMax, message: `模型选项上限不足${hardMax != null ? `（该模型最多支持 ${hardMax} 个选项）` : ''}：这是**模型能力问题**，不是迪文逻辑错误。请换用更高上限的模型，或减少该词的候选义项数。` };
  }
  return { kind: 'model-error', hardMax: null, message: '模型/接口调用错误（非迪文逻辑问题）：' + s.replace(/\s+/g, ' ').slice(0, 200) };
}