// response-schema.mjs —— 由 scripts/gen-response-schema.mjs 生成，请勿手改。
// 重新生成：node scripts/gen-response-schema.mjs
// 字段说明的唯一来源是 src/api-spec.mjs 的 RESPONSE_FIELDS；类型由 28 份形状快照反向核对。
export const RESPONSE_SCHEMA = {
  "service": "diwen-char-service",
  "note": "字段类型是手写声明，由 tests/api-snapshot.mjs 的形状快照反向核对；缺说明或类型不符会让生成脚本直接失败。",
  "endpoints": [
    {
      "method": "GET",
      "path": "/",
      "summary": "接口说明（纯文本）",
      "params": [],
      "snapshots": []
    },
    {
      "method": "GET",
      "path": "/health",
      "summary": "健康检查 + 数据版本",
      "params": [],
      "snapshots": [
        "health-index-built",
        "health"
      ]
    },
    {
      "method": "GET",
      "path": "/schema",
      "summary": "机器可读的契约自述",
      "params": [],
      "snapshots": [
        "schema"
      ]
    },
    {
      "method": "GET",
      "path": "/merkle",
      "summary": "Merkle 根与工件可用性",
      "params": [],
      "snapshots": [
        "merkle"
      ]
    },
    {
      "method": "GET",
      "path": "/receipt/{概念ID}",
      "summary": "单概念包含证明（哈希链收据）",
      "params": [
        {
          "name": "概念ID",
          "in": "path",
          "type": "string",
          "required": true,
          "description": "十进制概念 ID；非数字返回 400，越界返回 404。"
        }
      ],
      "snapshots": [
        "receipt"
      ]
    },
    {
      "method": "GET",
      "path": "/stats",
      "summary": "覆盖率与统计口径",
      "params": [],
      "snapshots": [
        "stats"
      ]
    },
    {
      "method": "GET",
      "path": "/char/{汉字}",
      "summary": "单字档案",
      "params": [
        {
          "name": "汉字",
          "in": "path",
          "type": "string",
          "required": true,
          "description": "单个汉字，多字返回 400。"
        }
      ],
      "snapshots": [
        "char-full",
        "char-gap",
        "char-normal",
        "err-multi-char",
        "err-not-in-base"
      ]
    },
    {
      "method": "GET",
      "path": "/find",
      "summary": "按轴检索（含按轴聚合）",
      "params": [
        {
          "name": "class",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "义类；逗号分隔多个即「或」（如 自然·水火,植物）"
        },
        {
          "name": "radical",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "康熙部首字；逗号分隔多个即「或」"
        },
        {
          "name": "phonetic",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "声旁候选字；逗号分隔多个即「或」"
        },
        {
          "name": "from",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "构形描述里的形旁字；逗号分隔多个即「或」"
        },
        {
          "name": "liushu",
          "in": "query",
          "type": "enum",
          "required": false,
          "description": "六书类型；逗号分隔多个即「或」",
          "enum": [
            "形声",
            "会意",
            "象形",
            "指事",
            "转注",
            "假借"
          ]
        },
        {
          "name": "liushuSource",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "六书判定的来源层（如 structural-rule-v3 / shuowen-marker），与 CLI 的 --liushu-source 同义"
        },
        {
          "name": "gap",
          "in": "query",
          "type": "bool",
          "required": false,
          "description": "只取义阙字（康熙与韵书均只注音）"
        },
        {
          "name": "meaning",
          "in": "query",
          "type": "bool",
          "required": false,
          "description": "只取有释义的字"
        },
        {
          "name": "scope",
          "in": "query",
          "type": "enum",
          "required": false,
          "description": "限定主表 / 扩展档，默认 all",
          "enum": [
            "main",
            "ext",
            "all"
          ]
        },
        {
          "name": "sort",
          "in": "query",
          "type": "enum",
          "required": false,
          "description": "排序键：笔画升序（默认）/ 字序 / 码位 / 有义优先",
          "enum": [
            "strokes",
            "char",
            "cp",
            "meaning-first"
          ]
        },
        {
          "name": "fields",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "行投影：逗号分隔的行键（如 char,pinyin,meaning），只回这些键且按给定顺序；仅限 format=json"
        },
        {
          "name": "columns",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "导出列裁剪：逗号分隔的列名（FIND_COLUMNS 的 key，如 char,class,meaning），表头与数据列同步收窄；仅限导出格式"
        },
        {
          "name": "after",
          "in": "query",
          "type": "string",
          "required": false,
          "description": "排序键游标：传上一页的 nextCursor，从该键之后继续；与 offset 互斥"
        },
        {
          "name": "limit",
          "in": "query",
          "type": "int",
          "required": false,
          "description": "每页条数，默认 50，上限 500（超出被夹紧）"
        },
        {
          "name": "offset",
          "in": "query",
          "type": "int",
          "required": false,
          "description": "游标位置，配合 nextOffset 翻页"
        },
        {
          "name": "format",
          "in": "query",
          "type": "enum",
          "required": false,
          "description": "返回格式，非 json 时改为附件下载",
          "enum": [
            "json",
            "tsv",
            "csv",
            "jsonl"
          ]
        },
        {
          "name": "groupBy",
          "in": "query",
          "type": "enum",
          "required": false,
          "description": "改为按该轴聚合：只回分组计数，不回行",
          "enum": [
            "class",
            "radical",
            "phonetic",
            "compositionFrom",
            "liushu",
            "liushuSource",
            "scope",
            "gap"
          ]
        },
        {
          "name": "sample",
          "in": "query",
          "type": "int",
          "required": false,
          "description": "聚合时每组带几个例字，默认 0（不带），上限 10"
        },
        {
          "name": "pretty",
          "in": "query",
          "type": "bool",
          "required": false,
          "description": "JSON 缩进输出。默认 0（紧凑）；传 1 得两空格缩进版，便于人读"
        }
      ],
      "snapshots": [
        "err-bad-fields",
        "err-bad-format",
        "err-bad-group-by",
        "err-bad-sort",
        "err-no-filter",
        "find-csv",
        "find-cursor",
        "find-gap-ext",
        "find-group-by",
        "find-group-sample",
        "find-json",
        "find-liushu-source",
        "find-multi-value",
        "find-projected",
        "find-row-full",
        "find-sorted"
      ]
    }
  ],
  "fields": [
    {
      "path": "available",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "该接口可接受的取值/参数清单，便于调用方自纠"
    },
    {
      "path": "cache",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "进程内 LRU 的实时计数"
    },
    {
      "path": "cache.bytes",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "当前缓存占用字节"
    },
    {
      "path": "cache.entries",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "当前缓存条目数"
    },
    {
      "path": "cache.evictions",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "累计淘汰次数"
    },
    {
      "path": "cache.hitRate",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "命中率（0–1）"
    },
    {
      "path": "cache.hits",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "累计命中次数"
    },
    {
      "path": "cache.maxBytes",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "字节上限"
    },
    {
      "path": "cache.maxEntries",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "条目上限"
    },
    {
      "path": "cache.misses",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "累计回源次数"
    },
    {
      "path": "char",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "该字的字符本身"
    },
    {
      "path": "charMeanings",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "释义表规模（主表 + 扩展档）"
    },
    {
      "path": "chars",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "命中的字档案（slim 视图，列定义与 CLI 导出共用）"
    },
    {
      "path": "chars[].char",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "单字"
    },
    {
      "path": "chars[].composition",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "构形描述"
    },
    {
      "path": "chars[].composition.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "描述的置信档"
    },
    {
      "path": "chars[].composition.measuredAccuracy",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "该置信档的实测准确率"
    },
    {
      "path": "chars[].composition.phonetic",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "描述里用到的声旁字"
    },
    {
      "path": "chars[].composition.radical",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "描述里用到的形旁字"
    },
    {
      "path": "chars[].composition.text",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "构形描述正文，如「从丨，人声」"
    },
    {
      "path": "chars[].cp",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "码位"
    },
    {
      "path": "chars[].gap",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "是否义阙"
    },
    {
      "path": "chars[].hanyuDazidianRef",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "汉语大字典页码"
    },
    {
      "path": "chars[].ids",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "IDS 构形分解"
    },
    {
      "path": "chars[].ids.components",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "构件字符列表"
    },
    {
      "path": "chars[].ids.primary",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "IDS 主分解式"
    },
    {
      "path": "chars[].ids.radicalInComponents",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "部首是否出现在构件里（义类证据）"
    },
    {
      "path": "chars[].ids.structure",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "结构描述（IDS 主分解式已含结构时可能为 null）"
    },
    {
      "path": "chars[].kangxiRef",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "康熙字典卷次·部首"
    },
    {
      "path": "chars[].liushu",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "六书判定（结构规则层）"
    },
    {
      "path": "chars[].liushu.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "置信档"
    },
    {
      "path": "chars[].liushu.measuredAccuracy",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "该来源层的实测准确率"
    },
    {
      "path": "chars[].liushu.reason",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "判定理由"
    },
    {
      "path": "chars[].liushu.source",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "structural-rule-v3",
        "shuowen-marker"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "判定来源层"
    },
    {
      "path": "chars[].liushu.type",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "形声",
        "会意",
        "象形",
        "指事",
        "转注",
        "假借"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "六书类型"
    },
    {
      "path": "chars[].liushuFinal",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "六书定论（两轨冲突消解后）"
    },
    {
      "path": "chars[].liushuFinal.from",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "structural",
        "composition",
        "shuowen"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "定论采纳自哪条轨道：结构规则 / 构形描述 / 说文直读"
    },
    {
      "path": "chars[].liushuFinal.type",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "形声",
        "会意",
        "象形",
        "指事",
        "转注",
        "假借"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "消解后的六书类型"
    },
    {
      "path": "chars[].meaning",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "释义；义阙字恒为 null"
    },
    {
      "path": "chars[].meaningSource",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "释义来源层"
    },
    {
      "path": "chars[].phoneticCandidate",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "声旁候选"
    },
    {
      "path": "chars[].phoneticCandidate.char",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "声旁候选字"
    },
    {
      "path": "chars[].phoneticCandidate.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "置信档"
    },
    {
      "path": "chars[].phoneticCandidate.measuredPrecision",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "该方法的实测精确率"
    },
    {
      "path": "chars[].phoneticCandidate.method",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "phonetic-series",
        "pinyin-identical",
        "series+pinyin"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "推断方法：声旁系列 / 同音 / 两者结合"
    },
    {
      "path": "chars[].pinyin",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "拼音"
    },
    {
      "path": "chars[].radical",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "部首"
    },
    {
      "path": "chars[].semanticClass",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "语义锚点（部首义类）"
    },
    {
      "path": "chars[].semanticClass.class",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "义类名（17 类之一）"
    },
    {
      "path": "chars[].semanticClass.radical",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "推出该义类的部首"
    },
    {
      "path": "chars[].semanticClass.radicalMeaning",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "部首义的原文"
    },
    {
      "path": "chars[].semanticClass.radicalSource",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "部首义的出处"
    },
    {
      "path": "chars[].strokes",
      "type": "number",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "笔画数（排序键）"
    },
    {
      "path": "composition",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "构形描述（从 X，Y声），带实测准确率"
    },
    {
      "path": "composition.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "描述的置信档"
    },
    {
      "path": "composition.measuredAccuracy",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "该置信档的实测准确率"
    },
    {
      "path": "composition.phonetic",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "描述里用到的声旁字"
    },
    {
      "path": "composition.radical",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "描述里用到的形旁字"
    },
    {
      "path": "composition.text",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "构形描述正文，如「从丨，人声」"
    },
    {
      "path": "conceptId",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "概念 ID（/receipt/{id}）"
    },
    {
      "path": "conformance",
      "type": "object",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "一致性向量（带硬失败；不是分数）"
    },
    {
      "path": "conformance.allHardPass",
      "type": "boolean",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "全部硬检查通过（任一 false 即 false）"
    },
    {
      "path": "conformance.checks",
      "type": "array",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "硬检查列表"
    },
    {
      "path": "conformance.checks[].detail",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "判据说明"
    },
    {
      "path": "conformance.checks[].id",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "硬检查标识"
    },
    {
      "path": "conformance.checks[].ok",
      "type": "boolean",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "该项是否通过"
    },
    {
      "path": "conformance.informational",
      "type": "array",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "参考量（不参与硬判定，禁止用于补偿）"
    },
    {
      "path": "conformance.informational[].detail",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "参考量说明"
    },
    {
      "path": "conformance.informational[].id",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "参考量标识"
    },
    {
      "path": "conformance.informational[].ok",
      "type": "boolean",
      "since": "1.6.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/stats"
      ],
      "description": "参考量状态（部分条目无此键）"
    },
    {
      "path": "conformance.informational[].value",
      "type": "number",
      "since": "1.6.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/stats"
      ],
      "description": "参考量取值（部分条目无此键）"
    },
    {
      "path": "conformance.note",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/stats"
      ],
      "description": "口径说明：硬失败不可被软指标补偿"
    },
    {
      "path": "cp",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "码位，形如 U+6C34"
    },
    {
      "path": "dataQuality",
      "type": "object",
      "since": "1.5.0",
      "usedIn": [
        "/stats"
      ],
      "description": "数据质量披露（诚实口径的对外可查面，恒随数据实测计算）"
    },
    {
      "path": "dataQuality.unihanKdefOnGaps",
      "type": "object",
      "since": "1.5.0",
      "usedIn": [
        "/stats"
      ],
      "description": "Unihan kDefinition 英文注对义阙字的覆盖披露"
    },
    {
      "path": "dataQuality.unihanKdefOnGaps.covered",
      "type": "number",
      "since": "1.5.0",
      "usedIn": [
        "/stats"
      ],
      "description": "义阙字中带 kDefinition 英文注的字数"
    },
    {
      "path": "dataQuality.unihanKdefOnGaps.note",
      "type": "string",
      "since": "1.5.0",
      "usedIn": [
        "/stats"
      ],
      "description": "口径说明：英文注不是中文辞书释义，不计入释义覆盖率（缺证据状态披露）"
    },
    {
      "path": "dataQuality.unihanKdefOnGaps.total",
      "type": "number",
      "since": "1.5.0",
      "usedIn": [
        "/stats"
      ],
      "description": "义阙字总数（义阙判据 = isGapSource，全仓库单源）"
    },
    {
      "path": "endpoints",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "端点清单"
    },
    {
      "path": "endpoints[].method",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "GET"
      ],
      "usedIn": [
        "/schema"
      ],
      "description": "HTTP 方法（本服务只提供读接口）"
    },
    {
      "path": "endpoints[].params",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "该端点的参数清单"
    },
    {
      "path": "endpoints[].path",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "路径模板，{汉字} 表示占位"
    },
    {
      "path": "endpoints[].snapshots",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "覆盖该端点的形状快照 id"
    },
    {
      "path": "endpoints[].summary",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "一句话说明"
    },
    {
      "path": "error",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}",
        "/find"
      ],
      "description": "错误说明；只在 4xx 响应里出现"
    },
    {
      "path": "exportColumns",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "「行键 → 导出列」换算表：/find 的 fields= 用 JSON 行键，columns= 用导出列名（可能取嵌套值，如 class ← semanticClass.class）。想要「JSON 里要 meaning、semanticClass，导出对应 meaning、class 两列」的客户端查这里换算，不用猜嵌套路径"
    },
    {
      "path": "exportColumns.columns",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "导出列清单（顺序即导出表头列序，与 columns= 的可用取值一致）"
    },
    {
      "path": "exportColumns.columns[].from",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "该列的取值来源：JSON 行里的点路径（如 semanticClass.class）"
    },
    {
      "path": "exportColumns.columns[].key",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "导出列名（columns= 参数的取值）"
    },
    {
      "path": "exportColumns.columns[].label",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "导出表头的中文列名"
    },
    {
      "path": "exportColumns.note",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "换算说明"
    },
    {
      "path": "exportColumns.rowToColumns",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "反向映射：每个 JSON 行键（fields= 的取值）对应哪些导出列；空数组表示该行键没有导出列"
    },
    {
      "path": "exportColumns.rowToColumns[].columns",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "该行键对应的导出列名列表（可能多个，如 liushu → liushuClass,liushuSource）"
    },
    {
      "path": "exportColumns.rowToColumns[].rowKey",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "JSON 行键（fields= 参数的取值）"
    },
    {
      "path": "extension",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "扩展档口径（扩B 及以后），与主表分开报，不合并"
    },
    {
      "path": "extension.compositions",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "构形描述的覆盖与置信分布"
    },
    {
      "path": "extension.compositions.coverage",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "构形描述覆盖率（0–1）"
    },
    {
      "path": "extension.compositions.high",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "高置信构形描述条数"
    },
    {
      "path": "extension.compositions.medium",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "中置信构形描述条数"
    },
    {
      "path": "extension.compositions.noCandidate",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "无候选构件的字数"
    },
    {
      "path": "extension.compositions.skippedLowConfidence",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "因低置信被跳过的字数"
    },
    {
      "path": "extension.compositions.skippedPhoneticIsRadical",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "声旁即部首而被跳过的字数"
    },
    {
      "path": "extension.compositions.total",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "参与构形描述统计的字数"
    },
    {
      "path": "extension.coverageByMeaning",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "该范围内有释义的比例（0–1）"
    },
    {
      "path": "extension.liushu",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "六书判定的两轨对照"
    },
    {
      "path": "extension.liushu.agreed",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "两轨一致的六书判定数"
    },
    {
      "path": "extension.liushu.conflicts",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "两轨冲突数（冲突时以 liushuFinal 为准）"
    },
    {
      "path": "extension.liushu.resolvedFrom",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突消解时各轨道被采纳的次数"
    },
    {
      "path": "extension.liushu.resolvedFrom.composition",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「构形描述」的次数"
    },
    {
      "path": "extension.liushu.resolvedFrom.shuowen",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「说文直读」的次数"
    },
    {
      "path": "extension.liushu.resolvedFrom.structural",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「结构规则」的次数"
    },
    {
      "path": "extension.semanticAnchor",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "语义锚点（释义 ∪ 部首义类）的覆盖统计"
    },
    {
      "path": "extension.semanticAnchor.anchorRate",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "语义锚点覆盖率（释义 ∪ 部首义类）"
    },
    {
      "path": "extension.semanticAnchor.anchored",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "有锚点的字数"
    },
    {
      "path": "extension.semanticAnchor.noRadical",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "既无释义也无部首义类的字数"
    },
    {
      "path": "extension.semanticAnchor.withClass",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "有义类的字数"
    },
    {
      "path": "extension.total",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "该范围内的字数"
    },
    {
      "path": "fields",
      "type": "array",
      "since": "1.3.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/find",
        "/schema"
      ],
      "description": "在 /find 是本次投影请求的行键（给了 fields 参数才出现，顺序即响应里的键顺序）；在 /schema 是响应字段表（每项含 path/type/since/usedIn/description）"
    },
    {
      "path": "fields[].description",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "字段含义"
    },
    {
      "path": "fields[].enum",
      "type": "array",
      "since": "1.0.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/schema"
      ],
      "description": "闭集取值（只有枚举字段才出现这个键）"
    },
    {
      "path": "fields[].mayBeAbsent",
      "type": "boolean",
      "since": "1.0.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/schema"
      ],
      "description": "该键在某些响应里可能整个不出现（与「出现但为 null」是两件事）"
    },
    {
      "path": "fields[].mayBeArray",
      "type": "boolean",
      "since": "1.0.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/schema"
      ],
      "description": "该字段单值是字符串、多值（同轴「或」）时是数组"
    },
    {
      "path": "fields[].nullable",
      "type": "boolean",
      "since": "1.0.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/schema"
      ],
      "description": "该字段可能为 null（只有可空字段才出现这个键）"
    },
    {
      "path": "fields[].path",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "字段路径，嵌套用点号，数组用 []"
    },
    {
      "path": "fields[].since",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "该字段首次出现在哪个 schemaVersion（1.0.0 表示初版即有，含未单列的历史字段）"
    },
    {
      "path": "fields[].type",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "声明类型（null 不混在这里，见 nullable）"
    },
    {
      "path": "fields[].usedIn",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/schema"
      ],
      "description": "实测快照观测到该字段的端点路径模板清单（与 endpoints[].path 同键，可直接联查）；是下界——未被快照覆盖的端点也可能返回该字段。空数组表示只出现在无法归属端点的响应里（如未知路径的 404 体）。客户端可按它把平铺字段表分组到各端点"
    },
    {
      "path": "filters",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "服务端实际生效的筛选条件（规范化之后）"
    },
    {
      "path": "filters.class",
      "type": "string",
      "since": "1.0.0",
      "mayBeArray": true,
      "usedIn": [
        "/find"
      ],
      "description": "按义类筛选；多值时是数组（同轴「或」）"
    },
    {
      "path": "filters.gap",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "只看义阙字"
    },
    {
      "path": "filters.liushuSource",
      "type": "string",
      "since": "1.0.0",
      "mayBeArray": true,
      "usedIn": [
        "/find"
      ],
      "description": "按六书来源层筛选；多值时是数组"
    },
    {
      "path": "filters.radical",
      "type": "string",
      "since": "1.0.0",
      "mayBeArray": true,
      "usedIn": [
        "/find"
      ],
      "description": "按部首筛选；多值时是数组"
    },
    {
      "path": "filters.scope",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "main",
        "ext",
        "all"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "限定主表或扩展档"
    },
    {
      "path": "filters.sort",
      "type": "string",
      "since": "1.2.0",
      "enum": [
        "strokes",
        "char",
        "cp",
        "meaning-first"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "本次使用的排序键（回显请求值，默认 strokes）"
    },
    {
      "path": "findIndex",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "检索倒排索引的状态（懒建，首次 /find 才建）"
    },
    {
      "path": "findIndex.buildMs",
      "type": "number",
      "since": "1.0.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/health"
      ],
      "description": "建表耗时；索引未建时不出现"
    },
    {
      "path": "findIndex.built",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "检索倒排索引是否已建（懒建：首次 /find 才建）"
    },
    {
      "path": "findIndex.classKeys",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "义类桶个数（该轴有多少个不同取值）"
    },
    {
      "path": "findIndex.compositionKeys",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "构形形旁桶个数"
    },
    {
      "path": "findIndex.extChars",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "扩展档条数"
    },
    {
      "path": "findIndex.gapChars",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "义阙字条数（该桶的规模）"
    },
    {
      "path": "findIndex.liushuKeys",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "六书类型桶个数"
    },
    {
      "path": "findIndex.mainChars",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "主表条数"
    },
    {
      "path": "findIndex.meaningChars",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "有释义字条数"
    },
    {
      "path": "findIndex.phoneticKeys",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "声旁桶个数"
    },
    {
      "path": "findIndex.radicalKeys",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "部首桶个数"
    },
    {
      "path": "findIndex.records",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "索引覆盖的记录数"
    },
    {
      "path": "form",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "字形档：部首、笔画、读音、六书"
    },
    {
      "path": "form.liushu_v6",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "六书（v6 口径，历史字段，保留兼容）"
    },
    {
      "path": "form.pinyin",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "拼音（带声调数字）"
    },
    {
      "path": "form.radical",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "康熙部首"
    },
    {
      "path": "form.strokes",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "笔画数"
    },
    {
      "path": "gap",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "是否义阙（古籍只记读音未给训释）"
    },
    {
      "path": "gapNote",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "义阙时给的可查证说明"
    },
    {
      "path": "grounding",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "MEANING_GROUNDED",
        "MEANING_UNGROUNDED",
        "STRUCTURAL_ONLY"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "字义接地状态：释义触及原语 / 释义未触及原语 / 只有字形档（义阙）"
    },
    {
      "path": "groupBy",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "class",
        "radical",
        "phonetic",
        "compositionFrom",
        "liushu",
        "liushuSource",
        "scope",
        "gap"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "本次聚合用的轴；只在聚合响应里出现"
    },
    {
      "path": "groups",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "聚合结果：每组一条 { value, count, sample? }"
    },
    {
      "path": "groups[].count",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "该组命中数"
    },
    {
      "path": "groups[].sample",
      "type": "array",
      "since": "1.1.0",
      "mayBeAbsent": true,
      "usedIn": [
        "/find"
      ],
      "description": "该组例字（只在 sample>0 时出现）"
    },
    {
      "path": "groups[].value",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "该组的取值；字段缺失的字归入 null 组，永远排在最后"
    },
    {
      "path": "hasMore",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "是否还有下一页"
    },
    {
      "path": "height",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "树高（= 路径长度）"
    },
    {
      "path": "ids",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "IDS 构形分解（客观字形事实）"
    },
    {
      "path": "ids.components",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "构件字符列表"
    },
    {
      "path": "ids.primary",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "IDS 主分解式"
    },
    {
      "path": "ids.radicalInComponents",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "部首是否出现在构件里（义类证据）"
    },
    {
      "path": "ids.structure",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "结构描述（IDS 主分解式已含结构时可能为 null）"
    },
    {
      "path": "index",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "该概念在 Merkle 叶序中的下标（= conceptId − 1）"
    },
    {
      "path": "l0Chars",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "字级基规模（Unihan 收字）"
    },
    {
      "path": "leafCount",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "叶子总数"
    },
    {
      "path": "limit",
      "type": "number",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "本页条数上限；导出格式未给 limit 时为 null（表示全部）"
    },
    {
      "path": "liushuClass",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "六书判定（结构规则层），带来源与实测准确率"
    },
    {
      "path": "liushuClass.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "置信档"
    },
    {
      "path": "liushuClass.measuredAccuracy",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "该来源层的实测准确率"
    },
    {
      "path": "liushuClass.reason",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "判定理由"
    },
    {
      "path": "liushuClass.source",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "structural-rule-v3",
        "shuowen-marker"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "判定来源层：结构规则推断 / 说文直接标注"
    },
    {
      "path": "liushuClass.type",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "形声",
        "会意",
        "象形",
        "指事",
        "转注",
        "假借"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "六书类型（当前数据里出现的是形声/会意/象形/指事）"
    },
    {
      "path": "main",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "主表口径（基本区 + 扩展A）"
    },
    {
      "path": "main.compositions",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "构形描述的覆盖与置信分布"
    },
    {
      "path": "main.compositions.coverage",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "构形描述覆盖率（0–1）"
    },
    {
      "path": "main.compositions.high",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "高置信构形描述条数"
    },
    {
      "path": "main.compositions.medium",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "中置信构形描述条数"
    },
    {
      "path": "main.compositions.noCandidate",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "无候选构件的字数"
    },
    {
      "path": "main.compositions.skippedLowConfidence",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "因低置信被跳过的字数"
    },
    {
      "path": "main.compositions.skippedPhoneticIsRadical",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "声旁即部首而被跳过的字数"
    },
    {
      "path": "main.compositions.total",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "参与构形描述统计的字数"
    },
    {
      "path": "main.coverageByMeaning",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "该范围内有释义的比例（0–1）"
    },
    {
      "path": "main.liushu",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "六书判定的两轨对照"
    },
    {
      "path": "main.liushu.agreed",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "两轨一致的六书判定数"
    },
    {
      "path": "main.liushu.conflicts",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "两轨冲突数（冲突时以 liushuFinal 为准）"
    },
    {
      "path": "main.liushu.resolvedFrom",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突消解时各轨道被采纳的次数"
    },
    {
      "path": "main.liushu.resolvedFrom.composition",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「构形描述」的次数"
    },
    {
      "path": "main.liushu.resolvedFrom.shuowen",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「说文直读」的次数"
    },
    {
      "path": "main.liushu.resolvedFrom.structural",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "冲突时采纳「结构规则」的次数"
    },
    {
      "path": "main.semanticAnchor",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "语义锚点（释义 ∪ 部首义类）的覆盖统计"
    },
    {
      "path": "main.semanticAnchor.anchorRate",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "语义锚点覆盖率（释义 ∪ 部首义类）"
    },
    {
      "path": "main.semanticAnchor.anchored",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "有锚点的字数"
    },
    {
      "path": "main.semanticAnchor.noRadical",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "既无释义也无部首义类的字数"
    },
    {
      "path": "main.semanticAnchor.withClass",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "有义类的字数"
    },
    {
      "path": "main.total",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/stats"
      ],
      "description": "该范围内的字数"
    },
    {
      "path": "meaning",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "释义原文；义阙字恒为 null，绝不回退成猜测"
    },
    {
      "path": "meaningSource",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "释义来源层（shuowen / kangxi / 集韻 …）"
    },
    {
      "path": "merkle",
      "type": "object",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "Merkle 根与工件可用性（/merkle）"
    },
    {
      "path": "merkle.algo",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "哈希算法（sha256）"
    },
    {
      "path": "merkle.available",
      "type": "boolean",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "工件是否可用（npm 包内 data.enc 只装 .json，故为 false）"
    },
    {
      "path": "merkle.builtAt",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "构建时间（ISO8601）"
    },
    {
      "path": "merkle.capacity",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "补齐后的容量（2 的幂）"
    },
    {
      "path": "merkle.construction",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "树构造（RFC6962 式域分隔）"
    },
    {
      "path": "merkle.height",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "树高（收据路径长度）"
    },
    {
      "path": "merkle.leafCount",
      "type": "number",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "叶子数（= 概念数）"
    },
    {
      "path": "merkle.rootHash",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "根哈希（hex）"
    },
    {
      "path": "merkle.source",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/merkle"
      ],
      "description": "叶序来源文件"
    },
    {
      "path": "nextCursor",
      "type": "string",
      "since": "1.3.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "排序键游标：传回 after 即可取下一页；没有下一页时为 null。形如 strokes|4|U+6C34（字形段是码位，保证能放进响应头），前缀锁定排序键"
    },
    {
      "path": "nextOffset",
      "type": "number",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/find"
      ],
      "description": "行号游标：下一页的 offset；没有下一页、或正在用 after 游标时为 null"
    },
    {
      "path": "note",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/merkle",
        "/schema",
        "/stats"
      ],
      "description": "口径说明（覆盖率是古籍事实、语义锚点不等于释义等）"
    },
    {
      "path": "offset",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "本页起始游标"
    },
    {
      "path": "ok",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/health"
      ],
      "description": "探活结果，恒为 true"
    },
    {
      "path": "path",
      "type": "array",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "兄弟哈希链（hex，自底向上），长度 = height"
    },
    {
      "path": "phoneticCandidate",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "声旁候选，带方法与实测精确率"
    },
    {
      "path": "phoneticCandidate.char",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "声旁候选字"
    },
    {
      "path": "phoneticCandidate.confidence",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "high",
        "medium",
        "low"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "置信档"
    },
    {
      "path": "phoneticCandidate.measuredPrecision",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "该方法的实测精确率"
    },
    {
      "path": "phoneticCandidate.method",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "phonetic-series",
        "pinyin-identical",
        "series+pinyin"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "推断方法：声旁系列 / 同音 / 两者结合"
    },
    {
      "path": "primitives",
      "type": "array",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "释义中触及的 NSM 原语"
    },
    {
      "path": "refs",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "古籍页码引用，义阙字也照样给，供自己去查原书"
    },
    {
      "path": "refs.hanyuDazidian",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "汉语大字典页码"
    },
    {
      "path": "refs.kangxi",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "康熙字典卷次·部首"
    },
    {
      "path": "refs.kangxiPath",
      "type": "string",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "康熙字典条目路径"
    },
    {
      "path": "reliability",
      "type": "object",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "三张推断档各自的实测准确率——都不是释义"
    },
    {
      "path": "reliability.compositionAccuracy",
      "type": "number",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "构形描述准确率"
    },
    {
      "path": "reliability.liushuAccuracy",
      "type": "number",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "六书准确率"
    },
    {
      "path": "reliability.note",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "口径提醒：三者都不是释义，不可当结论"
    },
    {
      "path": "reliability.semanticClassAccuracy",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "义类一致率"
    },
    {
      "path": "returned",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "本页实际返回条数"
    },
    {
      "path": "rootHash",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "根哈希（hex）"
    },
    {
      "path": "sample",
      "type": "number",
      "since": "1.1.0",
      "usedIn": [
        "/find"
      ],
      "description": "每组例字个数；0 表示不带例字"
    },
    {
      "path": "schemaVersion",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}",
        "/find",
        "/health",
        "/merkle",
        "/receipt/{概念ID}",
        "/schema",
        "/stats"
      ],
      "description": "响应契约版本。字段增删类型变化都体现在这里"
    },
    {
      "path": "scope",
      "type": "string",
      "since": "1.0.0",
      "enum": [
        "main",
        "ext",
        "extension",
        "l0-only",
        "unknown"
      ],
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "该字来自主表 (main) 还是扩展档 (ext / extension)；只在字级基里有记录时为 l0-only"
    },
    {
      "path": "see",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [],
      "description": "404 时给出的入口路径"
    },
    {
      "path": "semanticApproval",
      "type": "boolean",
      "since": "1.0.0",
      "usedIn": [
        "/health",
        "/stats"
      ],
      "description": "恒为 false：机械共识不等于语义批准"
    },
    {
      "path": "semanticClass",
      "type": "object",
      "since": "1.0.0",
      "nullable": true,
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "语义锚点：由部首推出的义类（不是释义）"
    },
    {
      "path": "semanticClass.class",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "义类名（17 类之一）"
    },
    {
      "path": "semanticClass.radical",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "推出该义类的部首"
    },
    {
      "path": "semanticClass.radicalMeaning",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "部首义的原文"
    },
    {
      "path": "semanticClass.radicalSource",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/char/{汉字}"
      ],
      "description": "部首义的出处"
    },
    {
      "path": "service",
      "type": "string",
      "since": "1.0.0",
      "usedIn": [
        "/health",
        "/schema"
      ],
      "description": "服务标识"
    },
    {
      "path": "sort",
      "type": "string",
      "since": "1.2.0",
      "enum": [
        "strokes",
        "char",
        "cp",
        "meaning-first"
      ],
      "usedIn": [
        "/find"
      ],
      "description": "本次使用的排序键（回显请求值，默认 strokes）"
    },
    {
      "path": "total",
      "type": "number",
      "since": "1.0.0",
      "usedIn": [
        "/find"
      ],
      "description": "命中总数（不随 limit 变化）"
    },
    {
      "path": "verify",
      "type": "string",
      "since": "1.6.0",
      "usedIn": [
        "/receipt/{概念ID}"
      ],
      "description": "验证调用说明（verifyProof 用法）"
    }
  ],
  "exportColumns": {
    "note": "fields= 参数用 JSON 行键，columns= 参数用导出列名；导出列可能取嵌套值（如 class ← semanticClass.class）。按 columns 与 rowToColumns 两张表换算。",
    "columns": [
      {
        "key": "char",
        "label": "字",
        "from": "char"
      },
      {
        "key": "cp",
        "label": "码位",
        "from": "cp"
      },
      {
        "key": "radical",
        "label": "部首",
        "from": "radical"
      },
      {
        "key": "strokes",
        "label": "笔画",
        "from": "strokes"
      },
      {
        "key": "pinyin",
        "label": "读音",
        "from": "pinyin"
      },
      {
        "key": "class",
        "label": "义类",
        "from": "semanticClass.class"
      },
      {
        "key": "liushuClass",
        "label": "六书",
        "from": "liushu.type"
      },
      {
        "key": "liushuSource",
        "label": "六书来源",
        "from": "liushu.source"
      },
      {
        "key": "liushuFinal",
        "label": "六书定论",
        "from": "liushuFinal.type"
      },
      {
        "key": "composition",
        "label": "构形",
        "from": "composition.text"
      },
      {
        "key": "ids",
        "label": "IDS",
        "from": "ids.primary"
      },
      {
        "key": "phonetic",
        "label": "声旁",
        "from": "phoneticCandidate.char"
      },
      {
        "key": "meaningSource",
        "label": "释义来源",
        "from": "meaningSource"
      },
      {
        "key": "meaning",
        "label": "释义",
        "from": "meaning"
      }
    ],
    "rowToColumns": [
      {
        "rowKey": "char",
        "columns": [
          "char"
        ]
      },
      {
        "rowKey": "cp",
        "columns": [
          "cp"
        ]
      },
      {
        "rowKey": "radical",
        "columns": [
          "radical"
        ]
      },
      {
        "rowKey": "strokes",
        "columns": [
          "strokes"
        ]
      },
      {
        "rowKey": "pinyin",
        "columns": [
          "pinyin"
        ]
      },
      {
        "rowKey": "meaning",
        "columns": [
          "meaning"
        ]
      },
      {
        "rowKey": "meaningSource",
        "columns": [
          "meaningSource"
        ]
      },
      {
        "rowKey": "gap",
        "columns": []
      },
      {
        "rowKey": "semanticClass",
        "columns": [
          "class"
        ]
      },
      {
        "rowKey": "ids",
        "columns": [
          "ids"
        ]
      },
      {
        "rowKey": "composition",
        "columns": [
          "composition"
        ]
      },
      {
        "rowKey": "liushu",
        "columns": [
          "liushuClass",
          "liushuSource"
        ]
      },
      {
        "rowKey": "liushuFinal",
        "columns": [
          "liushuFinal"
        ]
      },
      {
        "rowKey": "phoneticCandidate",
        "columns": [
          "phonetic"
        ]
      },
      {
        "rowKey": "kangxiRef",
        "columns": []
      },
      {
        "rowKey": "hanyuDazidianRef",
        "columns": []
      }
    ]
  }
};
