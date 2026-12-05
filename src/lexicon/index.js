// 词根词典加载、索引与查询
// 词典文件：data/roots.json（现 3042 条概念，194 个语义场）。
// 每条词根由 (s3a, s3b) 唯一确定；机器组合空间 150 × 25 = 3750，视觉组合空间 128 × 25 = 3200。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { S3A_MIN, S3A_MAX, S3B_MIN, S3B_MAX, NSM_BY_ID, BFO } from '../core/constants.js';
import { validatePinyin } from '../validate/pinyin-guard.js';
import { dataDir } from '../data-dir.js';
import { privateLexiconPath, loadPrivateRoots } from './private.js';
import { resolvePrivateDir, readInstalledPrivate, computeMergedPrivate, combineRoots } from './private-package.js';
import { loadRoots } from '../data-loader.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOTS_PATH = join(dataDir(), 'roots.json');

let cache = null;
let cacheKey = null;

/** 读取并校验词典；首次调用后缓存。私有迪文合并：旧单文件 DIWEN_PRIVATE_LEXICON + 私有包目录（方案B pristine+确定性重算）。 */
export function loadLexicon(path = ROOTS_PATH, opts = {}) {
  const privPath = opts.privatePath !== undefined ? opts.privatePath : privateLexiconPath();
  const privateDir = opts.privateDir !== undefined ? opts.privateDir : resolvePrivateDir();
  const installed = privateDir === null ? [] : readInstalledPrivate(privateDir);
  const pkgSig = installed.map((e) => e.namespace + ':' + (e.seq ?? '')).join(',');
  const key = path + '|' + (privPath || '') + '|' + privateDir + '|' + pkgSig;
  if (cache && cacheKey === key && !opts.noCache) return cache;
  // 优先 LMDB（data/lmdb/）；不可用/非规范路径回退 JSON 全量解析，语义不变
  const baseRoots = loadRoots(path);
  const { valid, errors } = validateLexicon(baseRoots);
  if (!valid) {
    const err = new Error(`词典校验失败（${errors.length} 项）:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    err.errors = errors;
    throw err;
  }
  let roots = baseRoots;
  let privateCount = 0;
  if (privPath) {
    const priv = loadPrivateRoots(privPath, baseRoots);
    roots = [...baseRoots, ...priv];
    privateCount = priv.length;
  }
  // 私有包目录（方案B）：pristine 存储 + computeMergedPrivate 纯函数重算（冲突自动裁决，卸载完美还原）。
  if (installed.length) {
    let baseCandidates = null;
    try { baseCandidates = JSON.parse(readFileSync(join(dataDir(), 'zh-sense-candidates.json'), 'utf8')); } catch { /* 无候选表则跳过义项键撞基础检测 */ }
    const merged = computeMergedPrivate(baseRoots, installed, { candidates: baseCandidates });
    roots = combineRoots(roots, merged.roots);
    privateCount += merged.roots.length;
  }
  const lex = buildIndex(roots);
  lex.privateCount = privateCount;
  if (path === ROOTS_PATH && !opts.noCache) { cache = lex; cacheKey = key; }
  return lex;
}

/** 构建多路索引 */
export function buildIndex(roots) {
  const byPair = new Map();
  const byId = new Map();
  const byField = new Map();
  for (const r of roots) {
    // 无字形概念（s3a/s3b=null）不进 byPair（共用默认字形，坐标键会碰撞）；身份由 byId 承担。
    if (r.s3a != null && r.s3b != null) byPair.set(`${r.s3a}:${r.s3b}`, r);
    byId.set(r.id, r);
    if (!byField.has(r.field)) byField.set(r.field, []);
    byField.get(r.field).push(r);
  }
  return {
    roots,
    size: roots.length,
    byPair,
    byId,
    byField,
    getPair: (s3a, s3b) => byPair.get(`${s3a}:${s3b}`) ?? null,
    getId: (id) => byId.get(id) ?? null,
    // round264 概念合并桩解引用：跟 mergedInto 链到存活概念（16 步上限防环）。
    // getId 保持原始 id 稳定（桩可查），语义收敛用 resolveConcept。
    resolveConcept: (id) => {
      let cur = byId.get(id) ?? null;
      for (let i = 0; cur && cur.mergedInto != null && i < 16; i += 1) {
        cur = byId.get(cur.mergedInto) ?? null;
      }
      return cur && cur.mergedInto == null ? cur : null;
    },
    fields: () => [...byField.keys()],
  };
}

/** 词典结构校验（不依赖外部库） */
export function validateLexicon(roots, opts = {}) {
  const errors = [];
  if (!Array.isArray(roots)) return { valid: false, errors: ['roots.json 顶层必须是数组'] };

  const seenIds = new Set();
  const seenPairs = new Set();

  roots.forEach((r, i) => {
    const p = `roots[${i}]`;
    if (typeof r?.id !== 'number') errors.push(`${p}.id 必须是数字`);
    else if (seenIds.has(r.id)) errors.push(`${p}.id 重复: ${r.id}`);
    else seenIds.add(r.id);

    // 字形坐标（round181 重设计）：有字形概念 s3a/s3b 为整数（视觉带 0..S3A_MAX）；
    // 无字形概念（私有/扩样）s3a/s3b 同为 null，共用默认字形，退出坐标键结构（身份由 id 承担）。
    const glyphless = r?.s3a == null && r?.s3b == null;
    const halfNull = (r?.s3a == null) !== (r?.s3b == null);
    if (halfNull) errors.push(`${p} s3a/s3b 须同为 null（无字形）或同为整数`);
    if (!glyphless) {
      if (!Number.isInteger(r?.s3a) || r.s3a < S3A_MIN || r.s3a > S3A_MAX) {
        errors.push(`${p}.s3a 必须是 ${S3A_MIN}..${S3A_MAX} 的整数`);
      }
      if (!Number.isInteger(r?.s3b) || r.s3b < S3B_MIN || r.s3b > S3B_MAX) {
        errors.push(`${p}.s3b 必须是 ${S3B_MIN}..${S3B_MAX} 的整数`);
      }
      const pair = `${r?.s3a}:${r?.s3b}`;
      if (seenPairs.has(pair)) errors.push(`${p} (s3a,s3b) 组合重复: ${pair}`);
      else seenPairs.add(pair);
    }

    // 语言独立映射（公理⑤）：lemma_zh 为必需语义锚；lemma_en 降级为可选技术标识（非语义锚，可缺省）。
    if (!r?.lemma_zh && !r?.demoted) errors.push(`${p}.lemma_zh 缺失`);
    if (r?.demoted === true && r?.lemma_zh) errors.push(`${p}.demoted 条目不得保留 lemma_zh`);
    if (!r?.field) errors.push(`${p}.field 缺失`);

    // lemma_zh 内容校验（2026-11-16 第64轮新增）
    // 起因：概念 289(enforce) 的 lemma_zh 曾被写成 "执行_g"，带内部语义标签。
    // 这种形态永远不会出现在自然文本里，导致该概念在中文侧长期不可达，
    // 而原有校验只检查「是否缺失」，内容错误可以一路通过。
    // 规则：中文名必须是纯文本，不得含下划线等内部标记符号。
    if (typeof r?.lemma_zh === 'string' && r.lemma_zh) {
      if (r.lemma_zh.includes('_')) {
        errors.push(`${p}.lemma_zh 含内部标记下划线: ${r.lemma_zh}`);
      }
      if (/[\u0000-\u001f\ufffd]/.test(r.lemma_zh)) {
        errors.push(`${p}.lemma_zh 含控制字符或替换字符: ${JSON.stringify(r.lemma_zh)}`);
      }
    }

    if (!r?.bfo_type || !BFO[r.bfo_type]) errors.push(`${p}.bfo_type 不是合法 BFO 节点: ${r?.bfo_type}`);

    if (!Array.isArray(r?.place) || r.place.length === 0) {
      errors.push(`${p}.place 必须是非空数组`);
    } else {
      r.place.forEach((pl, j) => {
        if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${p}.place[${j}].role 非法: ${pl?.role}`);
        if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${p}.place[${j}].type 非法: ${pl?.type}`);
      });
    }

    if (Array.isArray(r?.nsm)) {
      r.nsm.forEach((n) => {
        if (!NSM_BY_ID[n]) errors.push(`${p}.nsm 含未知原语: ${n}`);
      });
    }
  });

  // 决策⑦：pinyin 护栏（R1–R7，2026-11-16 第104轮接入）。
  // 灰度模式 warn：R2/R4 不阻断；P3 完成后可传 opts.pinyinMode='strict'。
  // R1（缺失）逐条量大，接入层折叠为一条汇总，其余告警逐条透出。
  const pg = validatePinyin(roots, { mode: opts?.pinyinMode || 'warn' });
  for (const e of pg.errors) errors.push(`pinyin ${e.rule}: ${e.msg}`);
  const r1 = pg.warnings.filter((w) => w.rule === 'R1');
  const warnings = pg.warnings.filter((w) => w.rule !== 'R1');
  if (r1.length) warnings.push({ rule: 'R1', msg: `pinyin 缺失 ${r1.length} 条（标记 unverified，不阻断）`, count: r1.length });

  return { valid: errors.length === 0, errors, warnings, pinyin: pg.stats };
}
