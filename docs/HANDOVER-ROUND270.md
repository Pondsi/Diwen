# 交接文档 · ROUND270 之后

> 写于 2026-12-05 | WMV 固化进终裁（收缩权重，二元票面 0 翻转）+ 链接 uncertain 132 对五裁判定型（63 定型 / 69 悬置）；三包发 8.34.0
> 下一会话从这里继续。**工程侧无必须项、无挂账**。剩余全部是外部条件或人工队列。

## 一、当前状态一句话

round268/269 交接里的最后两项可自行完成项清掉：WMV 投票库固化（`scripts/qa/wmv-vote.mjs`，未校准裁判改经验贝叶斯收缩）并全量重算证明 46 合并对终态稳定；链接表 132 个 uncertain 对经五裁判终裁定型 63 个（可用率 21%→58.7%），其余 69 个诚实悬置并给出 F-S 排序的人工队列。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.34.0**；契约 **`SCHEMA_VERSION = 1.5.0`**（无 api-spec 变化）
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| WMV 共用库 | `scripts/qa/wmv-vote.mjs`（leaveOneOutEstimate / resolveWeights / binaryMajority / classMajority） | `tests/wmv-vote.mjs` 4/4 |
| 权重语义收紧 | 未校准裁判 n<10 用 p̃=(n·p̂+10·0.8)/(n+10) 收缩，废除 w=0 | 二元 51 项重算 0 翻转；终裁 4 条 --reaggregate 与历史一致 |
| 终裁脚本固化 | `concept-merge-adjudicate.mjs` 主判据 binaryMajority，`--reaggregate` 不打模型重算 | 4 条判定不变 |
| 链接五裁判定型 | `concept-links-adjudicate.mjs`（tier1 ≥3 同向 / tier2 唯一众数+F-S 同轴；断点续跑；--apply 先备份） | 63 定型 + 69 悬置；票 563/660 |
| F-S 一致性 | `scripts/qa/concept-links-vs-fs.mjs` | 同向 45 / 反向 18；人工队列榜首 半晌 W=3.478 |
| ROADMAP 头表 | 权威计数刷新（218,365 / 193 场 / verified 义 215,054） | 锚点 fail-fast 脚本 |

**回归终态**：run-all **720/0**、standalone **74/74**、publish-smoke 14/14。

## 四、发布状态

`diwen@8.34.0` / `diwen-mcp@8.34.0` / `diwen-dsh@8.34.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据；StingrayBench 反向印证 |
| 持牌辞书授权 → 扩展区释义 | 缺外部条件 | import 通道现成（`scripts/import-licensed-meanings.mjs`） |
| 部署影子流量 → 噪声层上生产 | 缺外部条件 | P1/P2/P4/P5 + strictConfusion 全就绪 |
| 链接 uncertain 69 对 | 等人工 | F-S 排序现成（tmp/concept-links-vs-fs.json stillTop）；**半晌 W=3.478** 榜首 |
| majority3 与 F-S 反向的 18 对 | 等人工 | 票面多数 vs 统计证据分歧，最值得抽核（tmp/concept-links-vs-fs.json） |
| WMV 用于关系类投票 | 有据不做 | 二元校准权重跨任务迁移不可靠（56/132 强决实测）；需关系类专用校准集才有资格 |

## 六、下一会话的建议

1. **无必须项**。价值路只剩：① 69+18 人工队列抽核（机械侧已把证据排好）；② 两条外部条件路。
2. **可选**：若拿到关系类人工标注小样本（哪怕 30 对），可估关系类可靠度，届时 classMajority+WMV 才有资格当主判据——脚本已留好接口。
3. **不要重开**已否决项（S5、25 语言、美化、跨语言合并、索引持久化、缓存失效、噪声 P3 GEC、in-vocab 同音 CSC、尖利合并、关系类权重破平）。

## 七、这轮踩的坑（防再犯）

1. **「未知可靠度」不能当 w=0**：round269 给未校准裁判 w=0，表面是「诚实不估」，投票时却等于把 5 人面板缩成 2 人——二元回放的 5/51「翻转」全是这个伪影，收缩权重后 0 翻转。估计要诚实（报 n、p̂），投票要稳健（收缩到先验）。
2. **二元任务的校准权重不能迁移到多类关系标注**：mimo 权重略高（1.992 vs 1.504）会让它在 2 族平局里恒胜（126 个平局被破到 mimo 一侧）；五裁判下 56/132 结果被权重强决。跨任务用权重前必须有该任务的校准集。
3. **断点续跑脚本的 read() 不要对绝对路径再拼 ROOT**：`path.join(ROOT, absPath)` 在 Windows 会拼出双盘符路径 ENOENT。`read()` 先 `path.isAbsolute` 分流。
4. **`node -e` 与 PowerShell 反引号**：` currently `1.4.0` ` 这类带反引号的字符串会被 PS 转义吃掉（第三次踩）——一律写 `.mjs` 文件执行。
5. **后台 Start-Process 偶发报 ChildProcess.kill 包装错**，但进程其实已启动——先查 `Get-CimInstance Win32_Process` 与日志再判失败。
