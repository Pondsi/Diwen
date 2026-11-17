// 决策10（第113轮）适配器**本地真实模型** smoke 验证（非回归门禁，需 Ollama 在跑）。
// 用本地 qwen3:8b（已 pull，语料不出机器、零 key）跑一小批分层样本，记录：
//   JSON 合法率 / sense_key 候选命中率 / invalid 率 / null 行为 / 保底触发 / 延迟。
// 诚实边界：这是 small-n smoke（机制连通性证据），**不是** gold 基准准确率；
//   迪文中文义项表（含 null/verbatim）无公开基准，全量准确率属未知，须 D6 满量 gold 实测。
//   semanticApproval=false；不冒充人工批准。零网络出境（仅 localhost）。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { selectSenses, PROVIDER_PRESETS } from '../../src/mapping/model-adapter.js';

const here = (f) => new URL(f, import.meta.url);

async function main() {
  const lex = loadLexicon();
  const candidates = JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  const { gold } = buildSenseGoldDraft({ lex });
  // 分层抽样：跨词形均匀取，含映射与 verbatim 义项（null 陷阱由 gold sense_key 体现）。
  const N = Number(process.argv[2] || 24);
  const step = Math.max(1, Math.floor(gold.entries.length / N));
  const sampled = [];
  for (let i = 0; i < gold.entries.length && sampled.length < N; i += step) sampled.push(gold.entries[i]);
  const cases = sampled.map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
  const goldById = new Map(gold.entries.map((e) => [e.id, e]));

  const provider = process.argv[3] || 'local';
  const model = process.argv[4] || PROVIDER_PRESETS.local.model;
  const cfg = { name: provider, model, baseURL: PROVIDER_PRESETS[provider]?.baseURL || PROVIDER_PRESETS.local.baseURL, schemaMode: 'strict', think: false };

  const t0 = Date.now();
  let result, error = null;
  try {
    result = await selectSenses(cases, candidates, { providers: [cfg], maxRetries: 1, transport: undefined });
  } catch (e) { error = String(e.message || e); }
  const latencyMs = Date.now() - t0;

  const out = {
    semanticApproval: false, role: '决策10 本地模型 smoke（机制连通性，非 gold 基准）',
    provider: cfg.name, model: cfg.model, baseURL: cfg.baseURL, sampleSize: cases.length,
    latencyMs, error,
    note: 'small-n smoke；迪文中文义项表全量准确率未知，须满量 gold（D6）实测；零网络出境（localhost）。',
  };
  if (result) {
    let skCorrect = 0, invalid = 0, nullCount = 0, verbatimGold = 0, nullOnVerbatim = 0;
    for (const c of cases) {
      const p = result.predictions[c.id];
      const g = goldById.get(c.id);
      if (p.sense_key === g.sense_key) skCorrect += 1;
      if (p.invalid) invalid += 1;
      if (p.sense_key === null) nullCount += 1;
      if (g.verbatim) { verbatimGold += 1; if (p.verbatim) nullOnVerbatim += 1; }
    }
    out.audit = result.audit;
    out.metrics = {
      senseKeyAccuracy: Number((skCorrect / cases.length).toFixed(4)),
      senseKeyCorrect: skCorrect, invalidSelections: invalid,
      nullSelections: nullCount, verbatimGoldCases: verbatimGold, verbatimCorrectlyVerbatim: nullOnVerbatim,
      fallbackUsed: result.audit.fallback,
    };
    out.perCase = cases.map((c) => ({ id: c.id, surface: c.surface, gold: goldById.get(c.id).sense_key, pred: result.predictions[c.id].sense_key, invalid: !!result.predictions[c.id].invalid }));
  }
  const outDir = here('../../tmp/research-20261117/round113-decisions/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('model-adapter-smoke.json', outDir), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ provider: out.provider, model: out.model, sampleSize: out.sampleSize, latencyMs, error, metrics: out.metrics || null, fallback: out.audit?.fallback || null }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();