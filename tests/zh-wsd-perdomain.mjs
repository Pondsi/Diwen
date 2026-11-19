import assert from 'node:assert/strict';
import { loadThresholds, domainOfSense, resolveDomainThreshold, abstain } from '../src/mapping/wsd-enhance.js';
import { decisionSelect } from '../src/mapping/decision-provider.js';
import { isGlyphRenderable } from '../src/render/index.js';
import { S3A_VISUAL_MAX, S3A_MAX, DEFAULT_GLYPH } from '../src/core/constants.js';

// #59 按域阈值（方案A）+ round181 坐标口径演进 机械单测（无 ollama/无网络）。semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };

// 1) 坐标口径常量（round181 机器带删除）
assert.equal(S3A_VISUAL_MAX, 127);
assert.equal(S3A_MAX, 127);
assert.equal(DEFAULT_GLYPH.s3a, 0);
ok();

// 2) isGlyphRenderable：视觉带可渲染，越界/无字形(null)/缺失不可
assert.equal(isGlyphRenderable({ s3a: 0 }), true);
assert.equal(isGlyphRenderable({ s3a: 127 }), true);
assert.equal(isGlyphRenderable({ s3a: 128 }), false);
assert.equal(isGlyphRenderable({ s3a: null }), false);
assert.equal(isGlyphRenderable({}), false);
ok();

// 3) domainOfSense：预测义项→概念 field；null/__none__/无概念/查无→verbatim
const candBySurface = new Map([
  ['白', [{ sense_key: 'white', concept: 1280 }, { sense_key: 'express', concept: null }]],
  ['开', [{ sense_key: 'open', concept: 1001 }]],
]);
const rootById = new Map([[1280, { field: 'qualAdj1_0' }], [1001, { field: 'actVerb2' }]]);
assert.equal(domainOfSense('白', 'white', candBySurface, rootById), 'qualAdj1_0');
assert.equal(domainOfSense('开', 'open', candBySurface, rootById), 'actVerb2');
assert.equal(domainOfSense('白', 'express', candBySurface, rootById), 'verbatim'); // concept null
assert.equal(domainOfSense('白', null, candBySurface, rootById), 'verbatim');
assert.equal(domainOfSense('白', '__none__', candBySurface, rootById), 'verbatim');
assert.equal(domainOfSense('白', 'nonexist', candBySurface, rootById), 'verbatim'); // 查无义项
assert.equal(domainOfSense('未知面', 'x', candBySurface, rootById), 'verbatim');
ok();

// 4) domainOfSense：概念查无 root→verbatim
assert.equal(domainOfSense('开', 'open', candBySurface, new Map()), 'verbatim');
ok();

// 5) resolveDomainThreshold：已知域取 recommendedThreshold；未知域/空表回退 fallback
const table = { perDomain: { verbatim: { recommendedThreshold: 80 }, time3: { recommendedThreshold: 50 }, corePron2: { recommendedThreshold: 0 } } };
assert.equal(resolveDomainThreshold('verbatim', table, 60), 80);
assert.equal(resolveDomainThreshold('time3', table, 60), 50);
assert.equal(resolveDomainThreshold('corePron2', table, 60), 0);
assert.equal(resolveDomainThreshold('newField', table, 60), 60); // 未知域保守回退
assert.equal(resolveDomainThreshold('verbatim', null, 60), 60);
assert.equal(resolveDomainThreshold('verbatim', {}, 60), 60);
ok();

// 6) abstain 与阈值交互：conf<阈值→__none__；__none__ 不被改
assert.equal(abstain('white', 50, 80), '__none__');
assert.equal(abstain('white', 85, 80), 'white');
assert.equal(abstain('__none__', 10, 80), '__none__');
assert.equal(abstain('white', 50, 0), 'white'); // t0 不拒答
ok();

// 7) 生产阈值表结构（data/wsd-thresholds.json，round181 并入）
const th = loadThresholds();
assert.equal(th.semanticApproval, false);
assert.ok(th.curated && typeof th.curated.threshold === 'number');
assert.ok(th.real && typeof th.real.threshold === 'number');
assert.ok(th.globalReal && typeof th.globalReal.threshold === 'number');
assert.ok(th.perDomain && typeof th.perDomain === 'object');
const doms = Object.keys(th.perDomain);
assert.equal(doms.length, 41); // #59 真实域 41 域
ok();

// 8) 每域 recommendedThreshold ∈ 校准扫描集；小样本域收缩全局
const SCAN = new Set([0, 40, 50, 60, 70, 80]);
for (const d of doms) {
  const t = th.perDomain[d];
  assert.ok(SCAN.has(t.recommendedThreshold), `域 ${d} 阈值 ${t.recommendedThreshold} 不在扫描集`);
  assert.ok(typeof t.n === 'number' && t.n > 0);
  if (t.smallSample) assert.equal(t.recommendedThreshold, th.globalReal.threshold, `小样本域 ${d} 须收缩全局`);
}
ok();

// 9) verbatim 域高阈值（t80）+ 多义域低阈值（校准特征）
assert.equal(th.perDomain.verbatim.recommendedThreshold, 80);
assert.ok(th.perDomain.verbatim.n >= 100);
ok();

// 10) decisionSelect 导出 + perDomain 选项被接受（不调用 ollama，仅校验函数签名/审计字段定义）
assert.equal(typeof decisionSelect, 'function');
assert.equal(typeof loadThresholds, 'function');
assert.equal(typeof domainOfSense, 'function');
assert.equal(typeof resolveDomainThreshold, 'function');
ok();

console.log(JSON.stringify({ passed, total: passed, role: '#59 按域阈值（方案A）+ 坐标口径演进 机械单测', semanticApproval: false }));