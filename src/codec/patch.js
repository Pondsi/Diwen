// GCF patch：文档差分增量编码（规格 §3.4 的增量传输语义）
//
// 定位：传输/存储侧的增量补丁。生成侧恒为 JSON + GCD 不变；
// 补丁本身用 GCF1 编码传输，只需携带「变更槽位」，未变部分不进线。
//
// 补丁结构（v1）：
//   { v: 1,
//     fields?: { set?: {key: value}, del?: [key] },      // 文档级字段（除 words）
//     words?:  {
//       mod?: [[prevIndex, { set?: {slot: value}, del?: [slot] }], ...],  // 逐槽差分
//       del?: [prevIndex, ...],
//       ins?: [[at, word], ...],   // at = prev 下标：插到 prev[at] 之前；at==len 追加
//     } }
//
// 语义约定：
//   - mod/del 的下标一律是 prev（旧文档）下标，升序、唯一；
//   - ins 的 at 是 prev 下标边界 [0, len]，同 at 多条按书写顺序依次插入；
//   - 无任何变化时补丁退化为 { v: 1 }；
//   - 不变式：applyPatch(prev, diffDocument(prev, next)) 深等于 next（键序不敏感）。
//
// 约束：GCF 只用于传输/存储；补丁不是生成格式，不得绕过 JSON 真相直接改本体。

import { encode, decode, GcfSession, estimateTokens } from './gcf.js';

export const PATCH_VERSION = 1;

/** 递归深等（键序不敏感；NaN 等于 NaN） */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  const aArr = Array.isArray(a);
  const bArr = Array.isArray(b);
  if (aArr !== bArr) return false;
  if (aArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a).filter((k) => a[k] !== undefined).sort();
  const bKeys = Object.keys(b).filter((k) => b[k] !== undefined).sort();
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i += 1) {
    if (aKeys[i] !== bKeys[i]) return false;
    if (!deepEqual(a[aKeys[i]], b[bKeys[i]])) return false;
  }
  return true;
}

/** 逐字段差分（键名排序保证确定性）：只含变化槽位 */
function diffFields(prev, next) {
  const set = {};
  const del = [];
  const nextKeys = Object.keys(next).filter((k) => next[k] !== undefined).sort();
  const prevKeys = Object.keys(prev).filter((k) => prev[k] !== undefined).sort();
  for (const k of nextKeys) {
    if (!(k in prev) || !deepEqual(prev[k], next[k])) set[k] = next[k];
  }
  for (const k of prevKeys) {
    if (!(k in next) || next[k] === undefined) del.push(k);
  }
  const out = {};
  if (Object.keys(set).length > 0) out.set = set;
  if (del.length > 0) out.del = del;
  return out;
}

function isEmptyDelta(d) {
  return Object.keys(d).length === 0;
}

/**
 * 文档差分：只携带变更槽位。
 * @param {*} prev 旧文档
 * @param {*} next 新文档
 * @returns 补丁对象（结构见文件头）
 */
export function diffDocument(prev, next) {
  if (prev === null || typeof prev !== 'object' || Array.isArray(prev)) {
    throw new TypeError('diffDocument: prev 必须是对象');
  }
  if (next === null || typeof next !== 'object' || Array.isArray(next)) {
    throw new TypeError('diffDocument: next 必须是对象');
  }

  const patch = { v: PATCH_VERSION };

  // 文档级字段（除 words）
  const prevFields = {};
  const nextFields = {};
  for (const k of Object.keys(prev)) {
    if (k !== 'words' && prev[k] !== undefined) prevFields[k] = prev[k];
  }
  for (const k of Object.keys(next)) {
    if (k !== 'words' && next[k] !== undefined) nextFields[k] = next[k];
  }
  const fd = diffFields(prevFields, nextFields);
  if (!isEmptyDelta(fd)) patch.fields = fd;

  // words：公共前后缀 + 中段成对逐槽差分；多余旧词删除，多余新词插入
  const pw = Array.isArray(prev.words) ? prev.words : [];
  const nw = Array.isArray(next.words) ? next.words : [];

  let head = 0;
  while (head < pw.length && head < nw.length && deepEqual(pw[head], nw[head])) head += 1;
  let tail = 0;
  while (
    tail < pw.length - head
    && tail < nw.length - head
    && deepEqual(pw[pw.length - 1 - tail], nw[nw.length - 1 - tail])
  ) tail += 1;

  const mod = [];
  const del = [];
  const ins = [];
  const midPrevLen = pw.length - head - tail;
  const midNextLen = nw.length - head - tail;
  const pairs = Math.min(midPrevLen, midNextLen);

  for (let k = 0; k < pairs; k += 1) {
    const delta = diffFields(pw[head + k], nw[head + k]);
    if (!isEmptyDelta(delta)) mod.push([head + k, delta]);
  }
  for (let k = pairs; k < midPrevLen; k += 1) del.push(head + k);
  for (let k = pairs; k < midNextLen; k += 1) ins.push([pw.length - tail, nw[head + k]]);

  if (mod.length > 0 || del.length > 0 || ins.length > 0) {
    patch.words = {};
    if (mod.length > 0) patch.words.mod = mod;
    if (del.length > 0) patch.words.del = del;
    if (ins.length > 0) patch.words.ins = ins;
  }

  return patch;
}

