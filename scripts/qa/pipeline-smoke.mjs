// 第120轮：端到端模型填空编排器**本地真实模型** smoke（非回归门禁，需 Ollama 在跑）。
// 用本地 qwen3:8b（语料不出机器、零 key、零网络出境）跑 mapChinese 全链路：
//   机械候选→模型选义(自一致性投票)→span回填→§5契约→规范校验→可渲染。
// 记录：连通性 / 延迟 / 投票分布 / 回填概念 / verbatim / 三态 / 规范校验 / 与确定性基线对照。
// 诚实边界：small-n smoke（机制连通性 + id脆弱性投票缓解证据），**不是** gold 基准准确率；
//   迪文中文义项全量准确率属未知，须 D6 满量 gold 实测；8B 模型 WSD 仍有限。semanticApproval=false。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { mapChinese, describeConcept, fillContractToDoc } from '../../src/mapping/pipeline.js';
import { toSVG } from '../../src/render/index.js';

const here = (f) => new URL(f, import.meta.url);

const SENTENCES = [
  '一碗面', '面对面', '面条很好吃', '一面鼓', '白雪皑皑',
  '他打开了门', '面积', '注水', '这本书很厚', '他跑得快',
  '折', '打折',
];

async function main() {
  const N = Number(process.argv[2] || SENTENCES.length);
  const sentences = SENTENCES.slice(0, N);
  const rows = [];
  for (const s of sentences) {
    const t0 = Date.now();
    let auto, error = null;
    try { auto = await mapChinese(s, { model: 'auto' }); } catch (e) { error = String(e.message || e); }
    const latencyMs = Date.now() - t0;
    const det = await mapChinese(s, { model: 'deterministic' });
    const row = { sentence: s, latencyMs, error };
    if (auto) {
      let svgBytes = 0;
      try { svgBytes = toSVG(fillContractToDoc(auto.contract, '迪文填空：' + s)).length; } catch (e) { svgBytes = -1; }
      row.auto = {
        status: auto.contract.status, modelUsed: auto.modelUsed, fallbackReason: auto.fallbackReason,
        valid: auto.validation.valid, votes: auto.selection?.perTokenVotes ?? null,
        words: auto.contract.words.map((w) => ({ surface: w.surface, id: w.root.id, lemma: w.root.lemma_zh })),
        uncovered: auto.contract.uncovered.map((u) => u.surface),
        coverage: auto.contract.coverage.ratio, svgBytes,
      };
    }
    row.deterministic = {
      status: det.contract.status,
      words: det.contract.words.map((w) => ({ surface: w.surface, id: w.root.id, lemma: w.root.lemma_zh })),
      uncovered: det.contract.uncovered.map((u) => u.surface),
    };
    rows.push(row);
    console.log('[' + s + '] auto=' + (auto ? auto.contract.status + '/model=' + auto.modelUsed + '/valid=' + auto.validation.valid : 'ERR') + ' det=' + det.contract.status + ' ' + latencyMs + 'ms');
  }
  const conceptCheck = describeConcept(3043);
  const out = {
    semanticApproval: false,
    role: '第120轮 端到端编排器本地真实模型 smoke（机制连通性 + 投票缓解，非 gold 基准）',
    provider: 'local', model: 'qwen3:8b', baseURL: 'http://localhost:11434/v1',
    sampleSize: sentences.length,
    note: 'small-n smoke；全量准确率未知须 D6 满量 gold；8B WSD 有限；id-token 解码脆弱性由自一致性投票+非null优先缓解；候选全verbatim的surface(折/注水)机械保底不路由，保留合法机械概念(折1223)；零网络出境（localhost）。',
    diwenToChinese: { id: 3043, ok: conceptCheck.ok, lemma_zh: conceptCheck.lemma_zh, definitions: conceptCheck.definitions.length },
    rows,
  };
  const outDir = here('../../tmp/research-20261117/round120-usability/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('pipeline-smoke.json', outDir), JSON.stringify(out, null, 2) + '\n', 'utf8');
  const okCount = rows.filter((r) => r.auto && r.auto.valid).length;
  console.log(JSON.stringify({ sampleSize: sentences.length, validContracts: okCount, modelUsedCount: rows.filter((r) => r.auto?.modelUsed).length, diwenToChinese: out.diwenToChinese }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();