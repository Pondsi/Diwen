# 迪文 v6.0 待构建事项

> 来源：`迪文完整设计-v6.0.md` §九「待构建事项（按优先级）」，共 10 项。
> 状态同步：2026-11-12 参考实现 v6.1（自检 548 项全通过）。勾选 = 仓库中已有可运行实现与自检覆盖。

- [x] 1. 机器层 Schema + GCD 原型（产出物：Schema 文件 + GCD 原型，含 XGrammar/llguidance 验证报告）
- [x] 2. 首批 50 个词根的整数索引与 BFO 类型签名（产出物：YAML 词典 + Protégé 本体原型 + HermiT 检查结果）
- [x] 3. 迪文图案库（产出物：图案库：60 基础象形 + 25 修饰标记 + 语法格指示符，含汉明距离/低分辨率/色盲测试）
- [x] 4. 发音表（产出物：28 个 CV 音节 → 9 格取值组合音韵类 ID 的映射表）
- [x] 5. 渲染器与逆向解析器（产出物：渲染器 + 逆向解析器，JSON ↔ 迪文双向确定性映射）
- [x] 6. L3 感知情境约束表（产出物：CSV 约束表 + Python 查表脚本）
- [x] 7. L4 最小协议状态机（产出物：Python 状态机 + 承诺集合追踪实现）
- [x] 8. GCF 集成（产出物：JSON → gcf.encode → 传输 → gcf.decode → 校验 的集成管道）
- [ ] 9. dsh 集成原型（产出物：`to_diwen`/`from_diwen` 工具插件）——需外部 dsh 运行时 + DeepSeek Beta strict 环境，插件接口已预留
- [x] 10. 混合知识库原型（产出物：并行检索原型，含 StructGuard 三态门控测试）——`src/kb`：`searchParallel` 双路并行检索 + `query` 三态门控 + `evaluate` 门控评测（`data/kb-eval.json`，10 用例准确率 100%）


## P0/P1 结构层（2026-11-13）

- [x] P0 文档层结构字段：`scope`（单父树）/ `tense` / `time` + `checkStructure`（自检 548 项）
- [x] P1 `wid` 稳定局部 ID + `relations[]`（共指 / 非局部依赖 / 并列）+ 一致性规则
- [x] P1 `normalize(doc)` 规范形（幂等 + 等价类收敛）——"唯一可逆"的前提
- [x] P1 18 个 `inferred` 构式固化（补语义公理、类型规则、反例）
- [x] P2 开放概念外挂 `ref:{scheme,id,type}`（无显式类型即拒收）

## 已知未完成（2026-11-13 盘点）

- [ ] dsh 插件落地（需外部 dsh 运行时 + 模型凭据）
- [x] 词根别名 + 词序等价（显式别名、ignoreWordOrder）
- [x] 多模型对比报告（mapping-models-report.md）
- [x] 视觉层呈现结构（toStructureSVG：scope 树 / relations 边）
- [x] GCD 兼容性审计与语料（gcd-report.md）；真实引擎脚本待 Python 环境
- [x] L3 三值判定 decideDrs（sat/unsat/unknown + 预算降级）
- [x] 多模型映射评测（2B / 8B / 27B）；仍需更大语料
- [ ] 私有仓库未发布 npm；WArmy diwen-bridge 未建

## 需求验收补强（2026-11-14）

- [x] §九#3 低分辨率 + 色盲口径（robustness-report.md）
- [x] §九#8 GCF 会话去重真实流量（gcf-dedup-report.md）
- [x] §九#2 YAML 词典 + OWL 本体原型（data/roots.yaml / diwen-ontology.owl）
- [x] §九#2 HermiT 一致性检查（Java 25 + owlready2 内置 jar，结果 consistent）
- [x] §九#1 XGrammar token 级验证（xgrammar 0.2.9，10/10）

## 审计后仍待完善（2026-11-14，不含 dsh）

- [x] 扩词表到 300 词根 / 30 框架（自由文本命中 95%、字符覆盖 29.7%）
- [ ] 自由文本映射召回：仍会漏，需模型辅助映射
- [x] 性能基准：20/100/300/1000 词、10/100/500 边（perf-report.md）
- [x] CLI 覆盖：structure / mapping-eval / gcd / perf / robustness
- [x] 类型收窄：DiwenDocument/Word/Relation/DecisionResult/MappingResult/DRSLike
- [x] kb-eval 扩到 13 例并改为结构不变式断言；门控阈值仍需真实分布校准
- [x] patch 字段白名单单一来源（运行时由常量覆盖 Schema，JSON 仅快照）

## 命名空间（2026-11-14）

- [x] 基础 300 + 30 强制统一；扩展 ≤1200 词根、框架不限（src/lexicon/namespace.js）
- [ ] 包哈希与文档级 namespace 元数据接入 L1（当前仅校验包）
