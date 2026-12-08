# ROUND274 状态

> 2026-12-08 | 私有包身份规范（名字/作者长度约束 + 版本循环 99.99.99→00.00.01）+ 全面体检（npm audit 0 漏洞 / 无 TODO / 性能健康 / 帮助文本补齐）。三包发 8.38.0。

## 一、私有包身份规范（用户要求）

| 约束 | 规则 | 落点 |
|---|---|---|
| 名字长度 | `manifest.name` 非空且 ≤64 字符 | export 期拒（超长不写盘）+ validate 期拒 |
| 作者名 | 非空且 ≤32 字符；导出缺省 `Pondsi`（项目署名） | export 缺省填充 + validate 拒缺失/超长 |
| 版本号 | 每段 1–2 位数字（上限 99.99.99，总长 ≤8） | export/validate 双期校验 |
| 版本循环 | `nextPrivateVersion`：99.99.99 → 00.00.01（顶格回绕） | 新函数 + CLI `private version-next` |

**实现**：`src/lexicon/private-package.js` 新增 `PKG_NAME_MAX=64` / `PKG_AUTHOR_MAX=32` / `PKG_AUTHOR_DEFAULT='Pondsi'` / `PKG_VERSION_RE` / `nextPrivateVersion()`；`exportPrivatePackage` 作者缺省 Pondsi、名字/版本导出期拒；`validatePrivatePackage` 三约束错误级。CLI 增 `private version-next <x.y.z>`。

**测试**：zh-private-package 38→**41**（+3：循环规则 / validate 约束 / export 规范）。实测 `next('99.99.99')='00.00.01'`、`next('1.0.0')='01.00.01'`、`'100.0.0'` 拒。

## 二、全面体检（用户要求）

| 面 | 检查 | 结果 |
|---|---|---|
| 依赖供应链 | `npm audit`（官方 registry） | **0 漏洞** |
| TODO/FIXME/HACK | src/ 全扫 | 无真实标记（两处为 U+XXXX 注释误报） |
| 性能 | /char x50 ≈346ms（~7ms/次热缓存）、/find limit=100 x10 ≈47ms（~4.7ms/次） | 健康，无回归 |
| 安全 | 私有包路径穿越（assertSafeNamespace + 目录逃逸双防护）、密钥模式（SECRET_PATTERNS）、CLI version-next（纯计算无注入面） | 无新增攻击面 |
| 质量 | CLI 帮助文本缺 export/import/uninstall（历史遗留） | **已补齐**（含 version-next 与约束说明） |

## 三、回归终态

run-all **720/0**；standalone **76/76**（重跑干净——首轮 dsh-docs 因徽章版本 8.37→8.38 未重生成而失败，重生成后通过）；publish-smoke **14/14**；contract-audit 6/6；merge-graph 4/4。

## 四、版本与发布

- 四 package **8.38.0**；data.enc 123 文件（无数据变更）。
- SCHEMA_VERSION 维持 **1.6.0**（本轮无 api-spec 变化）。
