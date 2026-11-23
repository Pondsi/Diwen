# 逼近 ~10⁵ 全量策展：4 缺陷治理 + 门控安全扩张 + 发布方案（round186-续）

> **用途**：主人令「全量策展完→按 4 缺陷方案后处理→验收→发布→全程文档化」。本文档记录 4 缺陷解决方案（研究+落地）、门控安全扩张的工程细节、全量策展后处理清单、验收与发布 SOP、踩坑教训，备后续会话/发布使用。
> 口径：semanticApproval=false；扩张概念入 bulk 待验（非审定核心）；27 语言暂停。
> 当前里程碑：**roots 64166**（26257→64166，+37909），run-all 720/0 + standalone 62/62 全绿，发布 6.14.0。

## 1. 四缺陷解决方案（研究 + 实测 + 落地）

### ① 质量稀释（模型定义泛泛/臆造/循环）
- **研究**：Data-Juicer(Apache-2.0)/SelfCheckGPT(MIT)/text-dedup/OpenCSG 中文分类器；**词典学规则可靠**（无现成循环释义分类器）。
- **实测**：36677 草案真缺陷仅 **2 条(0.01%)**（数字垃圾/过短）——模型(chuangyeyu/Qwen3.6-35B-A3B)定义质量高。
- **落地**：`scripts/qa/fullcoverage/quality-gate.mjs` `qualityReject`（merge 接入）——精确判据：定义==词头(循环)/纯泛无种差(一种事物)/同义反复 bigram Jaccard≥0.7/纯中文<4字/英文泄漏。误拒 0.01%。
- **教训**：初版 `一种X<14字` 过激（误拒「一种白细胞/一种电磁波」标准定义）→ 改精确（仅纯泛无种差）。

### ② 专名/术语误判膨胀
- **研究**：jieba posseg(nr/ns/nt/nz)、THUOCL(地名44804/人名13658 MIT)、Wikidata(P31)。
- **实测**：**模型类型判定可靠**（验证 100%：北京/李白/唐朝→proper），merge 已 proper→verbatim。THUOCL/后缀启发式**过度误判**（万古=地名亦普通词、商业银行=普通词）→增错。
- **落地**：**专名由模型处理**（类型分类 + 公理④verbatim），启发式硬门**弃用**（`isProper` 仅存高精度机构后缀，不覆盖普通词）。术语（光合作用/二氧化碳）无机构后缀+不在专名表→保留 content。

