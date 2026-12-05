# 交接文档 · ROUND268 之后

> 写于 2026-12-05 | 交接建议全量清查补掉两项挂账（/stats 披露 1.5.0 + typed link 表）；三包发 8.32.0
> 下一会话从这里继续。**19 轮交接建议清单逐项核对完毕，挂账已清零**

## 一、当前状态一句话

249–267 全部交接建议逐项核对：仅两项挂账（round263 typed link、round267 /stats 披露），本轮补掉——契约升 **1.5.0**（dataQuality 披露），167 对未合并概念拿到类型化链接表（双族定型 35 / 分歧 132 保留双票）；`diwen@8.32.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.32.0**；契约 **`SCHEMA_VERSION = 1.5.0`**
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| /stats dataQuality | `dataQualityInfo()`（isGapSource 单源、实测计算）+ RESPONSE_FIELDS since:1.5.0 | api-schema 第 12 项；生成链 220 字段 |
| typed link 表 | `scripts/qa/concept-links.mjs` + `data/zh-concept-links.json` | 167 对；分布 overlap18/narrower15/distinct2/uncertain132 |
| 建议清查 | 19 轮 §建议 逐项核对记录（见 ROUND268-STATUS） | 无其他挂账 |

**回归终态**：run-all **720/0**、standalone **73/73**、api 全套过、publish-smoke 14/14。

## 四、发布状态

`diwen@8.32.0` / `diwen-mcp@8.32.0` / `diwen-dsh@8.32.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据 |
| 扩展区释义补满 | 缺外部条件 | 需持牌中文辞书授权（import 通道现成） |
| 噪声层生产接入 | 缺外部条件 | 需部署侧影子流量（一切就绪） |
| 义类外核 / 假借率 / 六书 100% | 缺前提 | 外部复核 / 商用字表 / 两轨不可合并 |
| typed link 的 uncertain 132 对 | 保留双票 | 关系边界模糊（overlap vs distinct）是真实分歧；人工抽核可逐对定型 |

## 六、下一会话的建议

1. **无挂账、无必须项**。创造价值只剩两条外部路：持牌辞书授权、部署侧影子流量。
2. **可选**：uncertain 132 对里抽 20 对人工定型，把链接表的可用率从 21% 提上去。
3. **不要重开**已否决项。

## 七、这轮踩的坑

1. **小模型批量 JSON 是重灾区**：lfm3-omni:2b 对「5 对一批 + results 数组」格式解析失败率接近 100%，换 qwen3:8b 后 167/167 有票。批量格式越复杂，小模型越要缩批（5→3）或换单条。
2. **双裁判「同判才定型」会大量 uncertain**：关系分类（overlap/narrower/distinct）边界本身模糊，两族各有倾向（mimo 偏 overlap，qwen 偏 distinct/narrower）。uncertain + 保留双票面是诚实输出，别为了定型率改成宽松匹配。
3. **挂账不清理就会永远挂着**：typed link 自 round263 挂了 5 轮才被这轮清查扫出来——每轮交接的 §建议 要么做完要么写明不做，「可选」也得在下一轮给个去向。
