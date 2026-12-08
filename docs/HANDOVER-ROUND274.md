# 交接文档 · ROUND274 之后

> 写于 2026-12-08 | 私有包身份规范（名字≤64/作者≤32 缺省 Pondsi/版本≤99.99.99 循环）+ 全面体检；三包发 8.38.0
> 下一会话从这里继续。**工程侧无必须项、无挂账**。剩余全部是外部条件或用户点名的四项暂缓项。

## 一、当前状态一句话

私有包创建现在强制带作者名（缺省项目署名 Pondsi）与版本号，名字/作者有长度上限，版本号按 99.99.99 → 00.00.01 循环；全面体检（audit/TODO/性能/安全/质量）无遗留缺陷，帮助文本补齐。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.38.0**；契约 **`SCHEMA_VERSION = 1.6.0`**
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 身份规范 | `private-package.js`：PKG_NAME_MAX/PKG_AUTHOR_MAX/PKG_AUTHOR_DEFAULT/PKG_VERSION_RE + nextPrivateVersion | 41/41（+3 约束测试） |
| 版本循环 | next('99.99.99')='00.00.01'；CLI `private version-next` | CLI 实测 |
| 导出规范 | exportPrivatePackage：作者缺省 Pondsi；名字/版本非法导出期拒 | 测试 8.3 |
| 校验规范 | validatePrivatePackage：名字≤64、作者非空≤32、版本段≤2 位 | 测试 8.2 |
| 体检 | npm audit 0 漏洞 / 无 TODO / 性能健康 / 帮助文本补齐 | ROUND274-STATUS §二 |
| 帮助文本 | CLI private 子命令补 export/import/uninstall/version-next | --help 实测 |

**回归终态**：run-all **720/0**、standalone **76/76**、publish-smoke 14/14。

## 四、发布状态

`diwen@8.38.0` / `diwen-mcp@8.38.0` / `diwen-dsh@8.38.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据 |
| FeatureMask / 角色词表 / 在线信任折扣 / NSM 闭集 | 用户点名暂缓 | HANDOVER-ROUND273 §六（触发条件各不同） |
| 持牌辞书授权 → 扩展区释义 | 缺外部条件 | import 通道现成 |
| 部署影子流量 → 噪声层上生产 | 缺外部条件 | 全就绪 |
| 关系类真金标 | 等人工 | 画像指引已固化 |

## 六、下一会话的建议

1. **无必须项**。私有包规范已闭环；剩余价值只在外部条件路与四项暂缓的触发条件。
2. **不要重开**已否决项（S5、25 语言、美化、跨语言合并、索引持久化、缓存失效、噪声 P3 GEC、in-vocab 同音 CSC、尖利合并、关系类权重破平、A 类合并新战线、C 类字典体重写）。

## 七、这轮踩的坑（防再犯）

1. **补丁锚点要先探行尾**：private-package.js 与测试文件都是 CRLF，`\n` 锚点匹配 0 次——补丁脚本先探测 `s.includes('\r\n')` 再选锚点换行（PowerShell 写文件把 LF 规范化成 CRLF，git 仓里混着两种）。
2. **`node -e` 在 PowerShell 里第 N 次炸**（`&&`、反引号、`||` 都会被当语法）——铁律不变：一律写 `.mjs` 文件执行。
3. **standalone 首轮失败要当轮修完重跑**：dsh-docs 因徽章版本没重生成而 FAIL——升版后必须 `gen-dsh-docs.mjs` 再跑 standalone，别让带 FAIL 的日志留在 tmp 里当「终态」。
4. **`ok(name)` 需要第二个函数参数**：新测试直接 `ok('名')` 会 TypeError——沿用文件既有约定 `ok('名', () => {...})` 或 `passed += 1; console.log(...)`。
