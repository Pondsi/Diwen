// NB 分类器后验热路径（WASM 优化），API 兼容既有 posterior(M, r, feats)：
//   入参 M = { C: Map<label,count>, F: Map<label|feat,count>, V: Set<feat>,
//              N: 行数, labels: string[], featLen: Map<label,Σ|feats|> }
//   入参 feats: (r) => string[]（内部按字符串去重，与原实现一致）
//   出参  { [label]: 概率 }（仅 C.get(label)>0 的标签，softmax 归一）
//
// 算法与原 naive 实现严格同算：
//   s_l = log(cl/N) + Σ_f log((c(l,f)+α) / (featLen_l + α·|V|))，再 softmax
// 优化：特征串 → 整数 ID + 开放寻址 TypedArray 哈希（免 l+'|'+f 字符串拼接），
// 热循环（labels × feats 累加）编译为 WASM（wabt: WAT→wasm，内嵌 base64）；
// WASM 不可用时回退同算法 typed-js。softmax 两侧均用 Math.exp，数值一致。
//
// 来源：tmp/mimo-p1-work/wasm-benchmark.mjs（T75，naive 3.3ms/行 → 0.16ms/行）。
export const DEFAULT_ALPHA = 0.3;

const STRIDE = 1 << 20;          // key = labelIdx * STRIDE + featId，featId < 2^20
const MAX_LABELS = 2048;         // 保证 key 落在正 i32（labelIdx < 2^11）
const HASH_K = 0x9e3779b1 | 0;
const FEAT_CAP = 4096;           // 单次查询特征数上限（超出走 typed-js）

// ---- WAT 源码（与内嵌 WASM_BASE64 同源；如需重编译用 wabt: WAT → wasm → base64）----
export const WASM_WAT = `
(module
  (memory (export "memory") 1 4096)
  (func (export "nb_scores")
    (param $feats i32) (param $nfeat i32) (param $nlabels i32)
    (param $keys i32) (param $vals i32) (param $mask i32) (param $shift i32) (param $stride i32)
    (param $logPrior i32) (param $logDen i32) (param $logAlpha f64) (param $out i32)
    (local $l i32) (local $i i32) (local $f i32) (local $s f64) (local $key i32)
    (local $slot i32) (local $kk i32) (local $nf f64)
    (local.set $nf (f64.convert_i32_s (local.get $nfeat)))
    (local.set $l (i32.const 0))
    (block $done (loop $lbl
      (br_if $done (i32.ge_s (local.get $l) (local.get $nlabels)))
      (local.set $s (f64.add
        (f64.load (i32.add (local.get $logPrior) (i32.mul (local.get $l) (i32.const 8))))
        (f64.mul (local.get $nf) (f64.sub (local.get $logAlpha)
          (f64.load (i32.add (local.get $logDen) (i32.mul (local.get $l) (i32.const 8))))))))
      (local.set $i (i32.const 0))
      (block $fdone (loop $feat
        (br_if $fdone (i32.ge_s (local.get $i) (local.get $nfeat)))
        (local.set $f (i32.load (i32.add (local.get $feats) (i32.mul (local.get $i) (i32.const 4)))))
        (if (local.get $f) (then
          (local.set $key (i32.add (i32.mul (local.get $l) (local.get $stride)) (local.get $f)))
          (local.set $slot (i32.and
            (i32.shr_u (i32.mul (local.get $key) (i32.const 0x9E3779B1)) (local.get $shift))
            (local.get $mask)))
          (block $probe (loop $pl
            (local.set $kk (i32.load (i32.add (local.get $keys) (i32.mul (local.get $slot) (i32.const 4)))))
            (br_if $probe (i32.eqz (local.get $kk)))
            (if (i32.eq (local.get $kk) (local.get $key)) (then
              (local.set $s (f64.add (local.get $s)
                (f64.load (i32.add (local.get $vals) (i32.mul (local.get $slot) (i32.const 8))))))
              (br $probe)))
            (local.set $slot (i32.and (i32.add (local.get $slot) (i32.const 1)) (local.get $mask)))
            (br $pl)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $feat)))
      (f64.store (i32.add (local.get $out) (i32.mul (local.get $l) (i32.const 8))) (local.get $s))
      (local.set $l (i32.add (local.get $l) (i32.const 1)))
      (br $lbl))))
)
`;

