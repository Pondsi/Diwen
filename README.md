# Diwen

迪文是一套带人类可读渲染的形式化知识表示系统，而非可发音的自然语言。它的严谨性不来自“绝对无歧义”（哲学上不可达），而来自分层可验证：每一层只承诺它实际能保证的东西，任何失败都可定位到具体层和位置。

## 文档

- **最新：完整设计 v6.0（本体论修正版）**：[迪文完整设计 v6.0](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v6.0.md)
  - 核心架构、本体规范、机器层 Schema、9 格方案、28 音节方案**已冻结**
  - 关键修正：**本体 = 抽象结构规范**（槽位/构建/解读/语义）；9 格图像、JSON/GCF、发音都是**可替换的表现形式**
  - 含 10 项按优先级排序的待构建事项 + 工具链 + 术语表
- 完整设计 + WArmy 集成 + 验证：[迪文完整设计 v5.0](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v5.0.md)
- 完整方案文档：[迪文最终方案 v4.0](./%E8%BF%AA%E6%96%87%E6%9C%80%E7%BB%88%E6%96%B9%E6%A1%88-v4.0.md)

## 原型

- 编解码原型（可运行，`node diwen-prototype.js`）：[diwen-prototype.js](./diwen-prototype.js) · [实测输出 diwen-output.txt](./diwen-output.txt)

> v5.0 原型已跑通：往返保真 5/5 · GCD 合法性 4/4 · Compaction Gate 逐条决策 · 9 格渲染。
>
> v6.0 相对 v5.0 的硬性提升：汉明距离要求 ≥ 4 → **≥ 6**；Schema 只保留 GCD 可靠关键字；S8 明确只存在于视觉层。

## 派生文件（由 v6.0 自动提取 / 校验）

| 文件 | 内容 | 校验 |
|---|---|---|
| [diwen-schema-v6.json](./diwen-schema-v6.json) | v6.0 §3.2 机器层 Schema（可直接给 GCD 引擎用） | JSON 合法 |
| [s1-enum-v6.txt](./s1-enum-v6.txt) | S1 全部 45 个枚举值 | 9 角色 × 5 量词，无重复 |
| [pronunciation-table-v6.csv](./pronunciation-table-v6.csv) | 28 个 CV 音节表 | 28 行，syllable = consonant+vowel |
| [TODO-v6.md](./TODO-v6.md) | §九 十项待构建事项勾选清单 | 10 条 |
| [diff-audit-v6.md](./diff-audit-v6.md) | v5.0 → v6.0 变更摘要自洽性审计 | 9 条判定 + 7 项真实不一致 |

> ⚠️ [diff-audit-v6.md](./diff-audit-v6.md) 记录了 v6.0 与 v5.0 之间的真实不一致（如 WArmy 五接入点整节被删、v6.0 称“实现待启动”但原型已存在、GCF 对 TOON 的百分比从 44% 改为 29—32%）。**v6.0 正文保持原文未改**，差异以审计形式留档待确认。

Copyright (c) [2026] [Pondsi]
All rights reserved.

This code and Content is not licensed for use, modification, or distribution 
without the express written permission of the copyright holder.
