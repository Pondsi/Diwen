// 端到端模型填空编排器门禁（src/mapping/pipeline.js）。零网络：mock transport / deterministic / off。
// 验证：机械候选→模型选义→span回填→§5契约→规范校验 全链路自洽；三态；verbatim通道；候选约束；
//   自一致性投票从 id-token 解码脆弱性恢复（防复发守卫）；模型不可用/非法→确定性保底；迪文→中文唯一释义；可渲染。
// 机械规范通过 ≠ 语义批准；semanticApproval=false。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mapChinese, describeConcept, fillContractToDoc, loadCandidates } from '../src/mapping/pipeline.js';
import { loadLexicon } from '../src/lexicon/index.js';
import { rootIndex, validateFillContract } from '../src/mapping/fill-contract.js';
import { candidateIndex } from '../src/mapping/sense-selection.js';
import { toSVG, renderDocument, flattenDocument, decodeDocument } from '../src/render/index.js';

const lex = loadLexicon();
const idx = rootIndex(lex);
const candidates = loadCandidates();
const candIdx = candidateIndex(candidates);
const candSensesBySurface = new Map(candidates.entries.map((e) => [e.surface, e.senses]));

// ── mock transport（零网络）：解析提示词中的 id/surface，按策略回 sense_key ──
const parseCase = (prompt) => ({
  id: (prompt.match(/\[([^\]]+)\] 句子：/) || [])[1],
  surface: (prompt.match(/目标词：([^\n]+)/) || [])[1],
});
const reply = (id, sk) => JSON.stringify({ results: [{ id, sense_key: sk }] });
const CORRECT = { 面: 'noodle', 白: 'white' };
const goodMock = async (prompt) => { const { id, surface } = parseCase(prompt); return reply(id, CORRECT[surface] ?? null); };
// 复现实测脆弱性：w 框架正确，t/s 框架对内容词退化为 null。
const fragileMock = async (prompt) => { const { id, surface } = parseCase(prompt); return reply(id, id.startsWith('w') ? (CORRECT[surface] ?? null) : null); };
const verbatimMock = async (prompt) => { const { id, surface } = parseCase(prompt); return reply(id, surface === '面' ? 'measure_word' : null); };
const throwingMock = async () => { throw new Error('mock: connection refused'); };
const invalidMock = async (prompt) => { const { id } = parseCase(prompt); return reply(id, 'not_in_candidates'); };

// A. off 模式＝纯机械基线（阶段1），契约自洽
{
  const r = await mapChinese('他打开了门', { model: 'off' });
  assert(r.validation.valid, 'off 契约须自洽: ' + r.validation.errors.join('|'));
  assert.equal(r.contract.status, 'partial');
  assert.equal(r.modelUsed, false);
  assert.equal(r.fallbackReason, 'off');
  assert.equal(r.semanticApproval, false);
  assert.deepEqual(r.contract.words.map((w) => w.surface), ['他', '打开', '门']);
  assert.deepEqual(r.contract.uncovered.map((u) => u.surface), ['了']);
  assert.equal(r.contract.coverage.ratio, r.contract.coverage.matchedChars / r.contract.coverage.contentChars);
}

// B. deterministic 模式＝零网络 MFS 基线（面→首义 face958，语义未必对，但规范自洽）
{
  const r = await mapChinese('一碗面', { model: 'deterministic' });
  assert(r.validation.valid);
  assert.equal(r.modelUsed, false);
  assert.equal(r.fallbackUsed, true);
  assert.equal(r.contract.words.find((w) => w.surface === '面').root.id, 958);
}

// C. auto + goodMock：模型选义回填，面→noodle359，候选约束通过
{
  const r = await mapChinese('一碗面', { model: 'auto', transport: goodMock });
  assert(r.validation.valid);
  assert.equal(r.modelUsed, true);
  assert.equal(r.fallbackUsed, false);
  assert.equal(r.contract.words.find((w) => w.surface === '面').root.id, 359);
  assert.equal(r.selection.votes, 3);
  // 候选约束独立复核：noodle359 ∈ 面候选
  const v = validateFillContract(r.contract, { ...idx, candidates: candSensesBySurface });
  assert(v.valid, '候选约束须通过: ' + v.errors.join('|'));
}

// D. 防复发守卫：auto + fragileMock（t/s 退化 null），投票＋非null优先须恢复 noodle359
{
  const r = await mapChinese('一碗面', { model: 'auto', transport: fragileMock });
  assert(r.validation.valid);
  assert.equal(r.modelUsed, true);
  const mian = r.contract.words.find((w) => w.surface === '面');
  assert(mian, '脆弱性下 面 须被恢复为概念词，不得退化为 uncovered');
  assert.equal(mian.root.id, 359, '投票须从 id 脆弱性恢复 noodle359');
  assert.deepEqual(r.selection.perTokenVotes[0].slice().sort(), [null, null, 'noodle'].sort());
}

