# ROUND273 状态

> 2026-12-05 | 落地调研三项：Merkle 收据端点（P2）+ 非标量一致性向量（P8）+ 契约不变式与审计桥（P7）+ 漂移度量脚本（P3）+ 合并合流断言（P4）+ 边类型预留（P11）。SCHEMA_VERSION 1.5.0→1.6.0，三包发 8.37.0。

## 一、落地内容（调研文档 docs/RESEARCH-ROUND273-EXTERNAL.md 的实施部分）

| 项 | 交付物 | 验证 |
|---|---|---|
| P2 Merkle 收据 | `/merkle`（根/规模/可用性）+ `/receipt/{概念ID}`（18 层包含证明，index=id−1）；npm 包内无工件时 503 诚实降级 | 实测 proof JSON 1,338 B、verifyProof 通过；快照冻结 |
| P8 非标量一致性向量 | `/stats.conformance`：hard 检查（披露自洽、semanticApproval 恒假）+ informational（merkle 可用性、英文注覆盖率参考量）+ `allHardPass` | 实测 allHardPass=true；api-spec 声明 11 字段 |
| P7 契约不变式 + 审计桥 | `docs/CONTRACT-INVARIANTS.md` + `tests/contract-audit.mjs` 6 项断言（无孤儿字段/无死规格/版本只升不降/披露自洽/规模一致/ID 连续） | 6/6；审计桥判据按「块可达」处理生成器粒度缺口并写明理由 |
| P3 漂移度量 | `scripts/qa/semantic-drift.mjs`：Jaccard 加权漂移 + 锚点逐字节核验 + κ 需求表 | HEAD~1→WORK：D=0、锚点全 identical；行尾归一化修正假阳性 |
| P4 合流断言 | `tests/merge-graph.mjs`：桩不指向桩、合并图无环、两种应用顺序解引用一致 | 4/4（真实 46 桩） |
| P11 边类型预留 | `data/zh-concept-links.json.relationTaxonomy`：active 4 类 + reserved 6 类（influences/generates/stabilizes/contradicts/extends/abstracts）只记账不产出 | 备份+SHA256 |

## 二、契约变更

- SCHEMA_VERSION **1.5.0 → 1.6.0**（加法端点 2 个 + 字段 29 个：merkle 收据 18 + conformance 11）。
- 响应字段表 220 → **249**；端点 6 → **8**；API 文档站重生成（54.2 KB）。
- 快照 26 → **28** 份（merkle、receipt）。

## 三、调研诚实记录

- CSTL 与 MMP 未找到可核实的公开项目（GitHub 0 命中、网页检索无关），按名称诉求给替代实现建议，不臆造内容。
- 审计桥实测发现生成器粒度缺口：块级字段（semanticAnchor/compositions/liushu）未展开为子字段——以「块可达」判据处理并文档化，未改生成器（避免字段表膨胀数百条）。

## 四、回归终态

run-all **720/0**；standalone **76/76**（新增 contract-audit、merge-graph）；publish-smoke **14/14**。

## 五、版本与发布

- 四 package **8.37.0**；data.enc **123 文件**（链接表含 relationTaxonomy）。
- SCHEMA_VERSION **1.6.0**。
