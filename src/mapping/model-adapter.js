// 决策10（第113轮自行裁定，方案C）：策略B义项选择的 provider-agnostic 模型适配器。
//
// 选型依据 agentLLM findings（2026-11-16 官方全文核验）：
//   本地 Ollama 优先（语料不出机器、零边际成本、enum 约束解码）+ 远端廉价 API 兜底
//   （百炼 qwen3.8-flash 官方承诺不训练；DeepSeek 2026-11-11 新政策允许去标识化训练→敏感语料避开）
//   + 既有机械校验链（sense-selection.js）+ 确定性离线选择器保底。
//
// 分工（与 sense-selection.js 一致）：本模块只替换"产生 JSON 文本"的环节；
//   解析/查表/打分复用既有链路，候选外 sense_key 标 invalid 不静默伪造；semanticApproval=false。
//   适配器**离线可验收**：transport 可注入（测试用 mock，零网络）；确定性保底不依赖任何模型/key。
//   在线激活只需配置 provider（本地 Ollama 或远端 baseURL+model+env key），不改校验语义。
//
// 语言独立映射硬规则：prompt 保持中文规则，不引入英文中介；当前只做中文。
import {
  buildSenseSelectionPrompt, parseSenseSelectionResponse,
  senseSelectionPredictions, candidateIndex,
} from './sense-selection.js';
import { scoreSenseLevel } from './sense-gold.js';

/**
 * 构建批次 JSON Schema：把 sense_key 锁进候选 enum + null（值域硬保证）。
 * 扁平结构（object→results array→object{id,sense_key}），全 required + additionalProperties:false，
 * 兼容 OpenAI strict 与 llama.cpp GBNF；不混用 anyOf/oneOf（llama.cpp #7703）、不用嵌套 $ref（#8073）。
 * enum 取批次内所有候选 sense_key 的并集 + null（远低于 OpenAI 1000 上限）；
 * 逐用例"只能选本词候选"由机械层 candidateIndex 校验兜底（schema 只做批次值域）。
 */
export function buildSenseSchema(cases, candidates) {
  const idx = candidateIndex(candidates);
  const keys = new Set();
  for (const c of cases) {
    const senses = idx.get(c.surface);
    if (senses) for (const sk of senses.keys()) keys.add(sk);
  }
  const enumVals = [...keys, null];
  return {
    type: 'object',
    properties: {
      results: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            sense_key: { type: ['string', 'null'], enum: enumVals },
          },
          required: ['id', 'sense_key'],
          additionalProperties: false,
        },
      },
    },
    required: ['results'],
    additionalProperties: false,
  };
}

/**
 * Provider 预设（config-driven）。baseURL 仅对已核验端点给默认值；apiKey 一律从环境变量取，绝不硬编码。
 * schemaMode：strict（服务端 json_schema 硬约束）/ json_object（仅 JSON mode，靠机械层校验）/ ollama_format。
 * 远端 baseURL/模型/价格均为 2026-11-16 快照，接入前以官方文档复核（agentLLM 留痕）。
 */