// E. auto + throwingMock：模型不可用→确定性保底，契约仍自洽（可用性不依赖模型在线）
{
  const r = await mapChinese('一碗面', { model: 'auto', transport: throwingMock });
  assert(r.validation.valid);
  assert.equal(r.modelUsed, false);
  assert.equal(r.fallbackUsed, true);
  assert.equal(r.fallbackReason, 'deterministic');
  assert.equal(r.contract.words.find((w) => w.surface === '面').root.id, 958);
}

// F. auto + invalidMock：候选外 sense_key→非法→确定性保底（不静默伪造）
{
  const r = await mapChinese('一碗面', { model: 'auto', transport: invalidMock });
  assert(r.validation.valid);
  assert.equal(r.fallbackReason, 'deterministic');
  assert.equal(r.contract.words.find((w) => w.surface === '面').root.id, 958);
}

// G. verbatim 通道：模型选 measure_word（无概念）→ 面 如实归 uncovered，不就近吞并
{
  const r = await mapChinese('一碗面', { model: 'auto', transport: verbatimMock });
  assert(r.validation.valid);
  assert(!r.contract.words.some((w) => w.surface === '面'), 'verbatim 义不得落为概念词');
  const u = r.contract.uncovered.find((x) => x.surface === '面');
  assert(u, '面 须如实保留为 uncovered');
  assert.equal(u.reason, 'no-concept');
}

// H. 多候选 token：白面（白/面皆候选），逐 token 投票对齐，全部∈候选
{
  const r = await mapChinese('白面', { model: 'auto', transport: goodMock });
  assert(r.validation.valid);
  for (const w of r.contract.words) {
    if (candIdx.has(w.surface)) {
      const legal = new Set(candSensesBySurface.get(w.surface).map((s) => s.concept));
      assert(legal.has(w.root.id), '模型裁决概念须∈候选: ' + w.surface + '→' + w.root.id);
    }
  }
}

// I. 迪文→中文唯一释义（公理①）
{
  const d = describeConcept(3043);
  assert.equal(d.ok, true);
  assert.equal(d.lemma_zh, '面积');
  assert.equal(d.coord, '125:11');
  assert(d.definitions.length >= 1);
  assert.equal(d.semanticApproval, false);
  const d2 = describeConcept(958);
  assert.equal(d2.lemma_zh, '脸');
  assert(d2.definitions.some((x) => x.sense_key === 'face'));
  assert.equal(describeConcept(999999).ok, false);
}

// I2. 合并桩解引用（round266）：问桩 → 落到存活概念并带 resolvedFrom；问存活概念无 resolvedFrom
{
  const ledgerPath = new URL('../data/zh-concept-merged.json', import.meta.url);
  if (fs.existsSync(ledgerPath)) {
    const m = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')).merged[0];
    const stub = describeConcept(m.dropId);
    assert.equal(stub.ok, true, '问桩不得报概念不存在');
    assert.equal(stub.id, m.keepId, '桩描述须落到 keep');
    assert.equal(stub.resolvedFrom, m.dropId, 'resolvedFrom 须回所问桩 id');
    const live = describeConcept(m.keepId);
    assert.equal(live.resolvedFrom, undefined, '存活概念不得带 resolvedFrom');
    assert.equal(live.lemma_zh, stub.lemma_zh, '桩与 keep 描述同义');
  }
}

// J. 契约可渲染（fillContractToDoc → SVG → 多词往返）
{
  const r = await mapChinese('他打开了门', { model: 'off' });
  const doc = fillContractToDoc(r.contract, '迪文填空：他打开了门');
  assert.equal(doc.words.length, 3);
  const svg = toSVG(doc);
  assert(svg.includes('<svg') && svg.length > 0);
  const back = decodeDocument(flattenDocument(renderDocument(doc)));
  assert.equal(back.ok, true, '多词渲染往返须 OK');
}

// K. 空文本拒绝；非字符串拒绝
{
  await assert.rejects(mapChinese('', { model: 'off' }), /非空/);
  await assert.rejects(mapChinese(null, { model: 'off' }), /非空/);
}

// L. 无候选覆盖文本：机械结果即最终，modelUsed=false
{
  const r = await mapChinese('他打开了门', { model: 'auto', transport: goodMock });
  assert(r.validation.valid);
  assert.equal(r.modelUsed, false);
  assert.equal(r.fallbackReason, 'no-candidate-spans');
}

