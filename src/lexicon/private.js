// 私有迪文（用户自定义概念）扩展机制。
// 设计：概念 ID 分区沿用 codespace-policy —— 基础概念 id < CUSTOM_START(524288)，
//   私有概念 id ∈ [CUSTOM_START, ROOT_SPACE)。私有数据由使用者自备（DIWEN_PRIVATE_LEXICON 指向 JSON），
//   不入库、不加密、不再分发（使用者自己的数据）；加载时与基础词库合并，全链路（map/WSD/describe/render）可用。
// 字形坐标 (s3a,s3b) 须避开基础概念已占用的组合（加载期碰撞检测），可用 freeCoordinates 查询空闲坐标。
import { readFileSync, existsSync } from 'node:fs';
import { S3A_MIN, S3A_MAX, S3B_MIN, S3B_MAX, BFO, NSM_BY_ID } from '../core/constants.js';
import { CUSTOM_START } from '../core/codespace-policy.js';
import { ROOT_SPACE } from '../core/rootcode.js';

export const PRIVATE_ID_MIN = CUSTOM_START;
export const PRIVATE_ID_MAX = ROOT_SPACE - 1;

/** 私有概念文件路径（环境变量 DIWEN_PRIVATE_LEXICON；未设则不加载私有概念）。 */
export function privateLexiconPath() {
  return process.env.DIWEN_PRIVATE_LEXICON || null;
}
/** 私有候选义项文件路径（环境变量 DIWEN_PRIVATE_CANDIDATES；供模型 WSD 选义，可选）。 */
export function privateCandidatesPath() {
  return process.env.DIWEN_PRIVATE_CANDIDATES || null;
}

/** 校验私有概念数组（相对基础词库）。返回 {valid, errors, roots}（roots 已标 private:true）。 */
export function validatePrivateRoots(roots, baseRoots = []) {
  const errors = [];
  if (!Array.isArray(roots)) return { valid: false, errors: ['私有迪文顶层必须是数组'], roots: [] };
  const basePairs = new Set(baseRoots.map((r) => `${r.s3a}:${r.s3b}`));
  const baseIds = new Set(baseRoots.map((r) => r.id));
  const seenIds = new Set();
  const seenPairs = new Set();
  const marked = [];
  roots.forEach((r, i) => {
    const p = `private[${i}]`;
    if (typeof r?.id !== 'number' || !Number.isInteger(r.id)) errors.push(`${p}.id 必须是整数`);
    else if (r.id < PRIVATE_ID_MIN || r.id > PRIVATE_ID_MAX) errors.push(`${p}.id 须在私有分区 ${PRIVATE_ID_MIN}..${PRIVATE_ID_MAX}（当前 ${r.id}）`);
    else if (baseIds.has(r.id)) errors.push(`${p}.id 与基础概念冲突: ${r.id}`);
    else if (seenIds.has(r.id)) errors.push(`${p}.id 重复: ${r.id}`);
    else seenIds.add(r.id);

    // 字形坐标（round181）：私有概念一律无字形（s3a/s3b=null，共默认字形）；若有字形则须整数且避撞。
    const glyphless = r?.s3a == null && r?.s3b == null;
    const halfNull = (r?.s3a == null) !== (r?.s3b == null);
    if (halfNull) errors.push(`${p} s3a/s3b 须同为 null（无字形）或同为整数`);
    if (!glyphless) {
      if (!Number.isInteger(r?.s3a) || r.s3a < S3A_MIN || r.s3a > S3A_MAX) errors.push(`${p}.s3a 须为 ${S3A_MIN}..${S3A_MAX} 整数`);
      if (!Number.isInteger(r?.s3b) || r.s3b < S3B_MIN || r.s3b > S3B_MAX) errors.push(`${p}.s3b 须为 ${S3B_MIN}..${S3B_MAX} 整数`);
      const pair = `${r?.s3a}:${r?.s3b}`;
      if (basePairs.has(pair)) errors.push(`${p} 字形坐标 ${pair} 已被基础概念占用（用 freeCoordinates 查空闲坐标）`);
      else if (seenPairs.has(pair)) errors.push(`${p} 字形坐标 ${pair} 在私有概念内重复`);
      else seenPairs.add(pair);
    }

    if (typeof r?.lemma_zh !== 'string' || !r.lemma_zh) errors.push(`${p}.lemma_zh 缺失（私有概念须有中文词形）`);
    else if (r.lemma_zh.includes('_')) errors.push(`${p}.lemma_zh 含内部标记下划线: ${r.lemma_zh}`);
    if (!r?.field) errors.push(`${p}.field 缺失`);
    if (!r?.bfo_type || !BFO[r.bfo_type]) errors.push(`${p}.bfo_type 非法: ${r?.bfo_type}`);
    if (!Array.isArray(r?.place) || r.place.length === 0) errors.push(`${p}.place 须为非空数组`);
    else r.place.forEach((pl, j) => {
      if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${p}.place[${j}].role 非法: ${pl?.role}`);
      if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${p}.place[${j}].type 非法: ${pl?.type}`);
    });
    if (Array.isArray(r?.nsm)) r.nsm.forEach((n) => { if (!NSM_BY_ID[n]) errors.push(`${p}.nsm 含未知原语: ${n}`); });
    marked.push({ ...r, private: true });
  });
  return { valid: errors.length === 0, errors, roots: marked };
}

/** 读取并校验私有概念文件；失败抛错（含逐项原因）。baseRoots 用于碰撞检测。 */
export function loadPrivateRoots(path, baseRoots = []) {
  if (!existsSync(path)) throw new Error(`私有迪文文件不存在: ${path}`);
  let roots;
  try { roots = JSON.parse(readFileSync(path, 'utf8')); }
  catch (e) { throw new Error(`私有迪文文件不是合法 JSON: ${path} (${e.message})`); }
  const { valid, errors, roots: marked } = validatePrivateRoots(roots, baseRoots);
  if (!valid) {
    const err = new Error(`私有迪文校验失败（${errors.length} 项）:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    err.errors = errors;
    throw err;
  }
  return marked;
}

/** 列出空闲字形坐标（未被基础概念占用），供使用者为私有概念挑选 (s3a,s3b)。 */
export function freeCoordinates(baseRoots = [], count = 20) {
  const used = new Set(baseRoots.filter((r) => r.s3a != null && r.s3b != null).map((r) => `${r.s3a}:${r.s3b}`));
  const free = [];
  for (let a = S3A_MIN; a <= S3A_MAX && free.length < count; a += 1) {
    for (let b = S3B_MIN; b <= S3B_MAX && free.length < count; b += 1) {
      if (!used.has(`${a}:${b}`)) free.push({ s3a: a, s3b: b });
    }
  }
  return free;
}

/** 生成私有迪文模板（含一个示例概念，无字形 s3a/s3b=null 共默认字形），使用者据此填写自己的概念。 */
export function privateTemplate(baseRoots = []) {
  return [
    {
      id: PRIVATE_ID_MIN,
      s3a: null, s3b: null,
      field: 'privateDomain',
      lemma_zh: '示例私有概念',
      bfo_type: 'Object',
      place: [{ role: 'C', type: 'Object' }],
      nsm: ['SOMETHING'],
      pinyin: ['shì', 'lì'],
      definitionZh: '（填写该私有概念的中文释义）',
    },
  ];
}