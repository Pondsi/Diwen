// L2 类型检查（规格 §3.3）
// 覆盖：词根存在性 + BFO 类型签名 + place structure 角色相容 + 类型深度 ≤5 + 框架槽位
// 不覆盖（交给 L3/L4）：示证相容性、置信度、协议义务。
import { BFO, S2_VALUES, S3B_BY_INDEX, S1_ROLES } from '../core/constants.js';
import { typeDepth, isKnownType, isSubtype } from '../core/types.js';

/** 类型深度工程边界（认知科学支持的组合深度上限） */
export const MAX_TYPE_DEPTH_DEFAULT = 5;

export const L2_ERRORS = {
  UNKNOWN_ROOT: 'UNKNOWN_ROOT',
  BAD_S2: 'BAD_S2',
  BAD_S7: 'BAD_S7',
  UNRESOLVED_PLACEHOLDER: 'UNRESOLVED_PLACEHOLDER',
  UNKNOWN_BFO_TYPE: 'UNKNOWN_BFO_TYPE',
  TYPE_DEPTH_EXCEEDED: 'TYPE_DEPTH_EXCEEDED',
  ROLE_NOT_IN_PLACE: 'ROLE_NOT_IN_PLACE',
  ARITY_UNMET: 'ARITY_UNMET',
  FRAME_UNKNOWN: 'FRAME_UNKNOWN',
  FRAME_SLOT_MISSING: 'FRAME_SLOT_MISSING',
  FRAME_SLOT_TYPE: 'FRAME_SLOT_TYPE',
  BAD_GROUNDING: 'BAD_GROUNDING',
};

const ROLE_CODES = new Set(S1_ROLES.map((r) => r.code));

/**
 * 展开框架继承链，返回合并后的槽位表。
 * @param {string} name
 * @param {Array} frames data/frames.json 内容
 * @returns {Array<{name,bfoType,required}>|null}
 */
export function resolveFrame(name, frames) {
  const byName = new Map(frames.map((f) => [f.name, f]));
  const chain = [];
  let cur = byName.get(name);
  const seen = new Set();
  while (cur) {
    if (seen.has(cur.name)) return null; // 继承成环
    seen.add(cur.name);
    chain.unshift(cur);
    cur = cur.extends ? byName.get(cur.extends) : null;
  }
  if (chain.length === 0) return null;
  const slots = [];
  const names = new Set();
  for (const f of chain) {
    for (const s of f.slots) {
      if (!names.has(s.name)) {
        names.add(s.name);
        slots.push(s);
      }
    }
  }
  return slots;
}

/**
 * L2 类型检查主入口。
 * @param {Array} words 迪文词数组
 * @param {object} opts
 * @param {object} opts.lexicon loadLexicon() 返回值
 * @param {Array}  [opts.frames] 框架库
 * @param {boolean}[opts.allowPlaceholder=false] 是否允许残留 "?"
 * @param {number} [opts.maxTypeDepth=5]
 * @returns {{ok:boolean, violations:Array, resolved:Array}}
 */
export function checkTypes(words, opts = {}) {
  const { lexicon, frames = [], allowPlaceholder = false, maxTypeDepth = MAX_TYPE_DEPTH_DEFAULT } = opts;
  const violations = [];
  const resolved = [];
  if (!lexicon) throw new Error('L2 需要 lexicon（先 loadLexicon()）');
  if (!Array.isArray(words)) throw new Error('L2 的 words 必须是数组');

  words.forEach((word, index) => {
    const add = (type, extra = {}) => violations.push({ layer: 'L2', index, type, ...extra });

    // 1. 占位符必须已被 patch 覆盖
    if (!allowPlaceholder) {
      if (word.s2 === '?') add(L2_ERRORS.UNRESOLVED_PLACEHOLDER, { field: 's2' });
      if (word.s7 === '?') add(L2_ERRORS.UNRESOLVED_PLACEHOLDER, { field: 's7' });
    }

    // 2. 基础枚举
    if (!S2_VALUES.includes(word.s2)) add(L2_ERRORS.BAD_S2, { s2: word.s2 });

    // 3. 词根存在性（无字形概念 s3a/s3b=null 共默认字形，退出坐标键，跳过坐标存在性校验）
    const glyphless = word.s3a == null && word.s3b == null;
    const entry = glyphless ? null : lexicon.getPair(word.s3a, word.s3b);
    if (!glyphless && !entry) {
      add(L2_ERRORS.UNKNOWN_ROOT, { s3a: word.s3a, s3b: word.s3b });
      return;
    }

    // 4. BFO 类型签名
    if (!isKnownType(entry.bfo_type)) {
      add(L2_ERRORS.UNKNOWN_BFO_TYPE, { bfo_type: entry.bfo_type });
    } else {
      const depth = typeDepth(entry.bfo_type);
      if (depth > maxTypeDepth) {
        add(L2_ERRORS.TYPE_DEPTH_EXCEEDED, { bfo_type: entry.bfo_type, depth, maxTypeDepth });
      }
    }

    // 5. S1 角色必须在 place structure 中声明
    const role = String(word.s1 ?? '')[0];
    const placeRoles = new Set(entry.place.map((p) => p.role));
    if (ROLE_CODES.has(role) && !placeRoles.has(role)) {
      add(L2_ERRORS.ROLE_NOT_IN_PLACE, { role, available: [...placeRoles] });
    }

    // 6. 组合构式的 arity 要求（s3b 非 0 时至少需要 2 个论元角色出现）
    const construction = S3B_BY_INDEX[word.s3b];
    if (construction && construction.arity > 0 && word.s3b !== 0) {
      const argRoles = [...placeRoles].filter((r) => ['S', 'T', 'V', 'X', 'N', 'K'].includes(r));
      if (argRoles.length < Math.max(1, construction.arity - 1)) {
        add(L2_ERRORS.ARITY_UNMET, {
          construction: construction.id,
          arity: construction.arity,
          foundArgRoles: argRoles,
        });
      }
    }

    // 7. 框架槽位（若本词声明了 frameSlots）
    if (word.frame && word.frameSlots) {
      const slots = resolveFrame(word.frame, frames);
      if (!slots) {
        add(L2_ERRORS.FRAME_UNKNOWN, { frame: word.frame });
      } else {
        const provided = new Map(word.frameSlots.map((s) => [s.name, s]));
        slots.forEach((s) => {
          if (s.required && !provided.has(s.name)) {
            add(L2_ERRORS.FRAME_SLOT_MISSING, { frame: word.frame, slot: s.name });
            return;
          }
          const got = provided.get(s.name);
          if (got && s.bfoType && got.bfoType && !isSubtype(got.bfoType, s.bfoType) && !isSubtype(s.bfoType, got.bfoType)) {
            add(L2_ERRORS.FRAME_SLOT_TYPE, {
              frame: word.frame,
              slot: s.name,
              expected: s.bfoType,
              got: got.bfoType,
            });
          }
        });
      }
    }

    // 8. grounding_id 语义
    if (word.grounding_id !== undefined && (typeof word.grounding_id !== 'string' || word.grounding_id.trim() === '')) {
      add(L2_ERRORS.BAD_GROUNDING, { grounding_id: word.grounding_id });
    }

    resolved.push({ index, entry });
  });

  return { ok: violations.length === 0, violations, resolved };
}