export const PROVIDER_PRESETS = {
  local: { name: 'local', baseURL: 'http://localhost:11434/v1', model: 'qwen3:8b', schemaMode: 'strict', think: false, apiKeyEnv: null },
  bailian: { name: 'bailian', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3.8-flash', schemaMode: 'strict', think: false, apiKeyEnv: 'DASHSCOPE_API_KEY' },
  kimi: { name: 'kimi', baseURL: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro', schemaMode: 'strict', think: false, apiKeyEnv: 'MOONSHOT_API_KEY' },
  openai: { name: 'openai', baseURL: 'https://api.openai.com/v1', model: 'gpt-6-luna', schemaMode: 'strict', think: false, apiKeyEnv: 'OPENAI_API_KEY' },
  deepseek: { name: 'deepseek', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-flash', schemaMode: 'json_object', think: false, apiKeyEnv: 'DEEPSEEK_API_KEY' },
  glm: { name: 'glm', baseURL: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash', schemaMode: 'json_object', think: false, apiKeyEnv: 'GLM_API_KEY' },
};

/** 解析 provider 配置：合并预设 + 覆盖项；apiKey 从 env 取（不落入返回对象明文，仅 transport 内部用）。 */
export function resolveProvider(spec) {
  const base = typeof spec === 'string' ? PROVIDER_PRESETS[spec] : { ...(PROVIDER_PRESETS[spec?.name] || {}), ...spec };
  if (!base || !base.baseURL || !base.model) throw new RangeError('provider 须含 baseURL 与 model（预设或显式配置）');
  const apiKey = base.apiKeyEnv ? (process.env[base.apiKeyEnv] || null) : null;
  return { ...base, apiKey, hasKey: !!apiKey };
}

/**
 * 确定性离线选择器（保底基线，类比 WSD 的 MFS most-frequent-sense）：
 * 取候选表首个 sense_key（词典序，主导义在前）；无候选→null。不用 gold、不用模型，完全可复现。
 */
export function deterministicSelect(cases, candidates) {
  const idx = candidateIndex(candidates);
  const selections = Object.create(null);
  for (const c of cases) {
    const senses = idx.get(c.surface);
    const first = senses && senses.size > 0 ? senses.keys().next().value : null;
    selections[c.id] = first ?? null;
  }
  return selections;
}

/** DeepSeek 官方坑：偶发非 JSON 时 content 被替换为 U+0020 空格串。显式判空。 */
export function isBlankContent(text) {
  return typeof text !== 'string' || text.trim().length === 0;
}

/**
 * 默认 transport：OpenAI 兼容 chat/completions（Ollama/百炼/Kimi/OpenAI/DeepSeek/GLM 均兼容）。
 * 真实网络调用仅在显式配置 provider 并调用时发生；测试注入 mock transport，零网络。
 */
export async function openAICompatibleTransport(prompt, schema, cfg) {
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
  const responseFormat = cfg.schemaMode === 'json_object'
    ? { type: 'json_object' }
    : { type: 'json_schema', json_schema: { name: 'sense_selection', strict: true, schema } };
  const body = {
    model: cfg.model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0,
    stream: false,
    response_format: responseFormat,
  };
  if (cfg.think === false) body.think = false; // Ollama 原生关思考；兼容层可能忽略，不影响正确性
  const res = await fetch(cfg.baseURL.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(cfg.timeoutMs ?? 60000),
  });
  if (!res.ok) throw new Error('provider HTTP ' + res.status);
  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (isBlankContent(content)) throw new Error('provider 返回空内容（DeepSeek 空格坑或拒绝）');
  return content;
}

/**
 * 编排：按 provider 顺序尝试 → 机械校验 → 非法重试1次 → 换 provider → 确定性保底。
 * @param {Array<{id,surface,sentence}>} cases
 * @param {object} candidates
 * @param {object} opts {providers:[spec...], transport?, maxRetries=1, maxInvalidRate=0, feedback?}
 * @returns {{predictions, selections, audit, semanticApproval:false}}
 */
export async function selectSenses(cases, candidates, opts = {}) {
  const transport = opts.transport || openAICompatibleTransport;
  const maxRetries = opts.maxRetries ?? 1;
  const maxInvalidRate = opts.maxInvalidRate ?? 0;
  const providers = (opts.providers || ['local']).map(resolveProvider);
  const schema = buildSenseSchema(cases, candidates);
  const basePrompt = buildSenseSelectionPrompt(cases, candidates);
  const attempts = [];

  const tryProvider = async (cfg, prompt) => {
    const raw = await transport(prompt, schema, cfg);
    const parsed = parseSenseSelectionResponse(raw);
    if (!parsed.ok) return { ok: false, reason: parsed.error, raw };
    const preds = senseSelectionPredictions(cases, parsed.selections, candidates);
    const invalid = cases.filter((c) => preds[c.id].invalid).length;
    const invalidRate = cases.length === 0 ? 0 : invalid / cases.length;
    if (invalidRate > maxInvalidRate) return { ok: false, reason: 'invalid率 ' + invalidRate.toFixed(3), raw, preds, invalidRate };
    return { ok: true, preds, selections: parsed.selections, invalidRate };
  };

  for (const cfg of providers) {
    let prompt = basePrompt;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const r = await tryProvider(cfg, prompt);
        attempts.push({ provider: cfg.name, model: cfg.model, schemaMode: cfg.schemaMode, attempt, ok: r.ok, reason: r.reason || null, invalidRate: r.invalidRate ?? null });
        if (r.ok) {
          return { predictions: r.preds, selections: r.selections, semanticApproval: false,
            audit: { provider: cfg.name, model: cfg.model, schemaMode: cfg.schemaMode, fallback: null, retries: attempt, invalidRate: r.invalidRate, attempts } };
        }
        prompt = basePrompt + '\n\n[反馈] 上次输出非法（' + r.reason + '）。请严格只输出 {"results":[{"id","sense_key"}]}，sense_key 只能取候选值或 null。';
      } catch (e) {
        attempts.push({ provider: cfg.name, model: cfg.model, schemaMode: cfg.schemaMode, attempt, ok: false, reason: String(e.message || e) });
        prompt = basePrompt;
      }
    }
  }
  // 确定性保底（离线、零模型、零 key）
  const selections = deterministicSelect(cases, candidates);
  const predictions = senseSelectionPredictions(cases, selections, candidates);
  return { predictions, selections, semanticApproval: false,
    audit: { provider: null, model: null, schemaMode: null, fallback: 'deterministic', retries: 0, invalidRate: 0, attempts } };
}

/** 适配器评测：selectSenses → 义项级 sense_key 命中率 + 概念级 scoreSenseLevel（复用既有口径）。 */
export async function evaluateAdapter(cases, candidates, gold, opts = {}) {
  const { predictions, audit } = await selectSenses(cases, candidates, opts);
  const goldById = new Map(gold.entries.map((e) => [e.id, e]));
  let skCorrect = 0, skTotal = 0, invalid = 0;
  for (const c of cases) {
    const g = goldById.get(c.id);
    if (!g) continue;
    skTotal += 1;
    if (predictions[c.id].sense_key === g.sense_key) skCorrect += 1;
    if (predictions[c.id].invalid) invalid += 1;
  }
  return {
    senseKeyAccuracy: skTotal === 0 ? 0 : Number((skCorrect / skTotal).toFixed(4)),
    senseKeyCorrect: skCorrect, senseKeyTotal: skTotal, invalidSelections: invalid,
    conceptScore: scoreSenseLevel(gold, predictions),
    audit, semanticApproval: false,
  };
}