const WASM_BASE64 =
  'AGFzbQEAAAABEAFgDH9/f39/f39/f398fwADAgEABQUBAQGAIAcWAgZtZW1vcnkCAAluYl9zY29yZXMAAArdAQHaAQQDfwF8A38BfCABtyETQQAhDAJAA0AgDCACTg0BIAggDEEIbGorAwAgEyAKIAkgDEEIbGorAwChoqAhD0EAIQ0CQANAIA0gAU4NASAAIA1BBGxqKAIAIQ4gDgRAIAwgB2wgDmohECAQQbHz3fF5bCAGdiAFcSERAkADQCADIBFBBGxqKAIAIRIgEkUNASASIBBGBEAgDyAEIBFBCGxqKwMAoCEPDAILIBFBAWogBXEhEQwACwsLIA1BAWohDQwACwsgCyAMQQhsaiAPOQMAIAxBAWohDAwACwsL';

let wasmModule = null;
try {
  wasmModule = new WebAssembly.Module(Buffer.from(WASM_BASE64, 'base64'));
} catch {
  wasmModule = null;
}

/** WASM 内核可用性诊断 */
export function wasmStatus() {
  return { available: wasmModule !== null, kernel: 'nb_scores', bytes: Buffer.from(WASM_BASE64, 'base64').length };
}

/** 参考实现（原 naive 算法，逐条对照基准用） */
export function referencePosterior(M, r, feats, alpha = DEFAULT_ALPHA) {
  const fsx = [...new Set(feats(r))];
  return referencePosteriorOf(M, fsx, alpha);
}

function referencePosteriorOf(M, fsx, alpha) {
  const sc = [];
  for (const l of M.labels) {
    const cl = M.C.get(l) || 0;
    if (!cl) continue;
    const den = (M.featLen.get(l) || 1) + alpha * M.V.size;
    let s = Math.log(cl / M.N);
    for (const f of fsx) {
      const c = M.F.get(l + '|' + f) || 0;
      s += Math.log((c + alpha) / den);
    }
    sc.push([l, s]);
  }
  if (!sc.length) return {};
  const mx = Math.max(...sc.map(([, s]) => s));
  const ex = sc.map(([l, s]) => [l, Math.exp(s - mx)]);
  const z = ex.reduce((a, [, v]) => a + v, 0);
  const o = {};
  for (const [l, v] of ex) o[l] = v / z;
  return o;
}

/**
 * 把 Map 形态的模型编译为 typed-array + WASM 内核。
 * 模型视为不可变（编译结果按 M 对象身份缓存）。
 */
