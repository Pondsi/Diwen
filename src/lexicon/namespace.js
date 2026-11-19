// 命名空间：基础套装（300 词根 + 30 框架）强制统一，扩展包在同一编码空间内叠加。
//
// 规则（可执行）：
//   · 基础套装不可改：扩展包只能新增，不能覆盖基础词根/框架。
//   · 词根上限：基础 300 + 扩展受编码空间约束（v6.1: s3a 0..127 × s3b 0..24 = 3200）。
//   · 词形全局唯一：跨包重名会导致映射歧义，直接拒绝。
//   · (s3a,s3b) 全局唯一：由 validateLexicon 保证。
//   · 框架：基础 30 个；扩展数量不设上限（只有命名唯一与继承合法性）。

import { validateLexicon } from './index.js';
import { S3A_MAX, S3B_MAX } from '../core/constants.js';

export const BASE_ROOTS = 3055; // 当前基础概念数（字形坐标占用快照；随扩张更新，校验下方按 baseLex.size 动态计算）
export const CODEC_SPACE = (S3A_MAX + 1) * (S3B_MAX + 1);
export const MAX_CUSTOM_ROOTS = CODEC_SPACE - BASE_ROOTS; // 字形坐标空闲位快照（3750-3055=695）
export const BASE_FRAMES = 30;

export function validateNamespacePack(pack, baseLex, baseFrames = []) {
  const errors = [];
  const p = pack && typeof pack === 'object' ? pack : null;
  if (!p) return { valid: false, errors: ['扩展包必须是对象'] };
  if (typeof p.id !== 'string' || p.id.length === 0) errors.push('扩展包缺少 id');
  if (!Array.isArray(p.roots)) errors.push('扩展包 roots 必须是数组');
  if (p.frames !== undefined && !Array.isArray(p.frames)) errors.push('扩展包 frames 必须是数组');

  const roots = Array.isArray(p.roots) ? p.roots : [];
  // 容量口径（round181）：只有有字形概念（s3a!=null）占视觉坐标（≤CODEC_SPACE=3200）；无字形概念（null）不占坐标，数量不限。
  const baseVisual = baseLex ? baseLex.roots.filter((r) => r.s3a != null).length : BASE_ROOTS;
  const freeSlots = CODEC_SPACE - baseVisual; // 视觉空闲格
  const packVisual = roots.filter((r) => r.s3a != null).length;
  if (packVisual > freeSlots) errors.push('扩展有字形词根超过视觉空闲坐标 ' + freeSlots + '（实为 ' + packVisual + '）');

  const baseEn = new Set((baseLex ? baseLex.roots : []).map((r) => r.lemma_en).filter(Boolean));
  const baseZh = new Set((baseLex ? baseLex.roots : []).map((r) => r.lemma_zh));
  const seenEn = new Set();
  const seenZh = new Set();
  for (const r of roots) {
    if (!r || typeof r !== 'object') { errors.push('词根项必须是对象'); continue; }
    if (r.lemma_en && baseEn.has(r.lemma_en)) errors.push('与基础词根重名（en）：' + r.lemma_en);
    if (baseZh.has(r.lemma_zh)) errors.push('与基础词根重名（zh）：' + r.lemma_zh);
    if (r.lemma_en && seenEn.has(r.lemma_en)) errors.push('扩展包内重名（en）：' + r.lemma_en);
    if (seenZh.has(r.lemma_zh)) errors.push('扩展包内重名（zh）：' + r.lemma_zh);
    if (r.lemma_en) seenEn.add(r.lemma_en); seenZh.add(r.lemma_zh);
  }

  const merged = [...(baseLex ? baseLex.roots : []), ...roots];
  const lexCheck = validateLexicon(merged);
  if (!lexCheck.valid) errors.push(...lexCheck.errors.slice(0, 10));

  const baseFrameNames = new Set((baseFrames || []).map((f) => f.name));
  const frameNames = new Set();
  for (const f of Array.isArray(p.frames) ? p.frames : []) {
    if (!f || typeof f.name !== 'string') { errors.push('框架缺少 name'); continue; }
    if (baseFrameNames.has(f.name)) errors.push('与基础框架重名：' + f.name);
    if (frameNames.has(f.name)) errors.push('扩展包内框架重名：' + f.name);
    frameNames.add(f.name);
  }

  return { valid: errors.length === 0, errors };
}

/** 合并基础词典与扩展包（不改原对象） */
export function mergeLexicon(baseLex, pack) {
  const roots = [...baseLex.roots, ...((pack && pack.roots) || [])];
  const byPair = new Map(roots.filter((r) => r.s3a != null && r.s3b != null).map((r) => [r.s3a + ':' + r.s3b, r]));
  const byId = new Map(roots.map((r) => [r.id, r]));
  const byField = new Map();
  for (const r of roots) {
    if (!byField.has(r.field)) byField.set(r.field, []);
    byField.get(r.field).push(r);
  }
  return {
    roots, size: roots.length, byPair, byId, byField,
    getPair: (a, b) => byPair.get(a + ':' + b) || null,
    getId: (id) => byId.get(id) || null,
    fields: () => [...byField.keys()],
  };
}
