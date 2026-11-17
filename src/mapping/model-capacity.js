// 决策模型选项容量守卫（round147）。
// 决策模型 --choice 选项上限**按模型各异、非固定**：硬上限（接口 "at most N" 报错）+ 有效判别上限（准确率崩塌点）。
// 由 scripts/qa/probe-choice-capacity.mjs 实测产出 data/decision-model-caps.json。
// 规则：候选义项数(+__none__) 超过模型硬上限 → 该模型**不让使用**；未探测模型 → 不让使用；超有效上限 → 警告（质量风险）。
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
 * 判定模型能否承载 required 个选项。
 * @returns {{ok, model, required, hardMax, effectiveMax, reason, warn}}
 *   ok=false → 不让使用（unknown-model / exceeds-hard-cap）；warn → 超有效上限（质量风险，建议升级）。
 */
export function checkModelCapacity(model, required, caps = loadCaps()) {
  const cap = caps[model];
  if (!cap || typeof cap.hardMaxChoices !== 'number') {
    return { ok: false, model, required, hardMax: null, effectiveMax: null, reason: 'unknown-model-capacity（未探测，不让使用；先跑 probe-choice-capacity.mjs）' };
  }
  const hardMax = cap.hardMaxChoices, effectiveMax = cap.effectiveMaxChoices ?? null;
  if (required > hardMax) {
    return { ok: false, model, required, hardMax, effectiveMax, reason: `exceeds-hard-cap（需${required}选项 > 模型硬上限${hardMax}，不让使用）` };
  }
  const warn = (effectiveMax != null && required > effectiveMax)
    ? `exceeds-effective-cap（需${required} > 有效判别上限${effectiveMax}，质量风险，建议升级更大模型/云端）` : null;
  return { ok: true, model, required, hardMax, effectiveMax, reason: null, warn };
}

/** 模型是否被允许使用（硬上限+已探测）。 */
export function modelAllowed(model, required, caps = loadCaps()) {
  return checkModelCapacity(model, required, caps).ok;
}