export function compileModel(M, opts = {}) {
  const alpha = opts.alpha ?? DEFAULT_ALPHA;
  const labels = [];
  for (const l of M.labels) {
    const cl = M.C.get(l) || 0;
    if (cl) labels.push(l);
  }
  const L = labels.length;
  const vSize = M.V?.size ?? 0;

  let mode = 'typed';
  if (!M.V || typeof M.F?.get !== 'function' || !(M.featLen instanceof Map) || !(M.C instanceof Map)) {
    mode = 'reference';
  } else if (L === 0) {
    mode = 'typed'; // 空标签集：直接返回 {}，任何路径都行
  } else if (L >= MAX_LABELS || vSize >= STRIDE) {
    mode = 'reference'; // 超出 i32 键空间，走 naive
  }

  const labelIdx = new Map();
  for (let i = 0; i < L; i++) labelIdx.set(labels[i], i);

  // 特征串 → 整数 ID（1 起；0 为「未见特征」哨兵）
  const featId = new Map();
  let nextId = 1;
  const intern = (f) => {
    let id = featId.get(f);
    if (id === undefined) {
      if (nextId >= STRIDE) return 0;
      id = nextId++;
      featId.set(f, id);
    }
    return id;
  };
  if (mode !== 'reference') {
    for (const f of M.V) intern(f);
  }

  const logAlpha = Math.log(alpha);
  const logPrior = new Float64Array(L);
  const logDen = new Float64Array(L);
  for (let i = 0; i < L; i++) {
    const l = labels[i];
    logPrior[i] = Math.log((M.C.get(l) || 0) / M.N);
    logDen[i] = Math.log((M.featLen.get(l) || 1) + alpha * vSize);
  }

  // (label,feat) 计数 → 开放寻址哈希（键 0 为空槽哨兵）
  let tKeys = new Int32Array(1);
  let tVals = new Float64Array(1);
  let hashShift = 0;
  let hashMask = 0;
  if (mode !== 'reference' && L > 0) {
    const pairCounts = M.F.size;
    let cap = 1;
    while (cap < Math.max(pairCounts * 2, 16)) cap <<= 1;
    hashMask = cap - 1;
    hashShift = 32 - Math.log2(cap);
    tKeys = new Int32Array(cap);
    tVals = new Float64Array(cap);
    for (const [k, c] of M.F) {
      const sep = k.indexOf('|');
      const li = labelIdx.get(k.slice(0, sep));
      if (li === undefined) continue; // cl=0 标签的计数不参与
      const fid = intern(k.slice(sep + 1));
      if (fid === 0) continue;
      const key = li * STRIDE + fid;
      let slot = (Math.imul(key, HASH_K) >>> 0) >>> hashShift;
      while (tKeys[slot] !== 0) slot = (slot + 1) & hashMask;
      tKeys[slot] = key;
      tVals[slot] = Math.log(c + alpha) - logAlpha;
    }
  }

  const compiled = {
    M,
    alpha,
    labels,
    L,
    vSize,
    mode,
    logPrior,
    logDen,
    logAlpha,
    tKeys,
    tVals,
    hashShift,
    hashMask,
    stride: STRIDE,
    featId,
    scores: new Float64Array(Math.max(L, 1)),
    fids: new Int32Array(FEAT_CAP),
    wasm: null,
  };

  if (mode !== 'reference' && L > 0 && wasmModule) {
    compiled.wasm = makeWasmKernel(compiled);
    if (compiled.wasm) compiled.mode = 'wasm';
  }
  return compiled;
}

function makeWasmKernel(compiled) {
  try {
    const inst = new WebAssembly.Instance(wasmModule, {});
    const exp = inst.exports;
    const { L, tKeys, tVals, hashShift, stride, logPrior, logDen, logAlpha } = compiled;
    const cap = tKeys.length;
    let cursor = 0;
    const alloc = (bytes, align = 8) => {
      cursor = Math.ceil(cursor / align) * align;
      const at = cursor;
      cursor += bytes;
      return at;
    };
    const off = {
      feats: alloc(FEAT_CAP * 4, 8),
      out: alloc(Math.max(L, 1) * 8),
      keys: alloc(cap * 4, 8),
      vals: alloc(cap * 8),
      logPrior: alloc(Math.max(L, 1) * 8),
      logDen: alloc(Math.max(L, 1) * 8),
    };
    const needPages = Math.ceil(cursor / 65536) + 1;
    const havePages = exp.memory.buffer.byteLength / 65536;
    if (needPages > havePages) exp.memory.grow(needPages - havePages);
    const mem = exp.memory.buffer;
    new Int32Array(mem, off.keys, cap).set(tKeys);
    new Float64Array(mem, off.vals, cap).set(tVals);
    new Float64Array(mem, off.logPrior, L).set(logPrior);
    new Float64Array(mem, off.logDen, L).set(logDen);
    return {
      inst,
      off,
      vFeats: new Int32Array(mem, off.feats, FEAT_CAP),
      vOut: new Float64Array(mem, off.out, Math.max(L, 1)),
      call(fids, nfeat) {
        this.vFeats.set(fids.subarray(0, nfeat));
        exp.nb_scores(off.feats, nfeat, L,
          off.keys, off.vals, compiled.hashMask, compiled.hashShift, compiled.stride,
          off.logPrior, off.logDen, logAlpha, off.out);
        return this.vOut.subarray(0, L);
      },
    };
  } catch {
    return null;
  }
}

