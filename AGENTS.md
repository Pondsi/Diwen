# 迪文项目执行规则

## 语言独立映射硬规则（2026-11-16 主人指令）

- 取消“17种语言锚点”及任何枢轴语言；每种语言以自身语义为锚点，独立直接映射到迪文，不以英文或任何其他语言作参考、锚点或中介。
- 所有语言的独立映射完成后，才审查跨语言可合并部分；大部分不能合并、不能合并才是常态，不强行统一义项或共享ID。
- 当前仍只做中文，其他语言继续暂停。旧英文标签、英文gold、共享概念及中英混合匹配器是待审旧实现，不是本规则的例外；本次记录不冒充代码迁移完成。
- 执行依据：[各语言独立映射与后置合并规范](docs/LANGUAGE-INDEPENDENT-MAPPING.md)（docs内文档使用同目录链接）。

共享代码与数据仅主线串行写；不撤销其他已完成修改。不自行公开发布、推送或删除历史语言成果。

## 远端仓库内容纪律（2026-11-27 主人指令，长期有效；每次动远端前先读这一节）

- **本地仓库 = 完整内容**：全量数据、开发文档、测试、计划、台账、`tmp/`。单一真相在这里。
- **所有远端仓库只放必要的东西**：运行时文件 + `说明.md`、`LICENSE`、`SPONSORS.md`、`issues.md`。
- 远端**绝对禁止出现**：
  - **任何 token / 密钥 / 账号 / 密码 / 凭据**（不写进任何文件，也不写进提交信息）；
  - **计划说明与开发文档**（`docs/` 下的路线图、交接、改进计划、内部规范、测试说明等）；
  - **测试内容**（`tests/`、`selftest.mjs`、`*.test.*`、E2E/门禁脚本）；
  - `tmp/`、备份目录、原始大体积数据（`data/*.json` 等仅在本地）。
- 远端文件白名单（现行；新增文件必须先加进白名单）：
  - 运行：`index.js`、`index.mjs`、`env.cjs`、`server.mjs`、`package.json`、`package-lock.json`、
    `cordis.patch.yml`、`index.d.ts`、`dist/core.mjs`、`dist/data.enc`、`dist/diwen.schema.json`、
    `skills/diwen/SKILL.md`、`.gitignore`
  - 交付说明与法务：`说明.md`、`README.md`、`LICENSE`、`NOTICE.md`、`SPONSORS.md`、`issues.md`、
    `sponsors/*.png`
- **数据不必保密**：客户端加密只提高提取成本，不是真保密。加密产物 `dist/data.enc` 可以随交付进远端；
  要保密的是**开发过程与方法**（设计推导、策展/评审流水线、测试与门禁、计划），这些一律留在本地。
- **流程**：本地改完 → 按白名单同步到各远端；推之前用白名单核对文件清单，白名单外的文件一律不进远端。
- **README / 说明.md 必须与远端同批更新**（2026-11-28 主人指令）：每次更新任何远端，同一次提交里必须核对 `README.md` 与 `说明.md`——
  版本号、依赖版本、概念/义项数量、覆盖率、许可条款、安装命令、链接，必须与**该仓实际随发布的制品**一致；
  拿不准的数字宁可不写，也不许留旧值。推之前逐条核对，推之后从远端读回来验证。
- 远端不做开发，只做交付。测试与文档一律留在本地。

### 同步三个远端的固定做法（2026-11-27 起；历史已重写、远端各只有 1 个提交）

| 远端 | 对应本地分支 | 文件数 | 推送方式 |
|---|---|---|---|
| `gitee.com/pondsi/diwen`（私有） | `delivery` | 32 | `git push --force gitee delivery:main` |
| `github.com/Pondsi/dsh-diwen`（公开） | `delivery` | 32 | `git push --force origin delivery:main`（在该交付树的工作副本里操作） |
| `github.com/Pondsi/Diwen`（公开，展示仓） | `delivery-showcase` | 17 | 用 `delivery-showcase` 树强制推同名 main |

- **本地 `main` = 全量**（全量数据、docs、tests、scripts、tmp 台账），**不再直接推任何远端**；
  它和远端已无共同历史，误推会覆盖远端交付树。
- 交付树的内容更新方法：在临时工作副本里按白名单增删文件 → `git checkout --orphan` 生成单提交
  → 更新本地 `delivery` / `delivery-showcase` 分支 → 强制推各远端。
- 远端历史已按主人指令重写（旧历史不可恢复地清除）；旧历史镜像备份在
  `F:\gzuo\diwen-remote-backup\`（`dsh-diwen.git` 1.1G、`diwen-showcase.git`、Release 正文 JSON）。

## Git / npm 凭据：一律静默，不许弹窗（2026-11-28 主人指令，长期有效）

**症状**：`git push` 到 GitHub／Gitee 时弹「Select an account」与「Select a credential helper」图形框，每次都要手点。

**根因**：系统级配置里有 `credential.helper=helper-selector`（Windows 版 Git 装了凭据助手选择器），且 `credential.helperselector.selected=manager`（选中 Git Credential Manager）。Git 会把 system → global → local 的 helper 叠加执行，**系统级先跑**，全局的 `store` 还没轮到，GUI 就先弹了。

**正确做法**（已验证：两个仓推送均静默返回 up-to-date，无弹窗）：

1. 按主机把助手链清空后只留 `store`——空值 `""` 会丢弃此前累积的 helper，从而压掉系统级的 helper-selector：

```bash
git config --global credential.https://github.com.helper ""
git config --global --add credential.https://github.com.helper store
git config --global credential.https://gitee.com.helper ""
git config --global --add credential.https://gitee.com.helper store
git config --global --unset-all credential.helperselector.selected
```

2. 凭据放 `~/.git-credentials`（`store` 直接读，纯文本、不走 GUI），条目形如
   `https://<user>:<token>@github.com`。
3. 所有推送命令都带 `GIT_TERMINAL_PROMPT=0`（宁可失败也不挂起等输入）。
4. **绝不**把 helper 设回 `manager`／`gcm`；仓库里不写任何 token。
5. npm 发布同理由此办理：令牌临时写入 `~/.npmrc` → 发布 → **立即还原并删除备份**。

**自检**（应静默、秒回）：

```bash
GIT_TERMINAL_PROMPT=0 git ls-remote gitee main      # 私有仓需要认证
GIT_TERMINAL_PROMPT=0 git push <remote> <ref>:main  # 已最新应回 Everything up-to-date
```
