# GCD 兼容性报告

> 本报告由 scripts/gcd-compat.mjs 生成（无需 Python）。
> 真实 token 级约束验证脚本：scripts/gcd_xgrammar_test.py（本机当前无 Python，未执行）。

## 1. 关键字审计

| 项 | 结果 |
|---|---|
| 结论 | 通过（仅使用 GCD 可靠关键字） |
| 使用关键字 | $schema, additionalProperties, enum, items, maximum, minItems, minLength, minimum, pattern, properties, required, type |
| 禁用关键字 | 无 |
| 未知关键字 | 无 |

## 2. 接受 / 拒绝语料

| 用例 | 期望 | 实得 | 结果 |
|---|---|---|---|
| 最小合法文档 | accept | accept | ✓ |
| 结构树 + 时体 | accept | accept | ✓ |
| wid + relations + ref | accept | accept | ✓ |
| 未知顶层字段 | reject | reject | ✓ |
| 词内多余字段 | reject | reject | ✓ |
| s4 非法枚举 | reject | reject | ✓ |
| s3a 越界 | reject | reject | ✓ |
| 缺必填 s6 | reject | reject | ✓ |
| scope 自指 | reject | reject | ✓ |
| wid 非法格式 | reject | reject | ✓ |
| 关系类型非法 | reject | reject | ✓ |
| 关系端点缺失 | reject | reject | ✓ |
| ref 缺 type | reject | reject | ✓ |
| ref 非法 BFO 类型 | reject | reject | ✓ |
| time 空串 | reject | reject | ✓ |

合计 15/15。

## 3. 与真实引擎的差距（如实说明）

- 已做：Schema 关键字可判定性审计 + 接受/拒绝语料（证明约束语义本身自洽）。
- 真实引擎：已用 xgrammar 0.2.9 跑通 10/10（见 gcd-xgrammar-report.md）：Schema 编译为语法，字节词表逐字符接受/拒绝。
- 复现：python scripts/gcd_xgrammar_test.py（需 xgrammar；本机 venv 见 docs）。
