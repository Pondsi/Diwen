// patch-dsh.mjs — 把 AI↔AI 线格式工具与强制指令注入 dsh-diwen/index.js
import fs from 'node:fs';
const P = 'C:/Users/p/.openclaw/workspace-cloud/tmp/dsh-diwen/index.js';
let s = fs.readFileSync(P, 'utf8');

const instrAnchor = '每步输入与工具结果已附迪文坐标投影，请据此对齐语义，避免自然语歧义。';
if (!s.includes(instrAnchor)) { console.log('未找到指令锚点'); process.exit(1); }
s = s.replace(instrAnchor, instrAnchor +
  "' +\n  '与子代理／其他 agent 交换消息时，正文须先用 diwen_pack 编码为迪文线格式（surface→坐标），接收方用 diwen_unpack 还原；' +\n  '多 agent 编排、批处理与一切机械化的无需人参与环节，一律走迪文线格式，避免自然语歧义与跨模型漂移。");

const toolAnchor = '  // 可选：宿主提供 skills 服务时注册运行时 skill';
if (!s.includes(toolAnchor)) { console.log('未找到工具锚点'); process.exit(1); }
const tools = `  ctx.tools.register(defineTool({
    name: 'diwen_pack',
    description: '把中文正文编码为迪文线格式（AI↔AI 通讯用：本体↔子代理、多 agent 编排、机械化批处理）。返回 {v:1,pairs:[[surface,coord|!verbatim]...]}，可经 diwen_unpack 还原。无对应概念者以 !verbatim 如实保留（公理④，不伪造）。',
    parameters: { text: { type: 'string', required: true, description: '待编码的中文正文' } },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => [{ type: 'text', text: 'diwen 线格式: ' + (v && v.wire ? v.wire : '') }],
    },
    async execute(args) {
      try {
        const r = await diwen.mapChinese(String(args.text || '').slice(0, 4000), { model: 'deterministic' })
        const pairs = (r.contract.words || []).map((w) => [w.surface, (w.slots && w.slots.S3a != null ? w.slots.S3a + ':' + w.slots.S3b : '!verbatim')])
        return lossless({ ok: true, wire: JSON.stringify({ v: 1, pairs }), n: pairs.length, semanticApproval: false })
      } catch (e) { return lossless({ ok: false, error: String((e && e.message) || e) }) }
    },
  }))
  ctx.tools.register(defineTool({
    name: 'diwen_unpack',
    description: '把 diwen_pack 的线格式还原为中文正文（坐标→lemma_zh，!verbatim 原样保留）。供接收方 agent 解码，保证跨 agent 语义一致。',
    parameters: { wire: { type: 'string', required: true, description: 'diwen_pack 返回的 wire 字符串' } },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => [{ type: 'text', text: '还原中文: ' + (v && v.text ? v.text : '') }],
    },
    async execute(args) {
      try {
        const o = JSON.parse(String(args.wire || ''))
        const parts = (o.pairs || []).map(([surface, coord]) => (coord === '!verbatim' ? surface : (surface || coord)))
        return lossless({ ok: true, text: parts.join(''), semanticApproval: false })
      } catch (e) { return lossless({ ok: false, error: String((e && e.message) || e) }) }
    },
  }))

`;
s = s.replace(toolAnchor, tools + toolAnchor);
fs.writeFileSync(P, s);
console.log('已注入：指令 + diwen_pack/diwen_unpack；文件大小', s.length);