function scoresTyped(compiled, fids, nfeat) {
  const { L, logPrior, logDen, logAlpha, tKeys, tVals, hashShift, hashMask, stride, scores } = compiled;
  for (let l = 0; l < L; l++) {
    let s = logPrior[l] + nfeat * (logAlpha - logDen[l]);
    for (let i = 0; i < nfeat; i++) {
      const f = fids[i];
      if (f === 0) continue;
      const key = l * stride + f;
      let slot = (Math.imul(key, HASH_K) >>> 0) >>> hashShift;
      for (;;) {
        const kk = tKeys[slot];
        if (kk === 0) break;
        if (kk === key) { s += tVals[slot]; break; }
        slot = (slot + 1) & hashMask;
      }
    }
    scores[l] = s;
  }
  return scores.subarray(0, L);
}

/** 得分（softmax 前）+ 概率；featStrs 须已按字符串去重。返回与 compiled.labels 对齐的 Float64Array */
export function posteriorCompiled(compiled, featStrs) {
  const { L, labels, featId } = compiled;
  const out = new Float64Array(Math.max(L, 1));
  if (L === 0) return out.subarray(0, 0);

  if (compiled.mode === 'reference') {
    const o = referencePosteriorOf(compiled.M, featStrs, compiled.alpha);
    for (let i = 0; i < L; i++) out[i] = o[labels[i]] || 0;
    return out.subarray(0, L);
  }

  const nfeat = featStrs.length;
  const fids = compiled.fids;
  if (nfeat > FEAT_CAP) {
    // 超长特征集：分段累加不便，直接 typed-js（不限长）
    const wide = new Int32Array(nfeat);
    for (let i = 0; i < nfeat; i++) wide[i] = featId.get(featStrs[i]) ?? 0;
    return softmaxInto(scoresTyped(compiled, wide, nfeat), out);
  }
  for (let i = 0; i < nfeat; i++) fids[i] = featId.get(featStrs[i]) ?? 0;

  let scores;
  if (compiled.mode === 'wasm' && nfeat <= FEAT_CAP) {
    scores = compiled.wasm.call(fids, nfeat);
  } else {
    scores = scoresTyped(compiled, fids, nfeat);
  }
  return softmaxInto(scores, out);
}

function softmaxInto(scores, out) {
  const L = scores.length;
  let mx = -Infinity;
  for (let i = 0; i < L; i++) if (scores[i] > mx) mx = scores[i];
  let z = 0;
  for (let i = 0; i < L; i++) {
    const v = Math.exp(scores[i] - mx);
    out[i] = v;
    z += v;
  }
  for (let i = 0; i < L; i++) out[i] /= z;
  return out.subarray(0, L);
}

// M → 编译缓存（模型不可变；alpha 变化时重编译）
const compileCache = new WeakMap();

function getCompiled(M, opts) {
  const alpha = opts?.alpha ?? DEFAULT_ALPHA;
  let hit = compileCache.get(M);
  if (hit && hit.alpha === alpha) return hit.compiled;
  const compiled = compileModel(M, { alpha });
  compileCache.set(M, { alpha, compiled });
  return compiled;
}

/**
 * API 兼容入口：posterior(M, r, feats) → { label: 概率 }。
 * 与原 naive 实现同算（浮点误差 < 1e-12），签名保持 (M, r, feats)。
 */
export function posterior(M, r, feats, opts = {}) {
  const compiled = getCompiled(M, opts);
  const fsx = [...new Set(feats(r))];
  const probs = posteriorCompiled(compiled, fsx);
  const o = {};
  for (let i = 0; i < compiled.L; i++) o[compiled.labels[i]] = probs[i];
  return o;
}

/** 固化模型的分类器闭包：(r, feats) => { label: 概率 } */
export function createPosterior(M, opts = {}) {
  const compiled = getCompiled(M, opts);
  return (r, feats) => {
    const fsx = [...new Set(feats(r))];
    const probs = posteriorCompiled(compiled, fsx);
    const o = {};
    for (let i = 0; i < compiled.L; i++) o[compiled.labels[i]] = probs[i];
    return o;
  };
}
