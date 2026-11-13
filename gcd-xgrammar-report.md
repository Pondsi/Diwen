# GCD 真实引擎验证（XGrammar）

> 引擎：xgrammar（Python 扩展），字节级词表（256 个单字节 token），无外部 tokenizer 依赖。
> 方法：Schema 编译为语法 → 逐字符 accept_string → is_completed 判定。

| 用例 | 期望 | 实得 | 结果 |
|---|---|---|---|
| 合法文档应被接受 | accept | accept | PASS |
| 未知字段应被拒绝 | reject | reject | PASS |
| 非法枚举应被拒绝 | reject | reject | PASS |
| 越界整数应被拒绝 | reject | reject | PASS |
| 缺必填字段应被拒绝 | reject | reject | PASS |
| 空 time 应被拒绝 | reject | reject | PASS |
| ref 非法 BFO 类型应被拒绝 | reject | reject | PASS |
| 非法关系类型应被拒绝 | reject | reject | PASS |
| 结构树 + 时体应被接受 | accept | accept | PASS |
| wid + relations 应被接受 | accept | accept | PASS |

合计 10/10。