const isIndex = (x, max) => Number.isInteger(x) && x >= 0 && x < max;

/** 补丁结构校验（应用前）；非法补丁抛 PATCH_ERROR */
export function validatePatch(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new Error('PATCH_ERROR: 补丁必须是对象');
  }
  if (patch.v !== PATCH_VERSION) {
    throw new Error(`PATCH_ERROR: 不支持的补丁版本 ${patch.v}`);
  }
  for (const k of Object.keys(patch)) {
    if (k !== 'v' && k !== 'fields' && k !== 'words') {
      throw new Error(`PATCH_ERROR: 未知字段 ${k}`);
    }
  }
  if (patch.fields !== undefined) {
    const f = patch.fields;
    if (f === null || typeof f !== 'object' || Array.isArray(f)) {
      throw new Error('PATCH_ERROR: fields 必须是对象');
    }
    for (const k of Object.keys(f)) {
      if (k !== 'set' && k !== 'del') throw new Error(`PATCH_ERROR: fields 未知子字段 ${k}`);
    }
    if (f.set !== undefined && (f.set === null || typeof f.set !== 'object' || Array.isArray(f.set))) {
      throw new Error('PATCH_ERROR: fields.set 必须是对象');
    }
    if (f.del !== undefined) {
      if (!Array.isArray(f.del) || f.del.some((k) => typeof k !== 'string')) {
        throw new Error('PATCH_ERROR: fields.del 必须是字符串数组');
      }
    }
  }
  return true;
}

/**
 * 应用补丁：返回新文档（不修改 prev）。
 * 不变式：applyPatch(prev, diffDocument(prev, next)) 深等于 next。
 */
export function applyPatch(prev, patch) {
  if (prev === null || typeof prev !== 'object' || Array.isArray(prev)) {
    throw new Error('PATCH_ERROR: prev 必须是对象');
  }
  validatePatch(patch);
  const pw = Array.isArray(prev.words) ? prev.words : [];

  const w = patch.words;
  if (w !== undefined) {
    if (w === null || typeof w !== 'object' || Array.isArray(w)) {
      throw new Error('PATCH_ERROR: words 必须是对象');
    }
    for (const k of Object.keys(w)) {
      if (k !== 'mod' && k !== 'del' && k !== 'ins') {
        throw new Error(`PATCH_ERROR: words 未知子字段 ${k}`);
      }
    }
    const seenMod = new Set();
    const seenDel = new Set();
    if (w.mod !== undefined) {
      if (!Array.isArray(w.mod)) throw new Error('PATCH_ERROR: words.mod 必须是数组');
      for (const entry of w.mod) {
        if (!Array.isArray(entry) || entry.length !== 2 || !isIndex(entry[0], pw.length)) {
          throw new Error(`PATCH_ERROR: 非法 mod 项 ${JSON.stringify(entry)}`);
        }
        if (seenMod.has(entry[0]) || seenDel.has(entry[0])) {
          throw new Error(`PATCH_ERROR: 下标 ${entry[0]} 重复`);
        }
        seenMod.add(entry[0]);
        validatePatch({ v: PATCH_VERSION, fields: entry[1] });
      }
    }
    if (w.del !== undefined) {
      if (!Array.isArray(w.del)) throw new Error('PATCH_ERROR: words.del 必须是数组');
      for (const i of w.del) {
        if (!isIndex(i, pw.length)) throw new Error(`PATCH_ERROR: 非法删除下标 ${i}`);
        if (seenDel.has(i) || seenMod.has(i)) throw new Error(`PATCH_ERROR: 下标 ${i} 重复`);
        seenDel.add(i);
      }
    }
    if (w.ins !== undefined) {
      if (!Array.isArray(w.ins)) throw new Error('PATCH_ERROR: words.ins 必须是数组');
      for (const entry of w.ins) {
        if (!Array.isArray(entry) || entry.length !== 2) {
          throw new Error(`PATCH_ERROR: 非法 ins 项 ${JSON.stringify(entry)}`);
        }
        const at = entry[0];
        if (!Number.isInteger(at) || at < 0 || at > pw.length) {
          throw new Error(`PATCH_ERROR: 非法插入位置 ${at}`);
        }
        if (entry[1] === null || typeof entry[1] !== 'object' || Array.isArray(entry[1])) {
          throw new Error('PATCH_ERROR: ins 词必须是对象');
        }
      }
    }
  }

  // 构造结果
  const out = { ...prev };
  const outWords = [];

  // 文档级字段
  if (patch.fields !== undefined) {
    const f = patch.fields;
    if (f.set !== undefined) {
      for (const k of Object.keys(f.set)) out[k] = f.set[k];
    }
    if (f.del !== undefined) {
      for (const k of f.del) delete out[k];
    }
  }

  if (w !== undefined) {
    const modBy = new Map((w.mod ?? []).map((entry) => [entry[0], entry[1]]));
    const delSet = new Set(w.del ?? []);
    const insBy = new Map();
    for (const entry of w.ins ?? []) {
      if (!insBy.has(entry[0])) insBy.set(entry[0], []);
      insBy.get(entry[0]).push(entry[1]);
    }
    for (let i = 0; i <= pw.length; i += 1) {
      for (const word of insBy.get(i) ?? []) outWords.push({ ...word });
      if (i === pw.length) break;
      if (delSet.has(i)) continue;
      const delta = modBy.get(i);
      if (delta === undefined) {
        outWords.push({ ...pw[i] });
        continue;
      }
      const merged = { ...pw[i] };
      if (delta.set !== undefined) {
        for (const k of Object.keys(delta.set)) merged[k] = delta.set[k];
      }
      if (delta.del !== undefined) {
        for (const k of delta.del) delete merged[k];
      }
      outWords.push(merged);
    }
  } else {
    for (const word of pw) outWords.push({ ...word });
  }
  out.words = outWords;

  return out;
}