// M. 防复发守卫（第120轮审计·机械保底；第121轮 T27 迁移为合成夹具）：候选全verbatim的surface不得摧毁合法机械概念。
//   原以「折」为真实例（候选 break/bend/fold/discount 全 null 但词库实有1223）。T27 已把 fold 定向校正→1223，
//   真实数据中"候选全verbatim但词库有概念"的 surface 归零（缺陷类已消除）。守卫代码仍为防御纵深，
//   故改用合成夹具重现该场景（深拷贝真实候选表、把折全义强制回 concept=null/verbatim=true），
//   直接考验收卫不变式，不再依赖真实数据是否恰有缺陷（更强）。三模一致：不路由、保留机械1223、校验不误判非法。
{
  assert(idx.byId.get(1223), '审计前提：词库须实有概念1223（折）');
  const synthetic = JSON.parse(JSON.stringify(candidates));
  const zheSyn = synthetic.entries.find((e) => e.surface === '折');
  for (const s of zheSyn.senses) { s.concept = null; s.verbatim = true; }
  assert(zheSyn.senses.every((s) => s.concept === null), '合成夹具：折 候选须全verbatim');
  for (const mode of ['off', 'deterministic', 'auto']) {
    const r = await mapChinese('折', { model: mode, transport: verbatimMock, candidates: synthetic });
    assert(r.validation.valid, '折(合成全verbatim) ' + mode + ' 契约须自洽: ' + r.validation.errors.join('|'));
    const w = r.contract.words.find((x) => x.surface === '折');
    assert(w, '折(合成全verbatim) ' + mode + ' 须保留为概念词，不得被路由摧毁为 uncovered');
    assert.equal(w.root.id, 1223, '折(合成全verbatim) ' + mode + ' 机械概念1223须保留');
    assert.equal(r.modelUsed, false, '折 候选全verbatim，不应路由模型');
  }
}

// M2. T27 正向（第121轮）：真实候选 折/fold→1223 后，折纳入 conceptSurfaces → 模型选 fold 时裁决到候选合法概念1223，
//   规范+候选值域约束通过。与 M 合成守卫互补：M 防"全verbatim摧毁机械概念"，M2 证"有合法候选且模型选对义时正确路由"。
//   注：deterministic MFS 取首义 break(verbatim)→折无概念词，是公理②保底基线既定行为（非语义权威）；off 纯机械仍→1223。
{
  const zheReal = candSensesBySurface.get('折');
  assert(zheReal.some((s) => s.concept === 1223), 'T27：折/fold 真实候选须映射1223');
  const foldMock = async (prompt) => { const { id, surface } = parseCase(prompt); return reply(id, surface === '折' ? 'fold' : null); };
  const r = await mapChinese('折', { model: 'auto', transport: foldMock });
  assert(r.validation.valid, '折(fold选义) 契约须自洽: ' + r.validation.errors.join('|'));
  assert.equal(r.modelUsed, true, '折 有非空候选，应路由模型');
  const w = r.contract.words.find((x) => x.surface === '折');
  assert(w, '折(fold选义) 须为概念词');
  assert.equal(w.root.id, 1223, '折/fold 选义须裁决到候选概念1223');
  const off = await mapChinese('折', { model: 'off' });
  assert.equal(off.contract.words.find((x) => x.surface === '折').root.id, 1223, 'off 纯机械折仍→1223');
}

// N. 概念边界（B2 T38 round134 裁定）：开1001(open)与打开1046(open_x)同义，开1001冗余孤儿（gold/candidate零引用）→demote统一open于打开1046（循干/trunk1142先例）。
//   off纯机械：开 demoted 不再误匹配1001→uncovered（公理②多义须模型消歧，移除错误默认）；模型路径裁决开→候选概念且∈候选值域。
{
  const off = await mapChinese('开', { model: 'off' });
  assert(off.validation.valid);
  assert.equal(off.contract.words.find((w) => w.surface === '开'), undefined, '开1001 demoted 后 off 不再机械匹配开');
  assert(off.contract.uncovered.some((u) => u.surface === '开'), '开 off 如实 uncovered（公理②）');
  const det = await mapChinese('开', { model: 'deterministic' });
  assert(det.validation.valid);
  const kai = det.contract.words.find((w) => w.surface === '开');
  const legal = new Set(candSensesBySurface.get('开').map((s) => s.concept));
  assert(legal.has(kai.root.id), '开 模型裁决概念须∈候选值域');
  assert.equal(kai.root.id, 1046, '开 模型裁决 open 义统一于打开1046（B2裁定）');
}

console.log('端到端模型填空门禁：off/deterministic/auto三模 + 投票防复发守卫 + 模型不可用/非法保底 + verbatim通道 + 多候选对齐 + 机械保底守卫(合成全verbatim折1223不摧毁) + T27正向(折fold选义→1223) + 概念边界路由约束(开) + 迪文→中文释义 + 可渲染往返 + 空文本拒绝；零网络；semanticApproval=false');