# ROUND262 状态

> 2026-12-05 | 噪声 NL P1/P2/P4/P5 立项落地（可插拔层 + 校准实测）；合并候选 C 级双族复筛（223 确认 / 115 否决）；dsh 真机验证 ALL PASS（问题关闭）。三包发 8.26.0。

## 本轮背景

评审者续授权「Ollama 全部模型 + MiMo 族」。据此重审噪声 NL 的五项暂缓条件（真实数据 / 推理环境 / 许可 / 校准集 / A/B）——均具备，按「实施按需立项」把 P1/P2/P4/P5 补齐为可插拔层。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| 噪声 NL P1/P2/P4/P5 | `src/mapping/noise-layers.js`：cscEnsemble（多模型一致纠正）/ misuseCheckNLI（NLI 误用）/ discourseContradiction（句对矛盾）/ recordNoiseEvent（P5 账本）+ `scripts/qa/noise-evolve.mjs` | 默认全关 opt-in；权重不进包；公理④保原文；宁漏不假 |
| 噪声门测试 | `tests/zh-noise-gate.mjs` 7→13 项（一致门/置信门/编辑门/全体一致门/符号 sound/账本隐私） | 全过 |
| 校准实测 | `scripts/qa/noise-calibrate.mjs`（gemma3:12b + qwen3:8b，合成噪声 n=8/6/14） | P1 召回 3/8、错纠 0、FPR 0；P2 召回 3/6、误报 1/6；P4 检出 8/8、误报 0（NOISY-INPUT-HANDLING.md §9.5） |
| 合并候选 C 级复筛 | `sense-merge-candidates.mjs verify`（gemma3:12b 逐对复判 338 对） | **双族确认 223 对 / 否决 115 对**（清单分层更新） |
| dsh 真机验证 | F:\DeepSeek Harness dsh CLI 实建 profile → `dsh plugin add diwen-dsh@8.25.0`（pnpm 11.28.5）→ selftest | **15 项 ALL PASS**（工具/skill/强制层 seam/投影/开关）——历史遗留项关闭 |

## 回归终态

run-all **720/0**；standalone **72/72**；publish-smoke 14/14；dsh-docs 9/9。数据文件本轮零改动（data/ 未动）。

## 版本与发布

- 四 package **8.26.0**（core.mjs 含新 noise-layers 模块；data.enc 重建例行）
- `SCHEMA_VERSION = 1.4.0` 不变（新增模块为库能力，不改 HTTP 响应形状）

## 诚实口径

- 校准样本小（n≤14），数字是方向性证据不是认证；P1/P2 召回中等是「宁漏不假」门控的代价，召回提升需专用 CSC/NLI 权重或第三族投票——属调参换后端，不再是架构缺口。
- P2 有一例正确用法误报（1/6）：全体一致门也挡不住双模型同错，用前建议加人工抽核。
- 合并候选「双族确认 223 对」**仍不是合并裁定**（CONCEPT-MERGE-DECISION：默认不合并，需主人批准）；本轮零合并动作。
- verifiedBy 字符串形态污染（19.3 万条）**未清理**（可选项，审计脚本已兼容两形态）；如需统一要另行备份立项。
