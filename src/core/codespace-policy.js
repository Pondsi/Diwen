// 新规则的独立策略层；不更改既有 v1/v7 码字、概念 ID 或运行期词典。
import { ROOT_SPACE } from './rootcode.js';

export const READABLE_CAPACITY = 10_000;
export const BASE_START = 0;
// 分区（主人 2026-11-18 指令）：用户自定义占总量 1/3，基础占 2/3。
// 基础 [0, 699051) = 699051（可读基础包 [0,10000)=10000 + 保留基础包 [10000,699051)=689051）；
// 用户自定义 [699051, 1048576) = 349525（≈总量 1/3）。空出的 174763 位归保留基础包。
export const CUSTOM_START = Math.ceil((ROOT_SPACE * 2) / 3); // 699051
export const CODESPACE_END = ROOT_SPACE;

function validateAddress(address) {
  if (!Number.isInteger(address) || address < 0 || address >= ROOT_SPACE) {
    throw new RangeError('地址必须为 0..' + (ROOT_SPACE - 1) + ' 的整数');
  }
}

/** 地址确定不等于已有语义；这里只返回所有权分区和可读槽位预留资格。 */
export function describeCodeAddress(address) {
  validateAddress(address);
  return Object.freeze({
    address,
    owner: address < CUSTOM_START ? 'base' : 'custom',
    readableSlot: address < READABLE_CAPACITY,
  });
}

/**
 * 简繁别名按既有 concept ID 去重。不新增概念，也不自动修改旧 ID。
 * 不足上限时全部入候选；超过上限必须提供完整的有来源频率值。
 * 返回的是入选 ID，不声称任何字形已经通过人类辨识验证。
 */
export function chooseReadableConcepts(conceptIds, frequencies) {
  const ids = [...new Set(conceptIds)];
  for (const id of ids) {
    validateAddress(id);
    if (id >= CUSTOM_START) throw new RangeError('用户自定义概念不能占用基础可读包：' + id);
  }
  const ranked = ids.length > READABLE_CAPACITY;
  if (ranked && !(frequencies instanceof Map)) {
    throw new TypeError('候选超过10000时必须提供经核实的中文频率Map');
  }
  if (frequencies !== undefined) {
    if (!(frequencies instanceof Map)) throw new TypeError('频率必须为Map');
    for (const id of ids) {
      const f = frequencies.get(id);
      if (!Number.isFinite(f) || f < 0) throw new RangeError('缺失或非法频率：' + id);
    }
    ids.sort((a, b) => frequencies.get(b) - frequencies.get(a) || a - b);
  } else ids.sort((a,b)=>a-b);
  return {
    conceptIds: ids.slice(0, READABLE_CAPACITY),
    candidateCount: ids.length,
    unusedReadableSlots: Math.max(0, READABLE_CAPACITY - ids.length),
    orderBasis: frequencies === undefined ? 'stable-id-not-frequency' : 'provided-chinese-frequency',
    glyphReadabilityValidated: false,
  };
}
