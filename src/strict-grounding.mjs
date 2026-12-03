// strict-grounding.mjs —— 词级接地的三级判据复核
//
// 背景：原判据「定义中出现任一原语字」把两类噪音算成了接地证据：
//   1) 虚词原语：「或」「的」「而」「之」等在任何中文释义里都会顺带出现
//   2) 引用标注：「（说文解字）」里的「文」是出处标签，不是语义内容
// 本模块给出三级判据，并额外测量「与 65 项规范 NSM 原语对齐后」的效果。
//
// 只做复核，不改写 roots.json 的既有 status，也不修改 zh-primitives.json。

import { classifyCharMeaningGrounding } from './grounding.mjs';

const CONTENT = new Set();
const PARTICLE = new Set();
let ALIGNED = new Set();

export function loadPrimitives(primDoc) {
  for (const p of primDoc.primitives) CONTENT.add(p.ch);
  for (const p of primDoc.particles) PARTICLE.add(p.ch);
  ALIGNED = new Set(CONTENT);
}

/**
 * 用 65 项规范 NSM 原语的中文形态补齐内容原语集。
 * 只采纳【单字】形态：双字短语（如「之前」「因为」）取首字会把「之」「因」这类
 * 语法黏着字误当原语，反而制造噪声，故一律跳过。
 */
export function loadNsmAlignment(nsmPrimitives) {
  const cand = [];
  for (const p of nsmPrimitives) {
    const z = String(p.zh || '').trim();
    if ([...z].length !== 1) continue;
    if (!/^[\u3400-\u9fff]$/.test(z)) continue;
    cand.push(z);
  }
  const uniq = [...new Set(cand)];
  ALIGNED = new Set([...CONTENT, ...uniq]);
  const missing = uniq.filter(c => !CONTENT.has(c) && !PARTICLE.has(c));
  return { candidates: uniq.length, added: uniq.filter(c => !CONTENT.has(c)), missing };
}

export function stripAnnotations(t) {
  return String(t)
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/【[^】]*】/g, '')
    .replace(/〔[^〕]*〕/g, '')
    .replace(/^[动名形副介连助数量代拟声词]+\s+/g, '')
    .replace(/\s+/g, '');
}

const HAN = ch => {
  const cp = ch.codePointAt(0);
  return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af);
};
const primsOf = (text, set) => [...new Set([...String(text)].filter(c => set.has(c) && HAN(c)))];

function countGrounded(roots, defByConcept, set) {
  let direct = 0, viaDef = 0;
  for (const r of roots) {
    const st = r.grounding?.status;
    if (st !== 'GROUNDED' && st !== 'CHAIN_GROUNDED') continue;
    if (primsOf(r.lemma_zh, set).length) { direct++; continue; }
    const def = defByConcept.get(r.id);
    if (!def) continue;
    if (primsOf(stripAnnotations(def), set).length) viaDef++;
  }
  return { direct, viaDef, total: direct + viaDef };
}

export function strictGrounding(roots, defByConcept) {
  const total = roots.length;
  const lenient = { grounded: 0, chainGrounded: 0, decomposed: 0, unknown: 0 };
  for (const r of roots) {
    const s = r.grounding?.status;
    if (s === 'GROUNDED') lenient.grounded++;
    else if (s === 'CHAIN_GROUNDED') lenient.chainGrounded++;
    else if (s === 'DECOMPOSED') lenient.decomposed++;
    else lenient.unknown++;
  }
  const lenientEffective = lenient.grounded + lenient.chainGrounded;

  const strict = countGrounded(roots, defByConcept, CONTENT);
  const aligned = countGrounded(roots, defByConcept, ALIGNED);

  // 仅虚词命中的组合分布（说明原判据为何虚高）
  const particleOnlyCombos = {};
  const downgraded = [];
  for (const r of roots) {
    const st = r.grounding?.status;
    if (st !== 'GROUNDED' && st !== 'CHAIN_GROUNDED') continue;
    if (primsOf(r.lemma_zh, CONTENT).length) continue;
    const def = defByConcept.get(r.id);
    if (def && primsOf(stripAnnotations(def), CONTENT).length) continue;
    const combo = [...new Set(r.grounding?.chainPrimitives || r.grounding?.primitives || [])].sort().join('');
    particleOnlyCombos[combo] = (particleOnlyCombos[combo] || 0) + 1;
    if (downgraded.length < 12) {
      downgraded.push({
        id: r.id, lemma: r.lemma_zh, recordedPrimitives: combo,
        definition: String(def || '').slice(0, 60),
      });
    }
  }

  let charMeaningCovered = 0;
  for (const r of roots) {
    const chars = [...String(r.lemma_zh || '')].filter(HAN);
    if (!chars.length) continue;
    const all = chars.every(ch => {
      const g = classifyCharMeaningGrounding(ch, 'zh');
      return g.status === 'MEANING_GROUNDED' && (g.primitives || []).length > 0;
    });
    if (all) charMeaningCovered++;
  }

  const rate = n => Number((n / total).toFixed(4));
  return {
    total,
    criteria: {
      lenient: '定义中出现任一原语字（含虚词原语与出处标注）—— 已证虚高，仅留作历史对比',
      strict: '剥离来源标注后，至少出现一个 64 实义原语之一 —— 保守下界（连 NSM 合法虚词原语也排除）',
      aligned: '剥离来源标注后，至少出现一个「64 实义原语 ∪ 规范 NSM 65 项中文单字原语」之一 —— 对外口径',
    },
    lenient: {
      ...lenient,
      effective: lenientEffective,
      rate: rate(lenientEffective),
    },
    strict: { ...strict, rate: rate(strict.total) },
    aligned: { ...aligned, rate: rate(aligned.total) },
    // 保守下界与去噪上界之间的真实区间
    trueRange: {
      low: rate(strict.total),
      high: rate(lenientEffective),
      note: '下界为 64 实义原语 + 去标注；上界为原判据。因原判据把虚词与出处标注也算接地证据，'
        + '上界不可信；对外取 headline（aligned）。',
    },
    // 对外唯一口径
    headline: {
      criterion: 'aligned',
      rate: rate(aligned.total),
      effective: aligned.total,
      total,
      basis: '剥离来源标注后，至少命中一个「64 实义原语 ∪ 规范 NSM 65 项中文单字原语」之一。'
        + '既排除了「或/的/而/之」这类纯语法黏着字与「文」这类出处标注，'
        + '又保留了 NSM 认定为语义原语的 一(ONE)/有(EXIST)/不(NOT)。',
      conservativeFloor: rate(strict.total),
      deprecatedUpperBound: rate(lenientEffective),
    },
    nsmAlignment: {
      added: [...ALIGNED].filter(c => !CONTENT.has(c)),
      note: '现行 data/zh-primitives.json 的 42 内容原语只覆盖规范 NSM 65 项中文单字形态的 7/29，'
        + '缺 22 个（想/看/听/说/真/做/死/内/能 等）。补齐属原语基座覆盖缺陷的修复，'
        + '但会重设场置信度与 conformal 等已认证指标，故本模块只在报告层给出对齐测量，不动物理文件。',
    },
    particleOnlyCombos: Object.fromEntries(
      Object.entries(particleOnlyCombos).sort((a, b) => b[1] - a[1]).slice(0, 15)
    ),
    downgraded,
    charMeaningReference: {
      covered: charMeaningCovered,
      rate: rate(charMeaningCovered),
      note: '仅作参考，不计入任何一级判据：原语含「也」「文」等高噪声字，该判据几乎恒真。',
    },
  };
}
