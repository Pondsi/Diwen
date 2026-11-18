# Diwen（迪文）

**人工可机器校验的概念坐标系统**，位于自然语言之上。它**不是翻译器**，而是把自然语言词语映射到一组离散、可渲染、可往返校验的**概念坐标**，供下游 NLP / 知识表示 / 语义索引使用。

严谨性不来自「绝对无歧义」（哲学上不可达），而来自**分层可验证**：每一层只承诺它实际能保证的东西，任何失败都可定位到具体层与位置。

> 本仓库为**私有开发仓**（明文 src/data/docs，dev 视角）。面向使用者的公开分发见 [Pondsi/dsh-diwen](https://github.com/Pondsi/dsh-diwen)（open-core：开源壳 + 闭源核心 + 加密数据）与 npm 三包（见下「分发形态」）。

## 五条公理

1. **迪文 → 自然语言：唯一。** 确定性渲染，机器可校验（往返零失败）。
2. **自然语言 → 迪文：非唯一 / 非机械。** 须模型理解填空（词义消歧 WSD）。
3. **多义枚举。** 一词多义分立义项，不强行合并。
4. **无证不立。** 迪文无对应概念时如实 `verbatim` 指向原文，不伪造概念。
5. **语言独立映射。** 每种语言以自身语义为锚点独立映射，禁枢轴 / 禁英文中介；不强行统一义项或共享 ID。

## 当前状态（v6.3，中文完整）

| 指标 | 值 |
|---|---|
| 概念数 | **3055**（194 语义场） |
| 码本空间 | machine 3750 / visual 3200（最小汉明距离 ≥6） |
| 中文表层词形 | 3119 → 3055 唯一概念（**全部 3055 概念已入中文表层包**，含 T2 新概念 3051-3055；表层 id 集与 roots 完全相等） |
| 读音层覆盖 | 3054/3055（99.97%，余 1 数字词 id3037 豁免） |
| 字形读音层 | 3055 全覆盖，24 活跃音节，与义无关、无多音字 |
| 义项候选库 | 42 词形 / 211 义项条目（211 唯一 sense_key；映射 102 / verbatim 109 / 近似 0） |
| 满量 gold | 1258 句 / 覆盖 211 唯一义项；D6 holdout 116 句冻结 |
| 活跃语言 | **中文**（zh/zh-TW）；共 27 个语言包，其余暂停（见公理⑤） |

## 两条映射路径与可用性（实测）

- **迪文 → 中文（公理①）**：确定性渲染唯一，3055 概念往返 `identityFailures=0 / determinismFailures=0`。**生产可用。**
- **中文 → 迪文（公理②）**：须模型 WSD。实测概念准确率（模型行为 round136 gold 多义压力子集历史实测，盲选；确定性行为 round175 当前 1258 全量复算）：

| 模型 | 接口 | 准确率 | 95% CI | 速度 |
|---|---|---|---|---|
| deepseek（云端） | chat | **0.9933** | [0.9827, 0.9990] | — |
| Qwen3.6-35B-A3B（本地 MoE） | chat | 0.9667 | [0.9174, 0.9870] | ~2s/例 |
| clef（27B 本地决策） | `--ask --choice` | 0.96 | [0.9155, 0.9815] | 0.45s/例 |
| clef-flash（9.1B 决策） | `--ask --choice` | 0.9467 | [0.8983, 0.9727] | 0.16s/例 |
| d3:4b（决策） | `--ask --choice` | 0.9267 | [0.8735, 0.9586] | 0.09s/例 |
| 确定性机械（下界，无 WSD） | 最长匹配 | 0.5072 | [0.449, 0.5668]（cluster） | 即时 |

**增强层 / 级联 / 集成实测**（round141-clean 之后；holdout / 真实域口径，勿与上表 gold 压力集基线混用）：

| 路径 | 准确率 | 口径 |
|---|---|---|
| d3:4b 增强（decision+enhance） | 0.9636 | holdout110（round141-clean） |
| d3:4b 增强+按域校准 curated t40 | **0.9828**（114/116） | curated holdout（round163 独立复测，verbatim recall 0.9839） |
| qwen3:8b chat 增强 | 0.9727 | holdout110（round141-clean） |
| 云端 deepseek 增强 | 1.0 | holdout110（round141-clean） |
| 跨家族 ensemble（C3 加权投票） | 0.9636 | holdout110（round144） |
| d3:4b 增强 真实域 real t50 | 0.8056 | 真实域 36 例（round145，样本小 CI 宽） |

> 决策模型（`ollama run <model> --ask --choice label="定义"`）与迪文「选义=决策」本质高度契合，是**本地实时最优路径**（亚秒级、0.93–0.96）。确定性机械 alone 多义有概念仅 0.192，是下界而非生产路径。
>
> 完整数学证明与模型对比见 [docs/DIWEN-ZH-USABILITY-PROOF.md](docs/DIWEN-ZH-USABILITY-PROOF.md)；进度与现状权威见 [docs/IMPROVEMENT-ROADMAP.md](docs/IMPROVEMENT-ROADMAP.md) §0/§4。

**生产定位**：概念标注 / 索引 / 语义坐标组件，架构 = 机械候选 + 模型 WSD + verbatim 诚实保底 + 规范校验。**不是端到端翻译器**。`semanticApproval=false`（机器可校验 + 多模型背书，非人工语义唯一性批准）；覆盖率非 100% 属公理④设计。

## 架构

- **本体 = 抽象结构规范**（槽位 / 构建 / 解读 / 语义）。
- **9 格图像 / JSON / GCF / 发音 = 可替换的表现形式**（同一本体的不同渲染）。
- 字形读音：每概念由 (s3a,s3b) 几何决定一个 CV 音节（7×4=28 候选，24 活跃），与意义无关、无多音字。

## 分发形态（open-core，npm 三包）

| 包 | 版本 | 形态 |
|---|---|---|
| [diwen](https://www.npmjs.com/package/diwen) | **6.6.1** | 核心：开源加载壳 + 闭源核心 + 加密概念数据 + 私有迪文扩展 |
| [diwen-mcp](https://www.npmjs.com/package/diwen-mcp) | **6.3.1** | MCP server（3 工具 diwen_map/diwen_describe/diwen_select），依赖 npm diwen |
| [diwen-dsh](https://www.npmjs.com/package/diwen-dsh) | **0.3.1** | DeepSeek Harness 插件（开源 Cordis 壳 + 确定性强制层 + 设置开关），依赖 npm diwen |

- 公开分发仓：[Pondsi/dsh-diwen](https://github.com/Pondsi/dsh-diwen)（clone + `npm install` 离线即用）。
- 集成说明见 [docs/PACKAGE-USAGE.md](docs/PACKAGE-USAGE.md)；dsh 强制层见 [docs/DSH-FORCE-USAGE.md](docs/DSH-FORCE-USAGE.md)。
- 本私有仓含明文 src/data/docs，仅供开发；发布走 `scripts/build-npm.mjs` → packages/*（根 manifest `private:true`，不直接 publish）。

## 快速开始

```bash
npm install
npm test          # run-all 718 项 + standalone 55 项；tsc --strict 在 typescript 可用时执行（当前 devDeps 未含 typescript，自动跳过）
node src/cli.js map "他的脸上露出了笑容。" --model auto   # 中文→迪文（模型WSD）
node src/cli.js concept 958                            # 迪文→中文释义 + 渲染
```

本地模型 WSD（ollama）：`--model auto` 默认本地 qwen3:8b 保底；决策模型经 `--ask --choice` 接口（见可用性文档）。

## 文档

- [**使用手册**（私有开发仓 CLI 取向）](docs/USAGE-MANUAL.md)
- [**技术集成指南**（给其他项目/开发者）](docs/INTEGRATION-GUIDE.md)
- [**集成使用说明**（npm / MCP / dsh 插件）](docs/PACKAGE-USAGE.md)
- [**dsh 强制层与设置开关**](docs/DSH-FORCE-USAGE.md)
- [中文可用性数学证明与模型对比](docs/DIWEN-ZH-USABILITY-PROOF.md)
- [语言独立映射规范](docs/LANGUAGE-INDEPENDENT-MAPPING.md)
- [跨语言概念合并决定（默认不合并 / 义项级 / 后置）](docs/CONCEPT-MERGE-DECISION.md)
- [字形读音层](docs/DIWEN-FORM-READING.md)
- [渲染规范](docs/RENDER-SPEC.md)
- [义项库清单](docs/SENSE-INVENTORY.md)
- [表层规范](docs/surface-spec.md)
- [**完善路线图与进度台账（当前权威，§0/§4）**](docs/IMPROVEMENT-ROADMAP.md)
- [**当前交接文档（新会话入口，round180）**](docs/HANDOVER-CURRENT.md)
- [项目状态与交接（历史快照，止于 round128；权威见当前交接/路线图）](docs/PROJECT-HANDOVER.md)
- [义项审定记录](docs/zh-sense-approvals.md)

## 许可

自定义许可（见 [LICENSE](LICENSE)），作者 **Pondsi**：
- **允许商用**：个人与商业目的均**免费、无需另行授权**；可集成进你自己的程序（组件/依赖/插件/MCP 服务）并销售你的程序。
- **不可再分发**：不得把本项目本身（源码/闭源核心/加密数据）单独或随程序再分发/转售/镜像/上传他库；你的程序只能以依赖/引用形式包含它，且接收者不能提取为独立项目。
- **必须署名**：注明使用 Diwen/迪文 + 作者 **Pondsi** + 仓库链接。
- 无担保，其余权利保留。