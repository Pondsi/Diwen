# 交接文档 · ROUND267 之后

> 写于 2026-12-05 | 扩展区释义缺证据复核（kDefinition 排除）+ P5 来源标签；三包发 8.31.0
> 下一会话从这里继续。**计划内可执行项已连续三轮清零**——剩余全部「等外部条件 / 可选 / 有据不做」

## 一、当前状态一句话

扩展区释义补满的「缺证据」经持牌证据复核**成立并留档**（Unihan kDefinition 仅覆盖义阙字 0.6%，英文注不能当辞书释义）；P5 账本打上来源标签，聚合阈值只认 shadow/prod；`diwen@8.31.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.31.0**，下游 `dependencies.diwen` = `^8.31.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`
- **模型授权（评审者令）**：Ollama 全家 + MiMo 族

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| kDefinition 覆盖实测 | `tmp/mimo-p1-work/audit-unihan-kdef.mjs`（可复算） | 72/11,300 = 0.6%；ROADMAP「缺证据」补上实测依据 |
| P5 来源标签 | `recordNoiseEvent({source})` / `runNoiseLayers({eventSource})` / evolve 按来源分组 | zh-noise-gate 13/13；evolve bySource 正常 |

**回归终态**：run-all **720/0**、standalone **73/73**、publish-smoke 14/14。数据文件零改动。

## 四、发布状态

`diwen@8.31.0` / `diwen-mcp@8.31.0` / `diwen-dsh@8.31.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 | 不做 | 用户明确排除 |
| 扩展区释义补满 | **缺证据（已实测排除 Unihan 路线）** | kDefinition 覆盖 0.6%；补满需新持牌中文辞书源（汉大全文类）——工程通道现成（import-licensed-meanings），**缺的只是授权签字** |
| 义类外核 / 假借率 / 六书 100% | 缺前提 | 外部复核 / 可商用字表 / 两轨不可合并 |
| 噪声层生产接入 | 只差部署流量 | 影子闭环已验证（round266）；账本标签已就绪 |
| 尖利合并 / 已否决工程项 | 不做 | 五裁判 2/5 判有损 / 书面依据 |

## 六、下一会话的建议（按价值排序）

1. **没有可推进的硬任务**。若要继续创造价值，只有两条路：(a) **拿到一份持牌中文辞书授权**（汉大全文/王力古汉语字典类）→ `import-licensed-meanings.mjs --data --license` 一键导入补满；(b) **部署侧开噪声层影子流量**。两者都是外部条件，不是工程问题。
2. **可选**：把 kDefinition 覆盖率做成 `/stats` 的一个披露字段（「Unihan 英文注覆盖 72/11300 义阙字」），让缺证据状态对外可查。
3. **不要重开**已否决项（略）。

## 七、这轮踩的坑

1. **负面结果要留档可复算**：kDefinition 假设被 0.6% 覆盖率否决——若不留「审计脚本 + 数字 + 结论」，下个会话很可能再查一遍（ROADMAP 里「缺证据」三个字拦不住）。现在写成「已实测排除 Unihan 路线」，问题关闭。
2. **义阙字的 meaningZh 是兜底文案不是 null**：按「meaningZh 为空」找义阙字会一无所获；正确口径是 source ∈ {tier2b-structural, kangxi-pron-only}（HTTP 层 isGapSource 同源）。
3. **账本打标要考虑打标前的历史事件**：新 source 字段只对新事件生效，历史 43 条是 unknown——阈值判定口径写成「只认 shadow/prod」比「排除 test」更稳（unknown 不冒充生产数据）。
