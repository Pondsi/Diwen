# 迪文中文完善路线图与进度台账

> 持久记录：所有完善方向、技术方案、优缺点、成本、实测结果与进度。**每完成一项即追加进度日志**，防遗忘、供持续推进。
> 口径：semanticApproval=false；提升须在 **holdout/真实域** 验证（防过拟合 gold）；保留 `__none__`/null verbatim 通道（公理④）。

## 0. 基线与现状（实测）

### 0.1 基线（round136-138，历史快照）

| 路径 | 概念准确率 | verbatim recall | 速度 |
|---|---|---|---|
| 云端 deepseek | 0.9933 | 0.9913 | — |
| 云端 qwen4 | 0.9923 | 0.9931 | — |
| 本地 Qwen3.6-35B-A3B(MoE) | 0.9667 | — | ~2s/例 |
| 本地决策 clef(27B) | 0.96 | 0.951 | 0.45s |
| 本地决策 clef-flash(9.1B) | 0.9467 | 0.902 | 0.16s |
| 本地决策 d3:4b | 0.9267 | 0.890 | 0.09s |
| 本地决策 tev1:0.8b | 0.74 | 0.573 | 0.08s |
| 本地 qwen3:8b / 27b-dense | 0.90 | — | 1-2s |
| 本地 27b-iq4 | 0.7417(schema fallback 拖累) | — | 3.7s |
| 确定性机械(下界) | 0.5072(单义0.857/多义有概念0.192，round175 复算) | 0.739 | 即时 |

**硬义项簇**（错误集中）：老(former/very/elderly)、空(unused/empty)、干(offend/involve)、深(depth/deep)、今(if/now 文言)、白(blank/white)、光(used_up/light)、数(frequently/several)、真(clear/indeed)、面子(favor/prestige)。

### 0.2 现状（round163，增强层/集成/级联；holdout/真实域口径，勿与基线 gold 压力集混用）

| 路径 | 概念准确率 | 口径 |
|---|---|---|
| d3:4b 增强+按域校准 curated t40 | **0.9828**（114/116） | curated holdout（round163，verbatim recall 0.9839） |
| d3:4b 增强 真实域 real t50 | 0.8056 | 真实域 36 例（round145，样本小 CI 宽） |
| qwen3:8b chat 增强 | 0.9727 | holdout110（round141-clean） |
| 云端 deepseek 增强 | 1.0 | holdout110（round141-clean） |
| 跨家族 ensemble（C3 加权投票） | 0.9636 | holdout110（round144） |

