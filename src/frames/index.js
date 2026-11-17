// 框架（frame）引擎：语义框架继承、槽位展开、触发词匹配、实例填充
// 数据文件：data/frames.json
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { BFO } from '../core/constants.js';
import { isKnownType, isSubtype } from '../core/types.js';
import { dataDir } from '../data-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const FRAMES_PATH = join(dataDir(), 'frames.json');

let cache = null;

/** 加载框架定义（带缓存） */
export function loadFrames(path = FRAMES_PATH) {
  if (cache && path === FRAMES_PATH) return cache;
  if (!existsSync(path)) throw new Error(`框架文件不存在: ${path}`);
  const frames = JSON.parse(readFileSync(path, 'utf8'));
  const { valid, errors } = validateFrames(frames);
  if (!valid) {
    const err = new Error(`框架校验失败（${errors.length} 项）:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    err.errors = errors;
    throw err;
  }
  const built = { frames, byName: new Map(frames.map((f) => [f.name, f])) };
  if (path === FRAMES_PATH) cache = built;
  return built;
}

/** 结构校验 */
export function validateFrames(frames) {
  const errors = [];
  if (!Array.isArray(frames)) return { valid: false, errors: ['frames.json 顶层必须是数组'] };
  const names = new Set();
  frames.forEach((f, i) => {
    const p = `frames[${i}]`;
    if (!f?.name) errors.push(`${p}.name 缺失`);
    else if (names.has(f.name)) errors.push(`${p}.name 重复: ${f.name}`);
    else names.add(f.name);
    if (f?.extends != null && typeof f.extends !== 'string') errors.push(`${p}.extends 必须是字符串或 null`);
    if (!Array.isArray(f?.slots)) errors.push(`${p}.slots 必须是数组`);
    else {
      const slotNames = new Set();
      f.slots.forEach((s, j) => {
        const sp = `${p}.slots[${j}]`;
        if (!s?.name) errors.push(`${sp}.name 缺失`);
        else if (slotNames.has(s.name)) errors.push(`${sp}.name 重复: ${s.name}`);
        else slotNames.add(s.name);
        if (!s?.bfoType || !isKnownType(s.bfoType)) errors.push(`${sp}.bfoType 非法: ${s?.bfoType}`);
      });
    }
    if (!Array.isArray(f?.triggers)) errors.push(`${p}.triggers 必须是数组`);
  });

  // 继承链：存在 + 无环
  frames.forEach((f) => {
    let cur = f;
    const seen = new Set();
    while (cur?.extends) {
      if (seen.has(cur.name)) {
        errors.push(`继承环: ${[...seen, cur.name].join(' → ')}`);
        break;
      }
      seen.add(cur.name);
      const parent = frames.find((x) => x.name === cur.extends);
      if (!parent) {
        errors.push(`${f.name}.extends 指向不存在的框架: ${cur.extends}`);
        break;
      }
      cur = parent;
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * 展开继承链，得到最终槽位（父类在前，子类可覆盖同名槽位）。
 * @returns {Array<{name:string,bfoType:string,required:boolean,zh?:string,from:string}>}
 */
export function resolvedSlots(frame, byName) {
  const chain = [];
  let cur = frame;
  const seen = new Set();
  while (cur) {
    if (seen.has(cur.name)) throw new Error(`继承环: ${cur.name}`);
    seen.add(cur.name);
    chain.unshift(cur);
    cur = cur.extends ? byName.get(cur.extends) : null;
  }
  const merged = new Map();
  for (const f of chain) {
    for (const s of f.slots ?? []) {
      merged.set(s.name, { ...s, from: f.name });
    }
  }
  return [...merged.values()];
}

/** 按触发词匹配框架，返回按特异性（槽位数）降序的候选 */
export function matchFrame(term, byName) {
  const t = String(term).toLowerCase();
  const hits = [];
  for (const f of byName.values()) {
    if ((f.triggers ?? []).some((x) => String(x).toLowerCase() === t)) {
      hits.push({ name: f.name, zh: f.zh, slots: resolvedSlots(f, byName).length });
    }
  }
  return hits.sort((a, b) => b.slots - a.slots);
}

/**
 * 建立框架实例并做类型检查。
 * @param {string} frameName
 * @param {object} fill  {slotName: {bfoType, value?}}
 * @returns {{ok:boolean, instance:object|null, errors:string[]}}
 */
export function instantiate(frameName, fill = {}, byName = loadFrames().byName) {
  const frame = byName.get(frameName);
  if (!frame) return { ok: false, instance: null, errors: [`UNKNOWN_FRAME: ${frameName}`] };

  const slots = resolvedSlots(frame, byName);
  const slotMap = new Map(slots.map((s) => [s.name, s]));
  const errors = [];
  const values = {};

  for (const [name, given] of Object.entries(fill)) {
    const spec = slotMap.get(name);
    if (!spec) {
      errors.push(`UNKNOWN_SLOT: 框架 ${frameName} 没有槽位 ${name}`);
      continue;
    }
    const type = given?.bfoType ?? given;
    if (typeof type !== 'string' || !isKnownType(type)) {
      errors.push(`BAD_TYPE: 槽位 ${name} 的类型非法 ${type}`);
      continue;
    }
    if (!isSubtype(type, spec.bfoType)) {
      errors.push(`TYPE_MISMATCH: 槽位 ${name} 期望 ${spec.bfoType}，实际 ${type}`);
      continue;
    }
    values[name] = { bfoType: type, value: given?.value ?? null };
  }

  for (const s of slots) {
    if (s.required && !(s.name in values)) errors.push(`MISSING_REQUIRED: 缺少必填槽位 ${s.name}`);
  }

  return {
    ok: errors.length === 0,
    instance: errors.length === 0 ? { frame: frameName, slots: values } : null,
    errors,
  };
}

/** 框架数量与槽位统计（供 README/自检） */
export function frameStats(byName = loadFrames().byName) {
  return [...byName.values()].map((f) => ({
    name: f.name,
    zh: f.zh,
    extends: f.extends,
    own: (f.slots ?? []).length,
    final: resolvedSlots(f, byName).length,
    triggers: f.triggers ?? [],
  }));
}

export { BFO };