/**
 * 补丁编码：patch → GCF1 文本（自足，不带会话引用）。
 * @param {*} patch 补丁对象
 * @param {GcfSession} [session]
 */
export function encodePatch(patch, session = new GcfSession()) {
  validatePatch(patch);
  return encode(patch, session, { dedup: false });
}

/** 补丁解码：GCF1 文本 → 补丁对象（含结构校验） */
export function decodePatch(text, session = new GcfSession()) {
  const patch = decode(text, session);
  validatePatch(patch);
  return patch;
}

/**
 * 体积对比：整份新文档 vs 增量补丁。
 * 同一会话口径：全部用自足编码（dedup=false），保证可比。
 */
export function comparePatchSize(prev, next) {
  const patch = diffDocument(prev, next);
  const jsonFull = JSON.stringify(next);
  const jsonPatch = JSON.stringify(patch);
  const gcfFull = encode(next, new GcfSession(), { dedup: false }).text;
  const gcfPatch = encode(patch, new GcfSession(), { dedup: false }).text;
  const saved = (full, patchText) => ({
    fullChars: full.length,
    patchChars: patchText.length,
    savedChars: full.length - patchText.length,
    savedRatio: full.length === 0 ? 0 : Number((1 - patchText.length / full.length).toFixed(4)),
    fullTokens: estimateTokens(full),
    patchTokens: estimateTokens(patchText),
  });
  return {
    patch,
    json: saved(jsonFull, jsonPatch),
    gcf: saved(gcfFull, gcfPatch),
    changedSlots: countChangedSlots(patch),
  };
}

/** 补丁里实际携带的变更槽位数（words.mod 的槽位键 + 文档级 set/del 键） */
function countChangedSlots(patch) {
  let n = 0;
  if (patch.fields?.set) n += Object.keys(patch.fields.set).length;
  if (patch.fields?.del) n += patch.fields.del.length;
  for (const [, delta] of patch.words?.mod ?? []) {
    if (delta.set) n += Object.keys(delta.set).length;
    if (delta.del) n += delta.del.length;
  }
  for (const [, word] of patch.words?.ins ?? []) n += Object.keys(word).length;
  return n;
}

/** 差分 + 应用往返自检（深等，键序不敏感） */
export function patchRoundTrip(prev, next) {
  const patch = diffDocument(prev, next);
  const back = applyPatch(prev, patch);
  const ok = deepEqual(back, next);
  return { ok, patch, back };
}