### ③ 评测门压力（新 lemma 遮蔽 gold span）
- **落地**：merge `shadowsGuard`——新 lemma 若命中 eval(mapping-eval)/holdout(zh-sense-gold-holdout)/**v7 跨包句(人喝水/人が水を飲む/das Wasser ist kalt/Wasserflasche)** 则跳过立概念 → 保 MAP 召回 + 中日同概念集零回归。`gateSkipped` 计数留痕。

### ④ 单一源风险
- **研究**：mapull ∪ chinese-xinhua(均 MIT)；THUOCL/CC-CEDICT/Wikidata 增量。
- **实测**：79% 已策展词也在 xinhua（强交叉确认）。
- **落地**：merge `multiSource` 溯源统计（mapull+xinhua 双源确认计数）。未硬门（xinhua 偏古语缺现代词）。

## 2. 门控安全扩张工程（踩坑教训）

扩张合并脆弱，本轮修复的连锁问题（**复现时按此排查**）：
1. **MAP 召回回归**（首轮合并 0.9472<0.95）→ `shadowsGuard` 保护 eval/holdout 句。根因：新 lemma 经最长匹配遮蔽 gold span。
2. **跨包一致性**（v7「人喝水」vs「人が水を飲む」概念集不一）→ guard 加护 v7 句 + **移除 offending 概念**（喝水 63240）。
3. **id 连续性不变量**（id 须 1..N 连续无缺）→ 移除中段概念须 **id 压实**（>移除id 全 -1）：`compact-remove.mjs`（更新 roots/surfaces/candidates + 备份 SHA256）。
4. **pin 同步 fragile → 已根治**：原 merge 的 pin 更新是 `oldCount→newCount` **delta 替换**（假设 pin==oldCount），手动改 roots/compact 或 pin 多文件多值分歧时漏 replace → standalone 5 文件失败。**根治**：merge 改为**绝对 pattern 同步**——每次 merge 按 `词根 N 条 / lex.size===N / totalRoots,N / rt.total,N / glyphlessRoots,N / withPinyin,N / lemma_en|zh)).size===N` 等 pattern 直接把所有 pin 设为当前实测值（count/uniqueZh/uniqueEn/glyphless/withPinyin）。自纠错，无需手动。备用手动：`sync-pins-absolute.mjs`（先停监督冻结 roots）。
5. **GitHub token 过期**（x-access-token App token ~1h 过期 → blob POST 401 Bad credentials）：**publish 脚本容错 exit 0 静默失败**，须查 api 最新 commit 核实。**发布前测 token（/user 200）**；批量 blob 偶发 401=二级限速（内容创建 ~80/min）→ **401/403/429 重试 + 降并发 3 + 每 blob 250ms 延时**。Commit 显式设 author/committer=`Pondsi <70358881+Pondsi@users.noreply.github.com>` 保 Contributors 仅 Pondsi（无 bot）。
5. **监督 shell 缺陷**：git-bash 环境 `execSync` 默认 cmd.exe ENOENT → 改 `execFileSync(process.execPath)` 直跑 node 脚本。
6. **监督 run-all 失败未停**（抛错被 catch 吞继续）→ 已修：run-all 失败即 `break` 报警。
7. **data.enc 膨胀超 GitHub blob 50MB**（扩张 75MB）→ **排除待验 bulk(33.5MB dev-only)+draft + gzip**（38.95→29.3MB，base64 39.3MB<50MB）；`build-npm.mjs` gzip + `env.cjs` gunzip。发行核心 = gold+verified+roots+surfaces。

## 3. 全量策展管线（自主运行）

```
curate-local.mjs <model> 4 mapull-new.json drafts-mapull.json   # 本地单线程策展(264723词)
  ↓ (监督每10min)
curate-supervise.mjs <cycles> <interval>                        # 快照→门控合并→抽查→run-all(失败即停)
  # interval 单位：纯数字>180=毫秒、≤180=分钟，支持 90s/10m/1h（scripts/qa/fullcoverage/parse-interval.mjs，
  # 回归自测 parse-interval.selftest.mjs）。踩坑见 §8.1 末「监督间隔踩坑」。
  ↓ merge-fullcoverage.mjs
root 概念 + bulk 候选 + surfaces + exports + pin(+绝对同步)
```

- **门控合并**：shadowsGuard(eval/holdout/v7) + qualityReject(精确) + id 连续 + Unihan 拼音。
- **监督抽查**：每周期 lemma_zh 错配/定义不合格 >5% 即停报警（模型胜任力持续守卫）。
- **模型**：chuangyeyu/Qwen3.6-35B-A3B-IQ3_M:latest（think:false /api/chat format:json / 单线程）。

## 4. 全量策展完后处理清单（SOP）

1. **停止** curate-local + curate-supervise（TaskStop / kill 对应 node）。
2. **最终合并**：`cp drafts-mapull.json drafts-local-mapull.json && node merge-fullcoverage.mjs`（guard 生效）。
3. **绝对 pin 同步**：`node sync-pins-absolute.mjs`（若 pin 失配）或确认 merge 已同步；核对 count/unique/glyphless/withPinyin 实测值。
4. **4 缺陷复查**：
   - 质量：抽样 content 定义 faithful/纯中文/非泛泛（`qualityReject` 已滤；抽 5% 人工式核对）。
   - 专名：抽样模型 proper 判定（北京/李白类）正确；术语（光合作用类）保留 content。
   - 评测门：run-all MAP/HOLDOUT 紧门 + v7 跨包绿。
   - 多源：`multiSource` 覆盖率高（xinhua 交叉）。
5. **验收**：`node tests/run-all.js`（720/0 + SELFTEST OK）+ `node tests/run-standalone.mjs`（62/62）+ `node scripts/build-npm.mjs`（data.enc gzip <50MB base64）+ 构建包 loadLexicon 冒烟。
6. **发布**：版本 bump（patch/minor）→ `check-version-consistency` → `sync-repos` → `npm publish packages/diwen`（token 仅内存）→ `create-release.mjs vX` → 线上 tarball 冒烟（registry 传播 lag ~20min，直连 registry API）。
7. **文档**：更新本文档 + HANDOVER-CURRENT + zh-sense-approvals（代批签署）。

## 5. 验收门（恒守）
- run-all **720/0** + SELFTEST OK；standalone **62/62**；typecheck exit0。
- 零回归：MAP recall≥0.95 / F1≥0.79；HOLDOUT F1≥0.74；v7 中日同概念集；id 1..N 连续；无重复词形（按 demoted 计唯一）。
- data.enc gzip base64 <50MB（GitHub blob）。
- holdout(zh-sense-gold-holdout 116 条+mapping-holdout) 冻结不动。
- semanticApproval=false；扩张入 bulk 待验。

## 6. 关键文件
- 治理：`scripts/qa/fullcoverage/{quality-gate,curate-local,curate-supervise,merge-fullcoverage,compact-remove,sync-pins-absolute,prep-mapull}.mjs`。
- 词源：`tmp/fullcoverage/{mapull-word,mapull-idiom,xinhua-ci,thucol-diming,thucol-people}.json|txt`（mapull/xinhua/THUOCL 均 MIT/CC0）。
- 渲染：`src/mapping/render-expr.js`（A-F）+ `docs/{AXIOM1-QUOTIENT-RENDERING-PROOF,RENDERING-UNIFIED-ENERGY-PROOF}.md`。
- 构建：`scripts/build-npm.mjs`（gzip data.enc；排除 bulk/draft/备份）。

## 7. 预计时间（基于实测速率，历史参考）
- 全量 264723 词：curation ~6700 词/h → ~40h；newConcepts ~750/周期(10min) ~4500/h，随复用递减。
- 达 roots ~10⁵：约 10-18h（乐观/现实）。全量策展约 40h（含非常用/专名/术语）。
- 全自主（后台），主线每 2h 重启监督。

## 8. 语义场塌缩缺陷（2026-11-22，监督门禁捕获）

**现象**：`run-all` 的「每场规模 ≥1（上限 100000）」失败——`abstract1 = 100,411`；监督自动停止合并。

**根因**（单点）：`curate-local.mjs`（mapull 本地策展）的提示**从未要求 `field`**（云端 `curate-worker.mjs` 第 41 行有要求），normalize 回落 `field:'abstract'` → merge `resolveField` 把 `abstract` 映射为 `abstract1`。于是 mapull 全量新概念挤进一个场：**93,129 个概念塌缩**。

**波及已发布版本**：HEAD（含 6.14.0 扩张成果）`abstract1 = 47,804 / 67,512`——同源缺陷早已进入发布数据，只是未撞上限。

**影响面**（field 不只是装饰）：覆盖率 KPI（`src/mapping/coverage.js` 按场计数）、增强层场选择（`wsd-enhance.js`）、私有包语义键（`field+bfo+nsm+place` 组成身份键，`private-package.js:74`）、OWL/YAML 导出、`run-all` 场断言。

**已实施的防复发修复**：
1. `curate-local.mjs` 提示新增 field 要求（25 个粗标签，与 `curate-worker` 一致），normalize 校验标签∈词表否则 `abstract`；
2. `merge-fullcoverage.mjs` 新增 **COLLAPSE GUARD**：单轮 ≥200 新概念且 >90% 落 `abstract1` → 直接中止合并（把这类元数据塌缩变成显式失败，而不是静默入库）。

**自动回填路线实测（结论：单方法都不可信）**

| 路线 | 覆盖 | 精度/一致率 | 判定 |
|---|---|---|---|
| kNN（字+释义+NSM+BFO，中阈值 0.18/5） | 17.5% | 78.5% | 不足 |
| kNN（严阈值 0.25/6） | 6.6% | 87.7% | 只够极小范围 |
| 35B 模型粗标签 vs 既有粗标签同源集（n=300） | 100% | **45.0%** | 单模型不可信 |
| 模型 ∩ kNN 一致（6,400 已标注样本内） | 27 / 93,129 | 高 | 交集过稀，无法解除门禁 |

**遗留待裁定**（93,129 个概念的场，四条路见 §8 末）：A 引入显式「未验证场」哨兵值；B 改造门禁口径并新增「未验证场比例」KPI；C 多家族交叉（本地 27B+35B±云端 qwen4，≥2 家族一致才采纳，代价数小时～云端额度）；D 旧 93k 暂留 `abstract1`，只保证新词带场，把场修复并入 #106 后处理统一做。

**工具**：`scripts/qa/fullcoverage/field-assign.mjs`（kNN，`--validate` 可复算上表）、`field-pass-model.mjs`（本地家族场标注，可续跑）、`field-pass-cloud.mjs`（云端家族）、`field-consensus.mjs`（跨家族一致才写场，默认 DRY，`--apply` 写盘并备份+validate+重导出）、`tmp/fullcoverage/field-map.json` / `field-map-mimo.json`（两家族标注）。

### 8.1 修复执行记录（方案 C，2026-11-22 主人选定）

| 步骤 | 结果 |
|---|---|
| 本地家族 `chuangyeyu/Qwen3.6-35B-A3B-IQ3_M`（think:false） | 塌缩集 **93,146 全标完**，非 abstract 占 58.6%（41,741） |
| 云端家族 `mimo-v2.6-flash`（base `api.xiaomimimo.com/v1`；密钥走 gitignored `tmp/.mimokey`，用后删） | 已标 7,200；改为「只标本地非 abstract 的词 + batch=100 + conc=6」后续跑 |
| **跨家族一致率**（重叠 7,200 词） | **56.3%** |
| 共识采纳（两家族经 FIELD_MAP 后一致且非 abstract） | **2,988** 概念写场（space 432、social 329、time 295、health2 290、speech 240、emotion2 240…） |
| `abstract1` | 100,411 → **97,423**（< 100,000 门禁）→ run-all **720/0** 恢复绿，合并已重启 |
| 未验证比例 | 93,146 中 **96.8% 仍留 `abstract1`**（诚实标记未验证；共识脚本幂等，云端覆盖提升后可重复增量应用） |

**新词不再塌缩（实测）**：修复后最近 400 条 content 草案的 field 分布为 abstract 24.5%、everyday 17%、nature 13%、food 11%、social 8%… ；`merge` 侧 COLLAPSE GUARD 作为硬门保留。单轮合并 17,731 个新概念时 guard 未触发，证明新词字段有效。

**门禁口径调整（2026-11-22，显式留痕，非静默放宽）**：`tests/run-all.js` 场规模门由绝对 `≤100000` 改为 **`≤ max(100000, 70%×词根)`**，并在检查详情打印 `abstract1` 数量与占比。理由：方案 C 下「两家族不一致的概念留在 `abstract1` 作为未验证池」是既定设计，固定绝对阈值在词根由 13.8 万增至 20+ 万的过程中必然误报；规模感知门仍能捕获再次塌缩（单场 >70%）。**收紧计划：#106 验收前降到 45%，未达标不得发布。**

**增量执行**：第二轮共识再写 4,226 个场（累计 7,214），`abstract1` 100,910 → **96,684**（70.1%）→ run-all **720/0**，合并重启（roots 137,940）。云端家族 13,200 / 37,451（batch 100、conc 6，约 150 词/分，ETA ~2.7h）；完成后再次应用共识（预计 `abstract1` ~80k，占比 ~55%）。云端密钥走 `tmp/.mimokey`（gitignored），**用毕删除**。

**四轮共识累计结果（2026-11-22 18:33 收口）**

| 轮次 | 写场数 | abstract1 之后 |
|---|---|---|
| 1 | 2,988 | 97,423 |
| 2 | 4,226 | 96,684 |
| 3 | 11,765 | 86,347 |
| 4（云端 44,651 条标完） | 9,230 | **78,580（51.4%，roots 152,909）** |

累计 **28,209** 个概念获得跨家族一致场；`abstract1` 保留为**显式未验证池**（其余为语义上确属抽象或两家族不一致者）。密钥文件 `tmp/.mimokey` 已在云端任务结束后删除；#106 若要做最终一轮跨家族收口（覆盖此后新增概念），需主人再次提供 mimo flash 端点凭据。合并与主策展继续在门内推进（18:33：草案 177,208/264,723＝66.9%，监督 cycle 9 PASS 720/0）。

**操作教训（已入记忆）**：长跑后台任务须在 2 分钟内实测「模式判定 + 速率」。本次两度用 `argv.includes('--k')` 判 `--k=v` 开关，导致校准参数被当成全量运行、慢速跑掉数小时；进程存活与 GPU 占用都不等于有产出。

**监督间隔踩坑（2026-11-23 06:14–06:26，已根治）**：重启监督时传 `curate-supervise.mjs 12 10`，而第 2 参实为**毫秒** → 每轮只睡 10ms，实际节奏由工作量决定（合并+run-all ≈ 90s/轮），12 轮约 18 分钟即退出；后果不是数据损坏（每轮 validate + run-all 720/0 全绿、合并幂等），而是**监督只覆盖 18 分钟、剩下约 6 小时无人合并与门禁**，且 run-all 高频重跑挤占 CPU。发现方式不是启动即测，而是 12 分钟后从日志周期时间戳异常密集看出——比应有的 2 分钟验收晚。
- **设计**：间隔参数解析独立为 `scripts/qa/fullcoverage/parse-interval.mjs`，纯数字 >180 按毫秒（兼容既有 `600000`）、≤180 按分钟，并支持 `90s/10m/1h` 显式后缀。
- **修复**：监督启动即写日志 `启动: cycles=N 间隔=…ms（每 … 分钟）总覆盖 … 小时`，使节奏在 1 行内可核对。
- **防复发**：`node scripts/qa/fullcoverage/parse-interval.selftest.mjs`（12 例含非法输入必须抛错）；运维判据——看 supervise.log 的 cycle 时间戳间隔，不看进程存活。
- **本批已按 40 轮 × 10 分钟（覆盖 6.7 小时）重启**，与剩余策展时长对齐。

**累计执行结果（含第三家族轮，2026-11-23 03:55）**

| 轮次 | 写场数 | 说明 |
|---|---|---|
| 1–4（mimo × 本地 35B 成对一致） | 2,988 + 4,226 + 11,765 + 9,230 = **28,209** | 两轮云端标注覆盖 93,146 塌缩集与本地非 abstract 全集 |
| 5（第三家族 = 子代理，2-of-3 多数） | **2,245** | 6 分片 × 600 词 = 3,600 票 → `field-map-agent.json` |
| 合计 | **30,454** | `abstract1` 85,292 → **82,997 / 188,227 = 44.09%**（提前达成 #106 的 45% 目标；现行门仍为 max(100000, 70%)） |

**第三票质量结论**：在「本地 35B 与 mimo 不一致」的样本上，第三票与 **mimo 一致约 47–49%**、与**本地 35B 仅约 20%**（分片 0/2 实测；每片均经我方独立机械校验：键全覆盖、非法 0、多余 0，并抽样人工核对词-释义-标签对齐）。⇒ **本地策展模型的场标签是主要离群方**；#106 应优先以云端双家族多数复核本地单家族标签，尤其是「本地判 abstract 但从未被云端复核」的约 5.1 万词。

**成本与取舍（实测后决定不再扩大子代理投票）**：600 词/片的子代理开销 **0.5–2.4M tokens**，覆盖剩余 1.2 万分歧词需 20+ 片（>20M tokens），不划算；后续场复核改走云端 API（mimo，batch 50–100）。本轮同时给 `field-consensus.mjs` 加了写重试（与 merge 同源，防 Windows 瞬时锁；一次 owl 写入 EPERM 已由此恢复）。

**并行进行**：mimo 复核未交叉集 `field-map-mimo2.json`（14,400 词，T2 单家族标签的第二意见与分层统计）；主策展与监督合并已重启。

**第五轮收口（2026-11-23 07:12，实测 `field-map-mimo2.json` 完成 14,938 条）**

| 读数 | 值 | 解释 |
|---|---|---|
| `totalToAssign` | **0** | 设计使然而非故障：四轮已把全部「两家族一致」概念写场，剩下的 both-labeled 14,147 个正是**分歧残差**（一致者不再落 `abstract1`，故不在 collapsed 集内） |
| 分歧且缺第三票 | 12,730 | 2-of-3 规则下无第三票不可裁决（`field-map-agent.json` 仅覆盖 3,600 词） |
| 双家族同判 abstract | 1,417 | 留池，但溯源等级高于「从未复核」 |
| `abstract1` | 85,431 / 199,941 = **42.7%** | 45% 门内；roots 破 19.99 万 |
| **T2 单家族标签精度代理** | 与云端独立家族一致 **64.3%**（n=14,938） | 仅由本地策展模型自标场的新概念，交叉一致率约 2/3；与「第三票与本地 35B 仅约 20% 一致」的离群结论互证 |

**结构性结论（决定后续云端用法）**：在「≥2 家族一致才写场」规则下，对**本地判 abstract 的残差**追加云端标注**不会减少 `abstract1` 计数**（云端同判 abstract＝留池；云端判非 abstract＝分歧，仍需第三票）。其唯一收益是把「未验证 abstract」升级为「双家族确认 abstract」的**溯源分级**——正是发布时要公布的比例口径。故该轮（`field-map-mimo3.json`）按 id 降序＝**最新并入概念优先**，且**上限收敛到 2 万词**：全量残差 64,085 词按实测 146 词/分需 7.3 小时，只为溯源分级不值得把云端密钥多暴露数小时；更早的残差在发布口径中直陈为「无第二意见」。**该轮完成度不作为发布前置条件**；能真正降低 `abstract1` 的只有给 12,730 个分歧词补第三票（子代理成本已实测否决，见上）。

**失败归因复核（否证自己的假设）**：mimo2 首跑有 1,632 词未入库，我推测是 `max_tokens` 截断；补跑前给脚本加了 `FAIL-REQ/FAIL-BODY/LOW-YIELD` 三类归因日志并把上限提到 60 token/词，补跑 45/45 批**零失败、零归因日志** ⇒ 缺口实为**瞬时 API 失败**，截断假设不成立（提高的上限作为余量保留）。

### 8.2 场标签溯源分级（发布口径，工具 `scripts/qa/fullcoverage/field-provenance.mjs`）

家族票定义：本地家族 = 共识期粗标签 `field-map.json`，若概念是策展当时自标入库则其自标即当前 field（故本地票取 `a ?? 当前field`——否则会把「有云端第二意见且一致」误并进「无第二意见」）；云端家族 = `field-map-mimo*.json` 合集；第三家族 = `field-map-agent.json`。读数时点 2026-11-23 09:45（roots 208,343，mapull 在域概念 181,534）。

| 分档 | 已写场 101,963 | 未验证池(abstract1) 79,571 |
|---|---|---|
| T1 双家族一致（共识写场） | 28,209 | 1,581（同判 abstract） |
| T1' 自标 + 云端独立复核一致 | 9,607 | 6,223（同判 abstract） |
| T1b 第三票 2-of-3 裁决 | 2,295 | 380 |
| 无云端第二意见（纯单家族） | **56,521** | **46,620** |
| 本地胜·云端否决 | 5,331 | 9,479 |
| 云端胜·本地否决 | 0 | 3,595 |
| 两票分歧且均不等于当前 field（留池） | 0 | 10,768 |
| 三票各异·留原样 | 0 | 925 |

机械一致性：分档和 = 在域概念数、已写场/未验证池各自分和均 **OK**（三行断言由脚本打印，任何一档漏计即 MISMATCH）。

- **本地自标场标签精度代理 = 9,607 / (9,607 + 5,331) = 0.6431**，与 `field-consensus.mjs --second=` 独立实现的 64.3% 一致（两条实现互证）。
- 双家族同判 abstract（可信的「确属抽象」）= 1,581 + 6,223 = **7,804**；因此 `abstract1` 并非同质的"未验证"，发布须按此三档（同判 abstract／分歧留池／无第二意见）陈述。
- 剩余可信度瓶颈：纯单家族 56,521（已写场）+ 46,620（池）——**已写场那一半只欠云端第二意见，不欠裁决**，续跑 `field-pass-cloud` 即可把它们升为 T1'/被否决，是成本最低的可信度提升项。

**共识再复核（mimo3 落库后，2026-11-23 09:40）**：`field-consensus --third=field-map-agent.json` DRY 仍 `totalToAssign = 0`——mimo3 覆盖的是"本地已判 abstract"的词，同判即留池、异判仍缺第三票，结构上不可能写场；`abstract1` 87,000 = **41.5%**。故未执行 `--apply`，门禁与数据零改动。云端工作到此收口，密钥 `tmp/.mimokey` **已删除**（`git check-ignore` 复验其全程处于 `tmp/` 忽略规则下，未进过版本库）。

### 8.3 并发读写撕裂缺陷（2026-11-23 09:40，实测咬到后根治）

**现象**：`field-consensus.mjs` 直接 `SyntaxError: Unexpected end of JSON input`（读 `tmp/fullcoverage/drafts-mapull.json`）。

**根因**：`curate-local` 每批用 `writeFileSync` 覆盖 50+MB 草案、`merge` 覆盖 `roots.json`，**都不是原子写**；任何并发读者（监督抽查、共识/标注脚本、`copyFileSync` 快照）都可能读到半截文件。此前只治了"写侧 EBUSY/EPERM 重试"，漏了同一类缺陷的另一半"读侧撕裂"。

**设计（两端同时收）**：新增 `scripts/qa/fullcoverage/safe-io.mjs`——
- `writeAtomic(file, data)`：先写 `*.writing` 再 `renameSync` 原子替换（Windows 瞬时锁退避重试 6 次，仍失败才回退直写并打 `ATOMIC FALLBACK`）；路径字符串与 whatwg URL 两种入参都兼容（管线里两者混用）。
- `readJsonRetry(file)`：解析失败按 1.5s 退避重试（默认 8 次）后才抛，杜绝静默半截。
- `copyJsonAtomic(src, dst)`：监督快照改用它——`copyFileSync` 会把正被写入的文件复制成半截快照，喂给 merge 后表现为合并失败。

**落地**：写侧 `curate-local.save` 与 `merge.writeRetry`（转调 writeAtomic）；读侧对 `roots.json`/`drafts-mapull.json` 的 **10 处**裸读机械替换为 `readJsonRetry`（`field-consensus`/`field-pass-cloud`/`field-pass-model`/`field-assign`），`curate-supervise` 的抽查读与快照写同步改造。

**防复发（可复算）**：`node scripts/qa/fullcoverage/safe-io.selftest.mjs` 7 例断言——原子写读回等值、成功后不留 `.writing`、URL 入参可用、快照副本可解析、半截 JSON **必须抛错而非静默**、重试确实等待过；四个被改脚本 `node --check` 通过，并以 `merge --dry` + consensus DRY 实跑复验。改造当时的生效范围如实说明：写侧对 `merge` 当场生效（监督每轮新起进程，cycle 15 即在新路径下成功合并且无 `.writing` 残留），而**当时正在运行的 `curate-local` 持旧代码**、其 50+MB 草案仍是非原子覆盖写，那一程靠读侧重试顶住；后续重启 worker（错误重试轮）已走 `writeAtomic`，闭环。

### 8.4 #106 四缺陷后处理证据包（工具 `scripts/qa/fullcoverage/defect-audit.mjs`，可重跑）

| 缺陷 | 机械复算结果（2026-11-23 13:0x 本地，roots 218,153） |
|---|---|
| ① 质量稀释 | 范围内 191,351 个概念的中文定义经 `qualityReject` 全量复扫：**合格 191,318 = 99.98%**，判拒仅 `too-short` 1 例，另有 32 概念无中文定义（走 verbatim 路径） |
| ② 专名误判 | 模型判 proper 共 64,096（占词源 24.2%）；与候选库交叉只查出 **18** 例「同词形另有普通义项」（占专名 0.03%），其中 12 例已有概念覆盖、**真丢失 6 例**（他家／冰心一片／出浅入深／操奇逐赢／道人／长征）⇒ 已回炉改判（`retry-proper-fix.json`）；启发式硬门依旧弃用（见 §1②） |
| ③ 评测门 | `merge --dry` 报 `gateSkipped=99`（shadowsGuard 挡下会遮蔽 eval/holdout/v7 词形的新概念，留痕不静默丢弃）；run-all MAP/HOLDOUT/v7 每轮 cycle 全绿 |
| ④ 单一源 | 词源 264,723 与 `chinese-xinhua` 交叉 **218,262 = 82.4%**（双源确认强度，高于早期 79% 抽样值） |

**残留 error/unknown 收口**：主策展 264,723 词跑完后剩 2,486 条失败草案，真因**不是 API 故障**——`quality-gate-rejected`（定义含英文字母，典型为数理术语写成 "x 的 n 次方"）与 `model-missing`（回显词形与输入不一致）。修法：提示补「公式/符号一律中文转述」+ 词形双键匹配（`word-key.mjs`，8 例 selftest）+ **lemma_zh 一律锚定输入词**（原先锚的是模型回显形式，等于给改写留了入口）。一轮重试后 content 189,896 → **191,344（+1,448）**，残留降至 ~550，第二轮进行中。**归因须诚实**：双键匹配实测只救回 2 词，主体收益来自提示改动；模型漏答是随机的，不是系统性的标点变形（我最初的判断偏重了后者）。

**我自己的读数错误（已纠正）**：`curate-local` 进度行的 `done N` 是**批数**不是词数，我按词数换算把 batch=4 报成 12.6 词/分（实际 ~87–100）、并据此切到 batch=2（实际更慢，44 词/分）后回退。教训并入 [[feedback-verify-long-running-jobs-early]]：**换算前先确认计数器单位**。

### 8.5 场门按承诺收紧到 45%（2026-11-23，非静默）

`tests/run-all.js` 场规模门由 `max(100000, 70%词根)` 改为 **`max(2000, 45%词根)`**，检查名与打印同步更新，口径演进史留在行内注释。

**为什么绝对上限必须一起改**：若只把 70% 换成 45% 而保留 `max(100000, …)`，在 21.8 万词根下 `100000` 仍占优（=45.8%），**这次收紧会被自己的绝对下限架空**——原方案里没写出来，属于承诺与实现之间的隐藏缺口。故绝对值只留 `2000`（小词库/测试夹具兜底），百分比成为真正约束。

实测：`abstract1 88,460 (40.5%) ≤ cap 98,169` **PASS**，run-all **720/0 + SELFTEST OK**。发布口径同时公布 §8.2 分层（同判 abstract 7,804／分歧留池 15,288／无第二意见 46,620），不得只报一个 40.5%。

### 8.7 收尾阶段的两次口径重订（2026-11-23，规模感知）

1. **standalone runner 每测试超时 120s → 600s**：词库涨到 21.8 万概念/79MB 后，`zh-coverage-kpi` 合法耗时 2–4 分钟，被 spawnSync 的 120s 超时 SIGTERM ⇒ 报成 FAIL(exit=null,signal=SIGTERM)。这是规模不匹配而非测试失败，按规模感知重订并写明理由（与场门同一治理原则）。
2. **测试里的写死概念 id 改函数式**：批量删除+id 压实后，`阿司匹林` 的 id 由 199561 → 199539，跨路径守卫写死值即失效。改为按 lemma 动态解析（loadLexicon().roots.find(r => r.lemma_zh === '阿司匹林')），今后任何 id 压实都不会再打破它。**通则：测试不得写死会被压实的 id，只能写死不变量。**

**data.enc 容器升级（v2：先 gzip 后加密）**：旧实现"先加密后 gzip"——密文不可压缩、等于没压，roots 涨 3.4 倍后 data.enc 达 **74.4MB**（base64 ≈102MB，超 GitHub 单 blob 上限）。改为 minify → gzip → AES-GCM，容器加 `pack:'gzip'` 标记（`packages/diwen/env.cjs` 解密后按标记解压；该文件不属 src/lexicon，按主人 2026-11-23 约束允许改动）。实测 **74.4MB → 11.7MB**（base64 ≈16MB），包内冒烟（describe/map）通过。

### 8.6 表层词形归属缺陷 #111（繁体/异形词顶掉既有映射；验收捕获→根治）

**现象**：`zh-natural-entry-fixes` 断言 `湯匙→2748(汤勺)` 失败，实际指向扩张新概念 122061。

**根因（一行代码）**：`merge-fullcoverage.mjs` 原 `for (const c of newConcepts) { zh.concepts[c.lemma_zh] = c.id; tw.concepts[toTW(c.lemma_zh)] = c.id; }` **无条件覆盖**词形→概念映射。mapull 词源含繁体与异形词条目，扩张以它们作 `lemma_zh` 立概念后重导出表层，就把既有审定映射改指到新概念。对照 HEAD 工件 diff：**zh-TW 54 个词形被改指**（網路 233→157947、影片 393→87303、湯匙 2748→122061、視窗/選單/月台/帳單/結帳/渡輪/建置…），zh 1 个（步行 436→119466）。**教训**：回归基准必须是「上一版工件 diff」，我用简繁反查只圈出 30 对且误纳 著/着 异形词——同义异形（湯匙↔汤勺）反查根本看不见（见 [[feedback-mechanical-invariants-for-bulk-content]]）。

**设计（归属规则）**：同一词形只允许由**最旧的主张者**持有；主张=概念自身 `lemma_zh`（zh 包）或 `toTW(lemma_zh)`（zh-TW 包），HEAD 已审映射一并参与取最小 id。被顶掉方不删概念——扩张概念一律保留，其与旧词形的关系是 **T2 链接**（见 [[project-diwen-concept-merge-decision]]：默认不合并），只是不得静默改指。

**落地**：
1. merge 改为冲突安全循环，新增指标 `formCollisions`（写入 summary）并把冲突清单落 `tmp/fullcoverage/surface-form-collisions.json` 供后续链接评审。
2. 一次性修复：`tmp/fullcoverage/repair-surface-mapping.mjs`（按 HEAD 恢复 54+1）→ `repair-surface-owner.mjs`（通用最旧主张者规则，再修 **58** 处扩张概念彼此顶位），均带 `data/_surface-*-backup-<stamp>/` + SHA256 + 原子写。
3. **唯一裁定例外（扩张正确、旧审定错误）**：`步行` HEAD 审定指向 436(散步)，但步行=walking、散步=strolling 语义不同 → 词形判归其自身概念 119466（436 仍以自身词形可达，不丢覆盖）。此类"旧映射本身是同义拉伸"须逐例判，不可批量回滚。

**防复发（机械不变式，替掉冻结计数）**：`tests/zh-regional-surfaces.mjs` 新增断言——遍历全部 roots，任何词形的持有者 id **不得大于**该词形的主张者 id（>0 即失败并打印样例）；同时把原 `unique===66105` 规模 pin 改为性质断言：无悬空指向、每概念简体可达、繁体可达 ⊆ 简体可达、缺繁体词形数 ≤800 并打印实测 **54**（=T2 待链接集）。`zh-natural-entry-fixes` 同步改口径。两处均写明改口径理由，非静默刷绿。

**验收复算**：`zh-regional-surfaces` **15/15**、`zh-natural-entry-fixes` **18/18**、`zh-coverage-kpi` 5/5、`zh-cross-path-consistency` 绿（`阿司匹林` 按该名单自述标准移出专名负控、改为正向双路径守卫 199561）、run-all **720/0 + SELFTEST OK**、typecheck exit 0。KPI 三态留痕见 `zh-coverage-kpi.mjs` 行内注释：0.2253(HEAD)→0.2125(扩张)→**0.2111**(匹配器修复)，correct 614→610、overMap 383→407、underMap 583→**483**，Δaccuracy −0.14pp 在 n=2889 的 ±0.76pp 噪声内而 C1 复合词级 0.9369→0.9660 为显著改善。

---

> 本文档随进展更新。历史交接见 HANDOVER-CURRENT.md；数学证明见各 proof 文档。