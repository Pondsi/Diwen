# B 模型路径全量 gold 重测报告

语义批准：false。gold＝data/zh-sense-gold-draft.json（2889 句/1024 义项，冻结参考）。

## 各模型全量准确率（覆盖=2889）
- **qwen4-session**（qwen）：A_M=0.9723，clusterCI [0.9654, 0.9789]（±0.0067），ρ=0.2811；mono=1/poly=0.9717/polyMapped=0.9704/verbatimRecall=0.9763
- **d3:4b-local**（local-decision）：A_M=0.9436，clusterCI [0.9336, 0.9532]（±0.0098），ρ=0.3211；mono=0.9667/poly=0.9431/polyMapped=0.9362/verbatimRecall=0.9669
- **clef-flash-local**（local-decision）：A_M=0.937，clusterCI [0.9262, 0.9472]（±0.0105），ρ=0.3138；mono=1/poly=0.9357/polyMapped=0.9353/verbatimRecall=0.9369
- **mimo-v2.6-flash**（mimo）：A_M=0.9218，clusterCI [0.9093, 0.934]（±0.0123），ρ=0.4411；mono=1/poly=0.9201/polyMapped=0.9112/verbatimRecall=0.9511

## 部分覆盖（云标注进行中，仅供参考，非全量结论）
- deepseek-v4-flash（deepseek）：覆盖215/2889，**已标子集**准确率=0.9767（跨家族κ见下表）
- deepseek-v4-pro（deepseek）：覆盖260/2889，**已标子集**准确率=0.9654（跨家族κ见下表）

## 跨家族 Cohen κ（覆盖>100 的模型对）
- qwen4-session×mimo-v2.6-flash: κ=0.924（po=0.9242, n=2889）
- qwen4-session×deepseek-v4-flash: κ=0.9765（po=0.9767, n=215）
- qwen4-session×deepseek-v4-pro: κ=0.965（po=0.9654, n=260）
- mimo-v2.6-flash×deepseek-v4-flash: κ=0.9765（po=0.9767, n=215）
- mimo-v2.6-flash×deepseek-v4-pro: κ=0.9612（po=0.9615, n=260）
- deepseek-v4-flash×deepseek-v4-pro: κ=0.9545（po=0.955, n=200）

## 口径
- 历史对照：round136 1040多义子集 deepseek 0.9933/qwen4 0.9923；本次全量（含verbatim+单义+硬例）qwen4 0.9723，本地d3 0.9436。
- 产品 ±3pp 认证以冻结 holdout 为准（不随本全量复核漂移）。