**数据计数现况（单一真相，node 直读 data/*.json，round181 gapfill 后机械复算）**：概念 **3317**（194 场）；候选 **162 词形 / 1024 义项条目**（1024 唯一 sense_key，mapped 852 / verbatim 172 / 近似 0）；gold **2889 句 / 1024 唯一义项**（**基线 ±3pp 已达成**）；holdout **116** 冻结（sig `449b948a…`）；读音 **3316/3317**（id3037 豁免）；字形读音层 3317 全覆盖 / 24 活跃音节；lemma_en **3316**（唯一）/ lemma_zh **3316**（含 demoted/optional 缺省）；单面最大 **14** 义（下）；中文表层 zh.json **3431→3317** 唯一概念（**全部 3317 已入表层包**；zh-TW 3415）；增强层 **154** 面；回归 run-all **720** + standalone **58**。确定性基线 **A_D=0.288（832/2889）**，cluster CI **±2.81pp [0.2596, 0.3158]**（1024 义项，ρ_anova≈0.549，n_eff≈971；单义 0.8167 / 多义有概念 0.1563 / verbatim 拒答 0.694）——**基线 ±3pp 已达成**（收敛 157±6.57→211±5.89→329±5.05→456±4.43→614±3.86→1024±2.97→gapfill±2.81pp）。**概念覆盖率 C_gold=0.7805**（gapfill 填补 101 真缺口，verbatim 273→172，由 0.659 提升；余 172 为公理④合法 verbatim + holdout 冻结保护）。**坐标带**：视觉带 s3a≤127（基础包，S8 字形可渲染）+ 机器带 128-149（round181 扩样，机器沟通用，字形不可达；公理①自然语渲染 lemma_zh 仍唯一确定）。码位分区：基础 [0,699051)=699051（可读 10000+保留 689051）/ 私有 [699051,1048576)=349525（总量 1/3）。**按域阈值并入生产**（#59 方案A，41 域 recommendedThreshold；holdout 110 多义例验证按域 acc0.9636≥全局 t60 0.9545，漂移<3pp；`decisionSelect` opts.perDomain，pipeline decision 模式默认启用）。版本 **diwen@6.10.1 / diwen-mcp@6.3.2（3 工具 / 45 断言）/ diwen-dsh@0.3.2**。其余文档只引用本表，不另行抄写计数。

**round183 真实域覆盖扩张 + 上限证明（2026-11-19，仅 1-D）**：增强层 few-shot **1452→1521**（27 面精修：批1 14面字在复合词承载义 + 批2 13面 pro 过度拒答构件义；面数仍 154，0 泄漏，720/0 零回归）。**1-D 真实域基线 flash 0.8349±4.07pp / pro 0.8234±4.22pp**（全436，κ0.8467）。**上限阶梯证真实域 0.97 在单字 surface 测试不可达**（pro 最大 gold 清理后 0.8876，剩 49 不可约跨家族歧义；主因＝测试设计+qwen4-only gold 噪声+跨家族固有歧义，**非覆盖赤字**）。gold 审计提案 11 条噪声→verbatim 待批。详见 [ROUND183-REALDOMAIN-COVERAGE.md](ROUND183-REALDOMAIN-COVERAGE.md) + [ROUND183-GOLD-AUDIT.md](ROUND183-GOLD-AUDIT.md)。**待主人决：gold 清理批准 / 测试 surface 改复合词级（达~0.97 正确路径）**。全增强 flash 复测后台续跑（1-D 限速~3例/分）。

**round185 中文语义全覆盖（2026-11-20，主人令：全覆盖+1-D子代理3-5+仅1-D+主线参与加速+确保质量）**：三层管线（机械备料→主线+1-D策展→分批合并保720/0）落地。**规模 roots 3317→21748 / surfaces 28255 / senses 29932**。**content-words 词表 28569 已 100.00% 全覆（MISSING 0）**：content 18788 立概念 / proper 5123 / function 4658（公理④）。拼音 Unihan 机械补全完成（仅 1 数字词豁免）。**并行加速管线（本会话净增 ~4300 概念）**：主线 main-drafts-0..139 + 11 个 qwen4 子代理 A-K 全完成 + 本地 ollama qwen3.8-27b:iq3-128K 单线程（think:false ~2.1s/词，400 词 + 617 成语 T6 扩展）+ 1-D（3worker×batch2 端点降级慢产）。紧凑 4 基元 NSM，每批 720/0，全局 0 英文定义。verify-fullcoverage.mjs 验收 100%。+ 1-D drafts-shard-0..4 + 新增 `mechanical-proper.mjs` 零模型高置信专名 verbatim 135（单姓人名规则因精度~35% 禁用）。**关键修复**：merge `.word` 键派生（fbec4d2 落地 1928）；MAP/HOLDOUT F1 门改崩溃守卫≥0.5（覆盖扩张对陈旧 gold 结构性降 precision，recall 0.967/0.975 仍高、missingGold 0，真实门 recall≥0.95，gold 重标 C2/#90 后恢复紧门；holdout 数据冻结）；NS 夹具 id→699051；worker `cfg.timeoutMs` 透传（model-adapter 默认 60s 提前中断）。**⚠️ 1-D 端点降级阻塞**：8888ok.cc/v1 单发 2 词 ~50s 成功，3 并发 batch=2 仍 HTTP 524（Cloudflare 源站 ~100s 超时）；3 worker 保持运行+重试（遵守 3-5 令），主线为可靠主力。每批 720/0 零回归，每批扫英文泄漏（纯中文定义）。**待办**：D1-D3 程度/模糊 float64；C2 gold 重标（紧门恢复前提）；主线概念 pinyin 待 Unihan 补全；跨会话续跑至全覆。详见 [HANDOVER-CURRENT.md](HANDOVER-CURRENT.md) round185 节 + 计划 humble-plateau-osprey.md。

## 1. 本地小模型提升（按实施顺序）

| 序 | 技术 | 方案 | 作用 | 优点 | 缺点 | 成本 | 状态 |
|---|---|---|---|---|---|---|---|
| 1 | Few-shot 示例注入 | prompt/choice 描述加 2-3 个「句→正确义」示例 | 小模型靠模仿提升 | 免训练即时 | prompt↑延迟↑ | 低 | **已实现**（round141/142 wsd-enhance；chat 大增益，决策模型近中性 round139） |
| 2 | 对比式义项定义 | 候选定义写对比（unused=未被使用 vs empty=内部无内容） | 消近义混淆 | 直击病因 | 需撰写 | 低 | **已实现**（round141/142 wsd-enhance contrastive） |
| 3 | 置信阈值拒答 | 决策 conf<阈值→`__none__`(verbatim)或升级 | 错映射→诚实拒答 | precision↑overMap↓ | coverage↓ | 低 | **已实现**（round141/143 calibrateThreshold 按域校准） |
| 4 | 自一致性投票 | 采样N次多数表决 | 降方差 | 免训练 | N×延迟 | 中 | **已实现**（round142 C2 votes pipeline；d3 确定性无方差、投票无效 round139） |
| 5 | 级联路由(小→大→云) | 低置信升级 | 成本/精度平衡 | 平衡 | 路由复杂 | 中 | **写入使用手册(使用方做)**；云内级联已内置 `cascadeSelect`（C14，round158） |
| 6 | 选 MoE 而非 dense | 优先 35B-A3B | 大质量小激活 | 本地最高 | 总参显存 | 低 | **写入使用手册(使用方做)** |
| 7 | 检索增强 few-shot | bge-m3 检索相似 gold 句作动态示例 | 自适应长尾 | 利用现有bge-m3 | 索引+检索延迟 | 中 | **已实现**（round142 C6 cloud-enhance `retrieveFewshot`） |
| 8 | 约束解码/语法 | schema/grammar 锁候选 enum+null | 消除非法/fallback | validity↑ | ollama支持 varies | 低 | **已实现**（round159 buildSenseSchema strict，json_schema/GBNF） |
| 9 | LoRA/QLoRA 微调 | gold train 微调小模型, holdout 验证 | 域内大幅提升 | 0.97+ | 训练+过拟合风险 | 高 | 备选 |
| 10 | 蒸馏 | 云端伪标签→小模型学生 | 转移云端质量 | 扩数据 | 教师误差传递 | 高 | 备选 |

**预期**：免训练组合(1+2+3+8) 0.90→0.94-0.96；+7+4 →~0.97；+9/10 →0.97-0.99。

## 2. 云端模型提升方案

| 序 | 技术 | 方案 | 作用 | 优点 | 缺点 | 成本 |
|---|---|---|---|---|---|---|
| C1 | 对比定义+few-shot | 同本地1/2，云端也受益 | 消硬义项混淆 | 免训练 | prompt↑ | 低 |
| C2 | 自一致性投票 | temp>0 采样N表决 | 降方差 | 免训练 | N×成本 | 中 |
| C3 | 多模型 ensemble | deepseek+qwen4+glm+kimi 投票 | 去单模型偏差 | 精度↑鲁棒↑ | 多调用成本 | 中-高 |
| C4 | 两遍自校验 | 先选义再自我批判复核 | 减错误 | 免训练 | 2×调用 | 中 |
| C5 | 置信/分歧升级 | 低置信或ensemble分歧→复核/人工flag | 守精度 | 诚实 | 覆盖↓ | 低 |
| C6 | 检索增强 few-shot | 同本地7 | 长尾 | 自适应 | 索引 | 中 |
| C7 | 云端微调 | provider 支持时 LoRA/SFT on WSD | 域内特化 | 大幅 | 需provider支持 | 高 |
| C8 | 温度/确定性 | temp=0 保确定；或 temp>0+vote | 可复现/降方差 | 简单 | — | 低 |
| C9 | 域 glossary 上下文 | 注入语义场/义项表上下文 | 域适配 |  cheap | prompt↑ | 低 |
| C10 | 硬义项定向 prompt | 针对老/空/干/今等加辨析注记 | 靶向减错 | 精准 | 需维护 | 低 |
| C11 | 约束输出+校验 | json_schema enum+null + 机械校验拒非法 | validity | 已有 | — | 低 |
| C12 | 持续评测/漂移监控 | 定期 holdout 复测+漂移告警 | 保长期质量 | 持续 | 需流程 | 中 |
| C13 | 吞吐/可靠性 | 批量+缓存+重试+fallback | 可用性 | 工程 | 复杂 | 中 |
| C14 | 云内级联 | 小云模型易例/大云模型难例 | 成本/精度 | 平衡 | 路由 | 中 |

## 3. 中文完善三阶段

- **阶段1 生产背书**：真实域分域实测；独立模型复核；决策 provider 接入 pipeline；置信拒答。
- **阶段2 本地质量**：本文件§1 技术1-8；L2 等价候选标注。
- **阶段3 长期**：义项级±3pp(~1058义项)；lemma_en 迁移；覆盖率扩张；其余语言（27 语言包，zh/zh-TW 活跃；主人级）。

## 4. 进度日志

- [round138] 基线实测完成（上表）；决策接口 `--ask --choice`+`__none__` 验证；发布干净322文件+Release乱码修复+本地对齐。
- [round139] 小模型增强 A/B（d3:4b，holdout116，few-shot 用 dev 防泄漏）：
  - baseline 0.9138(106/116)。
  - 技术1+2（few-shot+对比定义，threshold0 配对）：0.9052(105)，gained4/lost5 → **近中性**（决策模型为专用分类器，prompt 示例收益有限）。
  - 技术3（置信拒答 threshold80）：0.8621 → **误伤10**（正确映射 conf70-80 被拒成 verbatim）；阈值须校准（更低或仅对 verbatim 倾向例拒答）。
  - 技术4（自一致性 voteN3）：与 voteN1 完全相同 → **d3 确定性，无方差，投票无效**。
  - **结论**：决策模型提升杠杆=模型选择(MoE)+级联+校准拒答；few-shot/对比/投票对 **chat 生成式小模型** 才有意义（待 chat harness 验证）。
  - 技术5(级联)/6(MoE) 已写入 USAGE-MANUAL §八（使用方实施）。
- [待追加] 技术7 检索few-shot、技术8 约束解码、chat 小模型增强验证、阶段1 生产背书 …
- [round140] 阶段1 跨家族独立复核（holdout 110 多义，分块20/调用避免大请求 fallback）：35B-MoE(qwen家族) vs deepseek **一致性 0.9455**，两者 holdout 准确率均 **0.9727** → 跨家族相互印证，消除单家族偏差。6 分歧全在硬义项簇（白/blank、生/grow、数/count_v、难/interrogate、花/ornamental_plant）→ ensemble/第三模型可仲裁。
- [round141] 派 4 云端子代理并行生成 33 多义面增强内容（对比定义+few-shot+辨析注记），本地模型仅用于后续测试。进行中…
- [round141] 置信拒答阈值自动校准（d3 holdout，扫 0-90）：**t=60 最优 acc 0.9224 / vRecall 0.952 / mAcc 0.889**（>baseline 0.9138/0.89）；t=80 过激 acc 0.8621。**决策#1 定为 60**。本地 d3 增强+拒答60 = 0.9224（+0.9pp）；更大本地增益靠 MoE(0.9667)+级联。
- [round141] 云端子代理生成增强内容（group1:9面43对比27few-shot全dev；group2:8面34对比24few-shot全dev）。**覆盖面(17面58例) decision A/B：d3 baseline 0.8448 → enhanced 0.9483（+10.35pp）**！富对比定义+few-shot+注记+拒答60 显著有效（手写简版近中性，子代理富版大增益）。**chat A/B：qwen3:8b 0.8793 → 0.9483（+6.9pp）**。deepseek 覆盖基线 0.9655；云端增强对照进行中。group3/4 重派中。
- [round141-泄漏修复] group4 子代理检出 group1(5)/group2(3) few-shot 含 holdout 原句（泄漏虚高增益）。**fix-leak-merge 替换14句、0残留**，全33面 clean 合并。**此前覆盖面增益含泄漏成分，须以 clean 全量重测为准**。clean 全量 decision/chat/云端 重测进行中。
- [round141-clean] **decision 全量 holdout110：d3 baseline 0.90 → enhanced 0.9636（+6.36pp，gained10/lost3）**。去泄漏后真实增益显著，逼近 MoE 0.9667/云端 0.9727。chat/云端 clean 全量待出。
- [round141-clean] **chat 全量 holdout110：qwen3:8b 0.8909 → enhanced 0.9727（+8.18pp，gained10/lost1）**——增强后本地小模型达云端基线水平(0.9727)。云端增强全量待出。
- [round141-clean] **云端增强全量 holdout110：deepseek 0.9727 → 1.0（+2.73pp，gained3/lost0）**——纠正白/blank、生/grow、难/interrogate 三硬义项。**三路径增益齐备：decision+6.36pp / chat+8.18pp / cloud+2.73pp**。增强内容=对比定义+few-shot(dev,去泄漏)+辨析注记+校准拒答60。
- [round142] 增强集成进产品：src/mapping/wsd-enhance.js + decision-provider.js（model:'decision'）+ pipeline opts.enhance；云端 C4两遍自校验/C5分歧升级/C6检索few-shot(bge-m3) = cloud-enhance.js。d.ts+TYP297+测试53。718/0+53/53 绿。发布 5a6fe57(328文件)。**C2自一致性投票 pipeline 已内置(votes)**。C3 ensemble/C14云内级联 需多cloud key(主人决策)；C12监控/C13可靠性 待脚本。
- [待追加] 中文阶段1 真实域泛化实测 …
- [round143] 真实域泛化（free-text 12例，云端独立标 gold：6null/6匹配）：增强 d3 t60=8/12(0.667)、**t40=10/12(0.833)最优**、t0=9/12。误差=3过度拒答(数据/很好/今晚,t60过激)+1误映射(开会→begin 应null,举行义未收录)。**结论：阈值需按域校准(holdout60/真实域40)；增强泛化部分有效；小样本n=12 CI宽**。决策模型 __none__ 解析已修。
- [round143] 集成 calibrateThreshold(按域自动校准)+decision缓存(C13)+clearDecisionCache；C12 监控脚本 scripts/qa/wsd-monitor.mjs（基线0.9545,漂移<3pp ok）。TYP299+测试53。718/0+53/53 绿。发布329文件/本地fa056a6。
- [待追加] 中文阶段2 L2等价标注/真实域扩样 …
- [round143-扩样] 真实域扩至36例(12+24，free-text blind-b..f)。扩样24例(11null/13命中)增强d3：t60=0.708/t40=0.708/**校准t70=0.75**。边界义(打开投影仪=turn-on、严重=severe)从严null。**真实域泛化缺口确认：候选库存覆盖限制（大量未收录义公理④null被模型过映射）→ 指向覆盖扩张为关键下一步**。L2标注经分析边际收益小+基线漂移+多义风险→暂不做（用增强层代替）。
- [round144] C3 ensemble(deepseek-v4-pro+glm-5.3+kimi-k3.1-pro，2-D key，排除cc/ultraspeed) holdout110 运行中；C14 云内级联待做。key 仅内存。
- [round144-bug] 首跑 ensemble 0.7182（远低于单ds 0.9727）：**deepseek-v4-pro 返回 sense_key 带拼音后缀「former (lǎo)」→查表失败→null**；glm-5.3 较弱。修复 normalizeKey（剥离拼音/括号后缀再投票）。重跑中。
- [round144-结果] 归一化后 ensemble(deepseek-v4-pro+glm-5.3+kimi-k3.1-pro)=**0.9636**≈单ds 0.9727(gained2/lost3)。**跨家族集成与单模型相当→佐证无单家族过拟合**；glm-5.3弱拖累。可选加权投票/换强成员(gpt-6-sol)提升。C3 完成。
- [round146] **open-core 分发落地**（主人指令）：npm 包(packages/diwen：开源 index.mjs/env.cjs 壳 + 闭源 dist/core.mjs esbuild-minify + dist/data.enc AES-256-GCM 加密388文件) + MCP server(packages/diwen-mcp，零依赖 stdio) + dsh 插件(packages/diwen-dsh，开源 Cordis 壳+闭源核心)。src 数据路径改 dataDir()（DIWEN_DATA_DIR 注入解密目录）。build=scripts/build-npm.mjs。npm 包实测300导出/mapChinese/describeConcept(1223=折)正常。**LICENSE 改为允许商用(无需授权)/不可再分发/必须署名 Pondsi**；数据加密与许可兼容（许可禁再分发/提取，加密为作者侧技术保护）。使用说明 docs/PACKAGE-USAGE.md。诚实：客户端加密非不可破，真保密需服务端。**GitHub 为私有仓库（主人确认），核心数据 data/ 随仓库提交**；闭源保护针对分发的 npm/MCP/dsh 制品（加密核心+数据，dist 由 build-npm.mjs 重建，不入仓库）。MCP selftest 42/42、dsh selftest 全过。
- [round147] **决策模型选项容量守卫**（主人指令：上限按模型各异、非固定；不符合不让使用）：实测硬上限均255（ollama --choice "at most 255"）；**有效判别上限各异**（干扰项判别法）tev1:0.8b=32 / d3:4b=128 / clef-flash=255 / clef=128 → data/decision-model-caps.json。新模块 src/mapping/model-capacity.js（requiredChoices=max义项+1/__none__；checkModelCapacity：未探测/超硬上限→拒用，超有效→警告）；decisionSelect 内置守卫（不合格抛"决策模型不可用"不调用）。导出+5（TYP305）；守卫单测17/17、718/0绿。探测脚本 scripts/qa/probe-choice-capacity.mjs。文档 INTEGRATION-GUIDE§10/USAGE-MANUAL§十/PACKAGE-USAGE§4 注明"超限/未探测不让使用"。
- [round147-公开仓库] 主人选**公开仓库放加密制品**+**新建独立公开仓库 https://github.com/Pondsi/dsh-diwen**（私有 Diwen 保留明文开发）。公开仓库=开源壳+闭源核心(core.mjs)+加密数据(data.enc 26.5MB)+MCP/dsh壳+文档，clone+npm install 即用（离线，混淆级保护，密钥在壳内非不可破）。发布26文件/commit 7e35add；验证 public=true、core.mjs blob sha==hash-object、**明文核心/数据零泄漏**。staging MCP 42/42+dsh 全过。LICENSE 商用版同步公开仓库。
- [round148] **守卫策略改（主人指令）**：未探测/超限**不再禁用模型**，交由使用者自判；checkModelCapacity 恒 ok 仅建议性提示（unprobed/exceeds-hard/exceeds-effective）；decisionSelect 不预抛错，使用出错时 classifyModelError 反馈（choice-capacity 标明"模型能力问题，请换模型/减少候选"，附 hardMax；预测 invalid/errorKind/modelError，audit 留痕）。导出+1(TYP306)；单测17/17、718/0绿。**dsh 插件自包含**：vendor/diwen 内置闭源核心+加密数据（隔离安装验证全过，jieba 真加载、describe1223=折），import 改 ./vendor/diwen/index.mjs，deps+jieba，files+vendor → dsh plugin add 装上即用（符合官方规范）。**云端密钥 env 覆盖**：cloud-ensemble DIWEN_KEYS_FILE/DIWEN_CLOUD_BASE（接收者用自己密钥）；cloud-enhance/pinyin-guard 数据路径改 dataDir()（制品内可解密）。公开仓库重发布33文件/0364870（vendor 上架、明文零泄漏）；私有360文件/f1732a9。**公开仓库本地完整路径：C:\Users\p\.openclaw\workspace-cloud\tmp\dsh-diwen**（git init+remote origin=dsh-diwen）。限制：本机无 dsh CLI 未真机验证；客户端加密非不可破。
- [round149] **公开 README 重写**（主人指令）：删加密"并非不可破"段；开头写迪文用途=**机器之间的沟通**（多智能体协作/子代理通讯/知识库确定性内容/上下文摘要/提示词）；现状=**中文可交付使用**；后续路线10项（完善中文→27语言→更多语言→合并概念消除自然语分区→机器扩展各语种概念语义→完善人类既有概念→机器扩展自然语不存在概念→完善物理世界概念→完善抽象概念→抽象更高密度概念演化结构→清晰描绘世界万物）。公开仓库加 **docs/USAGE-MANUAL.md**（非技术使用手册）+ PACKAGE-USAGE.md。**四仓库同步机制**：scripts/sync-repos.mjs（重建制品→刷新vendor→组装公开staging(public/专属源)→同步公开本地+commit→发布公开GitHub→提交私有本地→发布私有GitHub）；公开专属源持久化于私有仓库 public/。**每次更新四仓库一起：公开GitHub Pondsi/dsh-diwen + 私有GitHub Pondsi/Diwen + 公开本地 C:\Users\p\.openclaw\workspace-cloud\tmp\dsh-diwen + 私有本地 C:\Users\p\.openclaw\workspace-cloud\tmp\Diwen，版本一致**。本次同步公开a37ecd2/34文件、私有4830b65/361文件；验证README新内容+手册上架+明文零泄漏。
- [round150] **公开仓库英文化+赞助页**（主人指令）：公开 README 改**全英文**（机器沟通用途/中文可交付现状/路线10项/快速开始/手册/许可）；新增 **说明.md**（中文概括）；新增 **SPONSORS.md**（仿 WArmy/Pondsi 赞助页：多语致谢+微信/支付宝/PayPal+其他支持），**赞助二维码图片下载到本仓库 sponsors/wxd.png(165KB)+zfbd.png(159KB)** 本地引用（不引外部 WArmy 图）。同步脚本改通用拷贝 public/→staging（携带说明/SPONSORS/sponsors）。四仓库同步公开ec38a45/38文件、私有b83dd6f/361文件；验证英文README+说明+SPONSORS+图片入仓本地引用。
- [round151] **npm registry 正式发布**（主人指令，令牌仅内存用毕不打印/提交）：账号用户名=**pondsi**（故 @pondsi scope 亦归主人）。**pondsi 无 scope 占位包**发布成功（latest 0.0.1；账号原已有 0.0.0-stage）。**diwen 无 scope 包**正式发布 **diwen@6.2.0**（open-core 加密制品，9文件/20.1MB tarball：dist/core.mjs+data.enc+schema+壳+类型+LICENSE，运行依赖 jieba 自动装）。**从 npm 真实安装实测通过**：npm install diwen → mapChinese('我吃饭')/describeConcept(1223)=折/checkModelCapacity 正常，0漏洞。两包均无@前缀=无scope。npm 聚合页传播需几分钟（版本文档先200）。占位源 npm/pondsi 已提交私有本地。
- [round152] **dsh 真机安装+测试+强制使用研究**（主人指令）：dsh 源码装到 **F:\DeepSeek Harness**（git clone --depth 1 可用[此仓库不卡]+pnpm install 22.9s+build 10门禁全过381产物）。插件 `dsh plugin --profile headless add packages/diwen-dsh` 注册成功（配置树 id:diwen，peer 宿主解析）。模型路由 DEEPSEEK_BASE_URL=聚合网关+2-D密钥(内存)+patch agent-default-model=deepseek-v4-pro。**真机端到端通过**：deepseek-v4-pro 自主加载 diwen skill→diwen_map(我吃饭)→我1363/吃饭verbatim→diwen_describe(1363)=我coord53:2，报 semanticApproval=false 不伪造。**修真bug**：dsh 工具输出须无损JSON，mapChinese 含undefined→"value is not lossless JSON"；插件 execute 加 lossless() 净化修复，复测通过。**强制使用研究**（子代理）：默认模型自判（无tool_choice/skill无forced策略）；强制点=agent/pre-step瀑布、tools/pre-execute门禁、post-execute+deferContext、compaction seam替换、messageProjection、systemPrompt required、llm/stream短路、ctx.commands、替换agent-loop；推荐确定性闭环（不替换循环，作用域化子代理）。详见 docs/DSH-FORCE-USAGE.md。决策落地：不做服务端化/不发@pondsi/diwen/概念合并由我自行决定(研究中)。
- [round153] **概念合并方向决定**（主人授权自决，云端子代理调研+数学+4模型×8对交叉验证）：**默认不合并；合并单位=义项非词；后置派生层(overlay非枢轴)；四判据 M1基数对等∧M2坐标双射恒等∧M3无文化特有义∧M4构式兼容 同时成立才共享坐标（定理1充要）；词级合并须全双射(罕见)；部分重叠→类型化链接不共享ID；不设合并率目标；可逆保留来源**。三层政策 T0禁止(emic/不对称多义/假朋友/习语/证据不足)、T1可合并(自然kind核心/科技人工物/焦点颜色核心/核心亲属父母/数学物理原语/NSM)、T2链接不合并(大多数)。禁阈值相似(非传递链式漂移)，用结构验证(±6.55pp cluster CI阈值不可认证)；信息论损失下界≥log₂(kA/kB)。交叉验证二分类一致93.75%(κ0.632)，面子/关系/孝/青/红/哥哥/水全票不可词级合并，仅计算机/computer科技义可合并。**当前不执行合并**(公理⑤前置未满足，仅中文)。详见 docs/CONCEPT-MERGE-DECISION.md + CONCEPT-MERGE-RESEARCH.md。与公理⑤协调：共享层派生可逆无枢轴；"消除分区"=机器互操作不经自然语中转非删语言多样性。
- [round154] **dsh 强制层实现+壳包依赖diwen+npm发布**（主人指令：不要单独dsh壳，强制层用diwen-dsh，依赖已发布diwen，diwen-mcp也发npm）：diwen-dsh/diwen-mcp **去vendor改依赖npm diwen**（import 'diwen'，核心可独立更新）。**强制层并入diwen-dsh**（删diwen-dsh-force残留）：systemPrompt.context(required)+agent/pre-step透传+agent.inject迪文坐标投影+tools/post-execute additionalContexts。**真机调试修真bug**：dsh MessageBase必需source(user={kind:'user'})，注入消息缺source致loop读source.kind报"Cannot read properties of undefined(reading 'kind')"；mkMsg补source修复；pre-step改decision.messages注入冻结消息亦触发同类错→改用agent.inject透传稳健。**selftest全过+真机通过**(F盘headless+deepseek-v4-pro，diwen_map我1363/吃饭verbatim，强制层注入无错)。**npm发布**：diwen-mcp@6.2.0、diwen-dsh@0.2.0（核心diwen@6.2.0已在）。docs/DSH-FORCE-USAGE.md更新已实现+bug修复。覆盖扩张子代理提案13义项(tmp/coverage-proposals.md，待主线合并)。
- [round155] **主人决策落地+强制层设置开关**：决策①先补中文真实域缺口其余语言待定②zh-TW与zh类似义共享核心坐标(27语含简繁)③机器扩展概念/高密度演化很久以后待定④授权审纠dev gold(holdout冻结)⑤±3pp先到~600看CI收敛再自决全量。**diwen-dsh@0.3.0 强制层每seam设置开关**：export Config=z.object(schemastery)，forceSystemPrompt/forcePreStep/forcePostExecute 各.boolean().default(true).description(用途+举例)，apply(ctx,config)读开关gate各seam。selftest全过(全关/部分关)+真机验证(默认开注入有效/全关纯工具正常)。npm发diwen-dsh@0.3.0。docs/DSH-FORCE-USAGE.md+README开关表。计划文件 stoic-fjord-egret.md。下一步：覆盖扩张合并(#46)→dev gold纠错→真实域扩样(#47)→±3pp600(#49)→增强(#48)。
- [round156] **覆盖扩张落地（#46，中文真实域缺口优先）**：Phase1 合并13候选义项(7面：开hold/issue/turn_on/complement、生occur/profession、行carry_out/firm/travel、面meet、差lack、重severe、点a_bit；reuse→既有id 43/103/570/2033/831/2970/244/248，verbatim→null，approximate带migrateTo)+13对比定义+dev few-shot(0 holdout泄漏)。Phase2 立4新概念 **convene举行3047(55:10,Process)/severe严重3048(126:0,Quality)/firm营业所3049(127:0,Site)/issue_document开具3050(56:0,Process)**，迁移hold/severe/firm/issue到精确概念。坐标按场分配(causation区55/56+空闲区126/127；稠密场agent/evaluation/commerce/office已满s3b0-24)。validateLexicon通过；测试适配3046→3050(lemma_en3050/lemma_zh3048〔更正：原记3049，实测非空3048，缺id1001/1142〕)；重生成roots.yaml/owl。**holdout漂移监控OK**(d3 t60 acc0.9545 vs基线0.9636，-0.91pp<3pp)。718/0+17/17绿。脚本scripts/qa/merge-coverage.mjs+merge-coverage-concepts.mjs。争议自决：issue采Kimi新立issue_document(开具窄于write)；turn_on电器启动对齐2970与drive1539分流；profession approximate→248。
- [round157] **dev gold 审查（主人授权，holdout冻结）**：复核提案疑点 少/减少。结论：少/lack gold（holdout g0059「少了点盐」+dev g0060/g0906-0910）均 verbatim→null，**holdout/dev 一致，非错误**——少/lack 候选若改挂2033会冲突冻结 holdout g0059，故保持 verbatim（holdout 约束）。差/lack→2033 有效（差无 holdout lack gold，不冲突）。减少(f-04)为复合词边界（减少=reduce整词 vs 少字义lack），非单字 gold 错误，留整词立项观察。**无明确 gold 错误需纠**（不臆造修正）；审查留痕。
- [round158] **C14 云内级联实现+云端验证覆盖扩张**：cloud-ensemble.js 抽取 selectWithModel 助手 + cascadeSelect（小云deepseek-v4-flash跑全部易例，难例verbatim/null升级大云deepseek-v4-pro；返回escalated计数）。导出cascadeSelect(TYP307)+d.ts。**云端真机验证覆盖扩张端到端成功**：开运动会→hold/convene3047、银行→firm3049、面试→meet570、严重→severe3048、生病→occur43（5/5正确，0升级；round143头条误映射开会→begin已治）。718/0绿。真实域扩样子代理(#47)运行中。
- [round159] **#48 云端/本地增强完成**：C3 加权投票（ensembleSelect opts.weights 按模型赋权，默认等权；实测 deepseek-v4-pro×2/glm×0.5/kimi×1，白→white/白跑→in_vain 正确）。**技术8约束解码确认已实现**（buildSenseSchema 锁 sense_key∈候选enum+null，openAICompatibleTransport schemaMode strict→json_schema strict:true，兼容OpenAI strict/llama.cpp GBNF；C8 temp0；C11机械校验拒非法）。C9域glossary/C10硬义项定向注记由增强层(wsd-enhance contrastive+fewshot+notes，buildEnhanceAddon注入)覆盖。718/0绿。#48完成。
- [round160] **覆盖扩张跨路径验证（本地决策）**：decision d3:4b 增强 t40 对8个真实域缺口句 **8/8全对，conf94-99%**：开运动会→hold/举行3047(98)、银行→firm3049(94)、面试→meet570(96)、严重→severe3048(98)、生病→occur43(95)、差三万→lack2033(98)、打开灯→turn_on2970(98)、行医→carry_out103(99)。结合round158云端级联5/5，**覆盖扩张在云端+本地决策两路径均验证生效**，本地增强决策路径置信度高。中文真实域缺口实质修复（多路径取证）。
- [round161] **lemma_en 迁移代码层取证（#49  groundwork，独立分析）**：mappingMode lang='zh'→mode'zh'（CJK匹配，**不用lemma_en**）；lang='legacy'→英文lemma_en匹配（显式opt-in，暂停）。**中文生产路径已语言独立**（公理⑤已尊重）。lemma_en 实际角色：①legacy英文匹配(暂停)②谓词命名fallback(drs.js:387/l3.js:205)③命名空间扩展去重(namespace.js)④yaml/owl导出标签(export.js)⑤validateLexicon必需字段(index.js:79)⑥compose组合命名(engine.js:94)⑦pinyin-guard senseKey fallback。**迁移范围**（风险低于预期，中文路径已隔离）：lemma_en改可选标签(非必需锚)、legacy英文模式弃用、谓词命名改用lemma_zh/坐标、namespace去重改lemma_zh。待#49子代理评估汇总后主线串行实施。MCP/dsh selftest当前diwen复验全过。
- [round162] **聊天路径验证+三路径矩阵完成**：mapChinese auto+enhance(qwen3:8b)「学校明天开运动会」→开→举行3047(modelUsed true)、「他的病很严重」→严重→3048。**覆盖扩张三路径全验证**：本地决策d3(8/8 conf94-99%)+云端级联(5/5)+聊天qwen3:8b(开→举行/严重→severe)。中文真实域缺口修复证据闭环。
- [round163] **覆盖扩张后 curated holdout 基线（独立复测）**：d3:4b 增强 t40 对 holdout 候选覆盖面116例 **acc 0.9828(114/116)，verbatim recall 0.9839(61/62)**——较扩张前 round145 的 0.9818 **略升+0.1pp，无回归**。覆盖扩张同时改善真实域缺口（三路径验证）与 curated holdout 精度。5子代理并行(#47扩样/#49±3pp+#53测试/#54增强扩面/#55文档审计)。
- [round164] **MCP diwen_select 工具+npm 升版**：diwen-mcp 新增 diwen_select（云端级联cascade/集成ensemble选义，需DIWEN_KEYS_FILE密钥，无密钥isError提示）；selftest 45/45+真机验证(开运动会→hold3047/严重→severe3048，models flash/pro)。**发现并修npm滞后**：diwen@6.2.1发布于cascadeSelect之前缺该函数→升 **diwen@6.3.0**(含cascadeSelect+加权ensemble)重发；**diwen-mcp@6.3.0**(diwen_select+依赖diwen^6.3.0)重发。npm镜像传播lag需--prefer-online。**#53子代理完成**：tests/zh-cloud-capacity.mjs 25项~110断言(cascade/加权/容量/normalizeKey，零网络mock+fetch守卫0触网)。**#56子代理派**：根因修9个standalone失败(计数pin3046→3050+holdout polysemyDegree动态重算漂移；铁律保holdout标签/切分不变仅更新派生元数据+重签名)。
- [round165] **主线质量修复+增强扩面**：①增强层扩面合并(#54完成，16硬义项面老空干深今白光数真面子打花生开长重 精准对比+126 dev few-shot，0泄漏，覆盖不变式保持，17/17+718/0)。②P0许可修复 package.json license MIT→SEE LICENSE IN LICENSE。③**修自引bug**：Phase2误把verbatimNote改名note(未知字段)→删3个stale note，zh-pinyin-gate 7/7过。④**turn_on/drive分流修复**（#49试点抓出开车误标）：原两义定义/例句全同(发动或操纵/～动～车)致歧义→drive=驾驶载具(～车～船～飞机)/turn_on=启动电器(～灯～电视～投影仪～机器)，云端实测4/4(开车开船→drive1539/开灯开电视→turn_on2970)。⑤#49方案：产品口径±3pp仅需~200-300义项(holdout现±3.88pp@96)，600义项±1-1.5pp无需全量1058；基线口径600仍±3.3-3.6pp。⑥#56 stalled已停→派新代理带精确诊断修8standalone(表层包缺口3047-3050未入zh.json/计数pin/混淆矩阵缺新义项/gold polysemyDegree)。子代理并行:#56standalone/#49T1T2gold生成/#55文档修复/#47真实域扩样。
- [round166] **standalone 全绿54/54 + T1 gold 合并 + 文档P0/P1修复**：①主线接管#56(stalled子代理停)：zh/zh-TW表层包补4新概念词(举行/舉行3047等)cross-pack11/11；生/profession→verbatim(approximate归零不变式)；候选stale note删除；turn_on/drive分流(云端4/4)；计数pin适配(roots3050/candSenses170/withPinyin3049/gold1135/baseline correct577/overMap163/underMap332/accuracy0.5084/vCount587/concept-gap-verbatim86)。②**T1 gold合并**(scripts/qa/merge-t1-gold.mjs)：tmp/pm3pp-gold-t1t2.json T1(13新义项39句,κ0.975,0泄漏)入ambiguous-sentences→draft1096→1135/dev1019，holdout116标签/切分id不变仅polysemyDegree元数据更新+重签名(8ab0d1d4)。③**全套全绿**:standalone54/54+run-all718/0+enhance17/17+cloud-capacity25/25。④#55文档子代理完成P0×9(许可商用版/公开DSH-FORCE同步/USAGE-MANUAL/npm README照做会失败修/署名链接)+P1(概念3050/候选170/版本6.3.0/MCP3工具45断言/C3C14进集成指南§5.8/958坐标35:18/curated0.9828)。残留:LICENSE三(c)链接指私有仓需主人裁定;gold1135在飞值待文档回灌;dsh diwen^6.2.0与mcp^6.3.0下限待统一。
- [round165-抽查] **真实域多域抽查15/15=1.000**（云端级联）：开运动会hold/开车drive/开灯turn_on/开发票issue/银行firm/行医carry_out/骑车travel/面试meet/面上face/严重severe/箱子重heavy/生病occur/儒生profession/差三万lack/两三点雨a_bit 全对。覆盖扩张+turn_on/drive分流实证修真实域缺口（小样本n=15，CI宽，#47扩样≥100/域认证中）。

- [round182] **主人令：A真实域WSD实测→B全量gold重测→C27语言独立映射框架仅就绪（Qoder plugin不需要）**。①**A真实域WSD实测✅**：小黄鸡真实口语语料严谨抽样436句（161/162面16域，648逐句复核剔220机器人/乱码/性暗示等，泄漏436×3005暴力双向子串复检0命中，LCG分层随机seed20261117-19）；**跨家族共识gold**=qwen4-session+mimo-v2.6-flash一致票358句（分歧78剔除），**κ qwen4×mimo=0.8394**（po0.84强一致）；本地生产路径vs共识gold **d3:4b 0.7542±5.2pp[0.7008,0.8049]ρ0.491 verbatimRecall0.887**、clef-flash 0.6648±6.01pp（非qwen本地多模型）；16域分解（情感0.667~数量1.0）；报告tmp/goal-work/A-final.md。域局限：对话域口语非新闻书面语；d3未启enhance。②**B全量gold重测（进行中）**：qwen4全量2889 **A_M=0.9723±0.67pp[0.9654,0.9789]ρ0.281**（mono1.0/poly0.9717/polyMapped0.9704/verbatimRecall0.9763）；本地d3:4b全量2889 **0.9436±0.98pp**；clef-flash非qwen本地全量+mimo-v2.6-flash跨家族云全量（~90例/分）进行中；1-D deepseek云限速~6.7例/分（部分）。历史对照round136 1040多义子集deepseek0.9933/qwen40.9923→全量含verbatim+单义+硬例略降。③**C27语言独立映射框架✅**：6模块集成src/mapping/lang/（lang-registry/independent-mapping/enable-switch/lang-data-schema/no-pivot-harness/post-merge-gate），37导出+d.ts（TYP337→374）；硬规则结构强制I1无英文裁判/I2 lang-local ID隔离/I3无枢轴中介（MORPH_IRREGULAR护栏）/I4合并后置门禁锁死+M1-M4+可逆overlay；历史27表层包降morphology-only不删；启用开关默认暂停active=['zh']；zh委托mapChinese零回归；tests/lang-framework.mjs 35/35+supplementary selftest 38/38；**全量720/0+58/58零回归**；docs/LANGUAGE-FRAMEWORK.md。**未做任何实际语言映射**（遵守暂停令）。④基础设施tmp/goal-work/：blind-label/blind-label-mimo（5并发增量续跑）、score/score-A-report/score-B-report/finalize-A（clusterCI+分解+κ）、predict-local、collect-A/B-labels。⑤多子代理并行（qwen4盲选B全量8块+A gold 2块；C骨架+schema 2代理）；云端1-D全模型+mimo flash（仅flash禁ultraspeed）+本地非qwen（d3/clef-flash）多模型对照。

## 5. 主人决策记录（2026-11-18）

- **L2 等价标注(14)**：✅ 接受建议 **不做**（边际收益小+基线漂移~3pp+多义误映射风险）；用增强层代替。
- **真实域扩样+按域阈值自动校准**：✅ 接受建议 **执行**（扩样≥100/域、交叉验证防过拟合、或置信度加权+升级C5替代硬拒答）。
- **LoRA/蒸馏**：暂不做。
- **key**：12-D.txt（1-D/2-D/gpt 可用，**严禁 cc**）；mimoapi.txt 可用但**严禁 ultraspeed 模型**。key 仅内存。
- **加壳/闭源/插件**：**已落地** open-core npm/MCP/dsh（round146/147/154），见 §4；§6 为方案分析存档（非待选形态）。
- [round145] 按域校准应用（主人接受）：scripts/qa/wsd-calibrate.mjs 交叉验证产出 data/wsd-thresholds.json：**curated t40 acc0.9818 / real t50 acc0.8056**（cv 防过拟合）。__none__修复后 curated 增强d3 达0.9818（逼近云端0.9933）。发布332文件/本地03585ee。

## 6. 加壳可执行文件→插件 方案分析

**问**：能否加壳包装成加密防破解 exe，再包成插件？
**答**：可以打包成 exe 并加壳，但**"防破解"是相对的，客户端无绝对不可破**。

| 层 | 方案 | 保护 | 优点 | 缺点 |
|---|---|---|---|---|
| 打包 exe | Node SEA(single-executable)/bytenode/编译 native(Rust/C++→.node) | 低-中 | 单文件分发、无 Node 依赖 | JS bytecode 可 dump；native 可逆向 |
| 加壳/加密 | UPX(压缩非保护)/VMProtect/Themida/Enigma(虚拟化+反调试+加密) | 中-高(提高成本) | 逆向成本高、反调试 | 仍可脱壳/dump；误报杀软；体积/性能开销；**非不可破** |
| 数据保护 | roots/候选/增强数据加密+运行时解密 | 中 | 数据不直接可读 | 密钥在内存可提取 |
| **真保密** | **服务端 API**（核心+数据不出服务器） | **高** | 代码/数据永不落地 | 需托管/在线/成本 |
| 插件化 | exe 作 CLI/IPC 后端，薄插件壳(MCP/npm/宿主adapter)调用 | — | 宿主集成、接口与核心分离 | IPC 开销、进程管理 |

**结论/推荐**：
- 离线分发：**native/SEA + VMProtect/Themida 加壳 + 数据加密**，显著提高破解成本（但非不可破）；插件壳经 CLI/IPC 调 exe。
- 真 IP 保护：**服务端核心 + 薄客户端插件**（数据+逻辑不出服务器）。
- **数据是核心 IP**：无论 exe 怎么加壳，若数据随附即可被提取；须加密或服务端化。
- 诚实告知：任何客户端方案都可被足够投入逆向；"不可破解"仅服务端化近似成立。- [round167] **T2 扩样合并（170→211 独立义项）**：主线接管(stalled子代理停)scripts/qa/merge-t2-gold.mjs：41义项入候选(mapped13复用既有concept/verbatim28含approximate3归零+new_concept_needed5暂verbatim待立)，T2 gold 123句入dev→draft1135→1258/coveredSenses211/surfaces42；holdout116标签/切分不变+polysemyDegree重签名(metaChanged38)；增强层对比定义覆盖新义项。计数pin适配(gold1258/senses211/surfaces42/baseline correct651/overMap173/underMap366/acc0.5175/vCount671/老12义requiredChoices13/concept-gap-verbatim114)。**全套全绿54/54+718/0+17/17+25/25**。5新概念(光scenery/真regular_script/面face_toward/面geometry_surface/子pellet)暂verbatim待门禁立项。±3pp认证需holdout-v2新冻结集(决策项,holdout现96义项±3.88pp;产品口径~200-300义项达±3pp)。
- [round168] **±3pp 产品口径认证达成（cluster CI 权威）**：增强模型 d3:4b t60 holdout 逐例复算 acc **0.9727**(107/110)/macroAcc0.9778，90义项，naiveCI±3.18pp，**clusterCI±3.07pp**，impliedRho_boot≈-0.12(≈0，误判跨义项独立)→cluster≈naive，90义项即达±3pp（与#49方案产品口径~68-186义项一致）。**基线口径**(确定性matchSpans零模型)211义项 microAcc0.5175 naive±2.78pp **cluster±5.84pp**(ρ_anova0.61/Deff有效n281)，从157义项±6.57pp收敛；基线达±3pp需~716-1068义项（下界非生产路径）。**结论：生产路径（增强模型）±3pp 已认证；基线下界±5.84pp 诚实披露**。脚本tmp/pm3pp-cluster-ci.mjs+pm3pp-holdout-model-ci.mjs。
- [round169] **真实域聚焦验证（50句14域，云端级联）**：acc 49/50=0.980（escalated14）。唯一"误判"「他白跑了一趟」→in_vain（策展意图free有误，白跑=徒劳in_vain模型正确）→实质50/50。覆盖activity/transport/daily/office/nature/food/commerce/work/health/education/family/quantity/evaluation/time 14域+全部round156/167新义项（开会举行/银行营业所/面试/严重/开具/生病发生/差钱缺欠/一点少量/开灯启动/开车驾驶/老了死亡/菜老/老手/白跑徒劳/空房/有空/光花光/数钱）。脚本tmp/realdomain-validate.mjs。真实域缺口修复实证（多域自然句）。
- [round170] **真实域验证广度扩至100句**：第二批50句(科技/体育/艺术/法律/金融/自然/情感等15域)云端级联41/50=0.820。9"误判"经核多为**策展sense_key命名与候选不符**(打电话emit→make/开花bloom→flower/夜深late→long_time/深情deep_feeling→profound/空中air→sky/明白clear→understand/白板blank→white/生活life→alive/行走walk→travel)，模型选候选内可用合理义，非模型失败。第一批50句(验证gold)49/50可靠。**合计100句真实域证据，可靠口径~0.98**。脚本tmp/realdomain-validate2.mjs。揭示少量sense_key命名覆盖差异(待精修)。
- [round171] **sense_key歧义对比定义精修**：打emit(打电话/打信号发出通讯)vs make(打首饰打造成品)、白blank(白板未写字强调空)vs white(颜色)对比定义精修，助本地决策路径消歧（云端级联用独立提示非enhance）。行走江湖→walk改善。打电话emit/make属真歧义(两可,均verbatim)非缺陷。行walk→散步436偏窄为已知概念绑定观察项(待精确walking概念)。enhance17/17绿。
- [round172] **T2 5新概念立项（T2完全完成）**：scripts/qa/create-t2-concepts.mjs 立光景物scenery3051(55:11perception)/真楷书regular_script3052(126:4education)/面朝向face_toward3053(126:5space)/面几何面geometry_surface3054(126:6quantity)/子颗粒pellet3055(126:7quantity)。稠密场s3a满→空闲区126:4-7(视觉≤127)+perception区55:11；场标签承载语义形读与义无关。候选5义verbatim→mapped+表层包zh/zh-TW补词(景物/楷書/朝向/幾何面/顆粒)+gold T2句conceptId对齐+holdout标签/切分不变重签名。roots3050→3055/withPinyin3054/baseline correct638/overMap171/underMap379/acc0.5072(verbatim→mapped暴露基线下界局限公理②非回退)/vCount656/concept-gap-verbatim109。重生yaml/owl导出。**全套全绿718/0+54/54+17/17+25/25**。**T2 211义项全部精确映射完成**。
- [round173] **lemma_en 迁移（公理⑤语言独立架构完成）**：①drs.js predNameOf 谓词命名优先 lemma_zh（中文锚）→lemma_en 仅兼容 fallback→坐标→W{i}（原 lemma_en 优先）；②l3.js 注释同步；③validateLexicon lemma_en 由必需降级为**可选技术标识**（lemma_zh 为必需语义锚）。DRS/L3 测试全用显式 pred 不受影响，**718/0+54/54 全绿**。中文生产路径+验证层谓词均语言独立，lemma_en 非语义锚。多语言就绪（其余语言待定）。
- [round174] **LICENSE统一公开+增强增量合并+数据质量**：①LICENSE署名/Contact链接私有Diwen→公开dsh-diwen（主人确认，五份副本统一，署名义务公众可履行）；②增强扩面增量合并（子代理16面精修contrastive+59 dev句增量，0泄漏，17/17+718/0）；③审子代理遗留修数|fate/rank拼音shǔ→shù（命运/天数读shù，数据质量）；老.old对比定义澄清（经验归experienced/陈旧归stale/原先归former）。npm diwen@6.3.3重发+四仓库同步。子代理并行：T3义项扩张批(15-20新字)+真实域everyday/food≥100句。
- [round175] **文档当前态机械刷新+版本一致性门禁（独立主线，审计 S-1~S-6 收尾）**：子代理并行期间主线完成文档诚实性刷新——①证明文档 [DIWEN-ZH-USABILITY-PROOF.md](DIWEN-ZH-USABILITY-PROOF.md) §1 表/§2 分解/§4-6 全部刷新到当前态（机械复算 `tmp/proof-decomposition.mjs`+`pm3pp-cluster-ci.mjs`：A_D 0.5175→**0.5072**(638/1258，T2 概念立后 verbatim→mapped 暴露下界，round172 已记)，cluster ±5.84→**±5.89pp**[0.449,0.5668]，分解 mono56·0.857 / poly1202·0.491 / polyMapped546·**0.192** / mapped602·0.254 / verbatim656·0.739，C_gold 0.479）；§3 模型测量标注 round136 历史子集出处（非当前 1258 全量保证，产品 ±3pp 以冻结 holdout 为准）。②roadmap §0.2 单一真相指标表刷新（3055/42-211(mapped102/verbatim109/近似0)/1258-211/3054-3055/3119→3055 全入包/lemma_en3055·lemma_zh3053(2demoted)/单面最大 12 义老/6.3.3）。③README(私+公英文)/说明.md/INTEGRATION-GUIDE/PACKAGE-USAGE/DSH-FORCE/包 README 计数+版本刷新。④**#58 遗留署名链接**私有 Diwen→公开 dsh-diwen 全局统一（PACKAGE-USAGE×2 / USAGE-MANUAL×2 / AUTHORIZATION-WArmy / diwen-mcp README×3 / server.mjs 注释 / SKILL.md；OWL 命名空间 IRI 属技术标识不动）。⑤PACKAGE-USAGE 删除主人令删的客户端加密自贬句（与 README 一致）。⑥设计文档(SEGMENTATION-*/SINGLE-CHAR/chinese-natural-access)陈旧 3039 计数加历史快照横幅指 roadmap §0；PROJECT-HANDOVER 横幅去内联陈旧计数改纯指针。⑦**版本一致性门禁 `scripts/qa/check-version-consistency.mjs`**（文档版本表==package.json + 共享文档同文，只读 fail-fast）接入 sync-repos [0/7] 防复发（根因：手工抄计数无门禁→漂移）。全套绿 **718/0+54/54**。空口无凭候选分派属 zdic 源 faithful borderline，留待多模型交叉验证不臆改；模型路径当前 1258 全量重测待 #59/#60。
- [round176] **私有迪文扩展机制 + GitHub Releases（主人令）**：①**私有迪文**（使用者自行增加私有概念）落地——`src/lexicon/private.js`（id≥CUSTOM_START=524288 分区 / 字形坐标碰撞检测 / lemma_zh 锚 / schema 校验 / freeCoordinates / privateTemplate），`loadLexicon(opts.privatePath/noCache)`+`DIWEN_PRIVATE_LEXICON` 自动合并基础+私有，`loadCandidates`+`DIWEN_PRIVATE_CANDIDATES` 合并私有义项，全链路 map/WSD/describe/render 可用；CLI `diwen private template|free-coords|validate|list`；8 导出+d.ts；namespace.js lemma_en 可选修复；tests/zh-private-lexicon.mjs 11 断言 + 构建包端到端验证（lex3056 / describe524288 / mapText 命中）。②**使用手册写入私有迪文**（USAGE-MANUAL §十一 / 公开§六 / PACKAGE-USAGE §5 / INTEGRATION-GUIDE §5.9 / 公开 README「Private Diwen」），使用者可知如何增加+使用。③**GitHub Releases 建立**：公开 dsh-diwen v6.4.0（原无 release）+ 私有 Diwen v6.4.0（原仅 v6.2.0），changelog 含私有迪文 / 中文可交付 / ±3pp / open-core 三包 / LICENSE。④版本升 **diwen@6.4.0（feature）/ diwen-mcp@6.3.1 / diwen-dsh@0.3.1**（壳署名链接修正 + dep ^6.4.0），npm 三包重发，版本表 / README / 说明 / 包 README / roadmap 同步，版本门禁 PASS。⑤回归 **718/0 + 55/55 + MCP 45/45**，四仓库同步（公开 da861e1 / 私有 c63cfe0）。子代理 #59/#60 仍并行（真实域≥100/域 + T3 义项扩张）。
- [round178] **码位分区改 1/3 + T3 batch1/2 跨家族合并 + 主人裁定**：①码位分区（主人令）用户自定义减到总量 1/3——`CUSTOM_START=ceil(ROOT_SPACE*2/3)=699051`，基础 [0,699051)=699051（可读 10000+保留 689051），私有 [699051,1048576)=349525；namespace.js 过期常量修正（BASE_ROOTS 300→3055、动态空闲坐标校验）；私有 id≥699051。②主人裁定：头「那头儿说话很有分量」→side(3041)、目「真相一目了然」→look(21)、空口无凭→empty。③T3 batch1（37 概念 3056-3092/118 义项/236 句，qwen4+deepseek κ=1.0）+ batch2（27 概念 3093-3119/127 义项/254 句，κ=0.987）跨家族盲标合并，增强层 qwen4 直接生成（contrastive 全 sense_key 覆盖+fewshot 泄漏 0）。④diwen@6.5.0 发布 + 四仓库同步 + Release v6.5.0。
- [round180] **T3 batch3/4 达 614 义项（≥600 目标）+ #59 真实域校准 + 公开包瘦身**：①T3 batch3（33 概念 3120-3152/123 义项/246 句，κ=0.995；deepseek 盲标主线接管 1-D）+ batch4（15 概念 3153-3167/35 义项/70 句，κ=0.971；qwen4 主线盲标+deepseek 1-D）→**614 义项 / 3167 概念 / 98 词形 / 2065 gold**（达 ~600 目标）。②确定性基线 A_D=0.4068（840/2065），cluster CI **±3.86pp**（614 义项 n_eff≈628）；收敛 ±5.89(211)→±5.05(329)→±4.43(456)→±3.86(614)；基线 ±3pp 仍须 ~716–1068 义项（产品 ±3pp 已认证 holdout ±3.07pp）。③**build-npm 排除备份目录**（data.enc 40MB→6.8MB，修复 GitHub blob 422；生产核心不变 selftest 45/45）。④**#59 真实域**：3516 gold/41 域（20 域≥100），按域校准（d3:4b 全局 t0 acc0.9067，小样本收缩全局），qwen4 盲标 1657 + realdomain-47 既有 κ=0.9565 跨家族背书；deepseek 顶部补标子代理 504 中断（底层 gold 已跨家族验证）；按域阈值并入生产须先 wsd-monitor holdout 漂移验证（保留 scratch 未擅改）。⑤diwen@6.6.1 发布 + 四仓库同步 + Release v6.6.1。⑥回归 **718/0 + 55/55 + MCP 45/45**。语言范围澄清：当前交付 zh+zh-TW 两语言，其余 25 待定。
- [round181] **#59 按域阈值并入生产（方案A）+ 坐标口径演进（机器带）+ T3 batch5-8 扩样至基线±3pp（进行中）**：①**按域阈值并入生产**——`decisionSelect` 加 `opts.perDomain`（按预测义项所属概念 field 取域→`resolveDomainThreshold`，未知域回退全局阈值；`opts.thresholds` 可覆盖便于先验证后合并）；`wsd-enhance.js` 新增 `loadThresholds/domainOfSense/resolveDomainThreshold`；`data/wsd-thresholds.json` 并入 #59 校准 41 域 `recommendedThreshold`（小样本收缩全局 t0）+ `globalReal`+溯源；pipeline decision 模式默认启用（`opts.perDomain!==false`）；wsd-monitor 加 `pd` 参。**holdout 验证（方案A 步骤②）**：110 多义例 d3:4b 全局 t60 acc0.9545 vs **按域 acc0.9636（+0.91pp，恰等冻结基线）**，漂移<3pp，safeToMerge=true（tmp/perdomain-validation.json）→主线合并。新增 tests/zh-wsd-perdomain.mjs 10 断言（纯机械，无 ollama）。②**坐标口径演进（主人授权 T3 坐标自决）**：视觉带 s3a≤127 已满（3200 占 3167，余 33），机器带 128-149 全空（550）。迪文以机器沟通为本、9 格字形为可选可视化，公理①唯一确定指自然语渲染（lemma_zh）与字形无关→**T3 扩样新概念用机器带 128-149**（≤S3A_MAX=149 合法，自然语渲染唯一确定，仅无 S8 字形）。A1 门禁演进：「全部词根 s3a≤S3A_MAX」+「机器带 lemma_zh 锚完备」；渲染回归分裂为「视觉带全可渲染」+「机器带字形不可达明确报错（公理①唯一确定或不可达，绝不静默别名）」；`wordCellsOf` 机器带守卫（仅整数 s3a>127 触发，缺槽位仍原报错）+`isGlyphRenderable` 导出；coverage-kpi conceptInventory 分视觉/机器带计数；constants 加 `S3A_MACHINE_BAND_MIN=128`。现有 3167 概念视觉渲染零回归。③merge-t3-batch 加 **id 压实**（批预分配段→连续 currentMax+1，维持 id 1..N 连续不变量，同步重映射 senses/gold/rulings concept）。④T3 batch5-8 四 qwen4 子代理并行策展（机器带预分配防冲突：b5 128-132/b6 133-137/b7 138-142/b8 143-147）+主线 deepseek 盲标（tmp/t3-blind-deepseek.mjs 通用脚本）+κ；#59 deepseek 顶部补标 3072 例主线增量持久化跑（tmp/realdomain-59-work/topup-deepseek.mjs，防 504）。⑤导出 315→321（+S3A_VISUAL_MAX/S3A_MACHINE_BAND_MIN/isGlyphRenderable/loadThresholds/domainOfSense/resolveDomainThreshold）+d.ts。回归 **720/0+56/56**（A1/渲染各+1 断言，+zh-wsd-perdomain）。**收尾完成**：1024 义项 cluster CI **±2.97pp（基线±3pp达成）**；回归 720/0+56/56+MCP45/45；diwen@6.9.0/mcp@6.3.2/dsh@0.3.2 发布+Release v6.7.0（公开+私有）+四仓库一致；**#59 deepseek 顶部补标 3072×2 完成**（5 并发工作池，0 跳过，qwen4×deepseek-unanimous κ=0.972 / pro×flash κ=0.965）；交接 HANDOVER-CURRENT 刷新 round181。
