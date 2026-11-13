# 变异测试报告（mutation testing）

> 由 `npm run mutation` 生成。变异体 = 对核心源码做一处确定性改写，
> 测试全通过即视为「存活」（说明断言没覆盖到该行为）。

- 生成时间：2026-11-13T17:04:38.822Z
- 环境：Node v24.22.2
- 变异体总数：22（有效 22，锚点失效 0，执行异常 0）
- **杀死率：100.0%**（杀死 22 / 有效 22）
- 总耗时：27.4 秒

## 逐个结果

| 变异体 | 目标 | 文件 | 结果 | 说明 |
| --- | --- | --- | --- | --- |
| M01-s3a-max | S3a 取值上界 | `src/core/constants.js` | ✅ 杀死 | ✗ 组合空间 1500 |
| M02-s3b-max | S3b 取值上界 | `src/core/constants.js` | ✅ 杀死 | ✗ 组合空间 1500 |
| M03-min-hamming | 汉明距离下限 | `src/core/constants.js` | ✅ 杀死 | ✗ 汉明约束 ≥ 6 |
| M04-cell-size | 单格显示尺寸 | `src/render/index.js` | ✅ 杀死 | ✗ SPEC 几何常量逐项一致 |
| M05-max-columns | 单行最多词块数 | `src/render/index.js` | ✅ 杀死 | ✗ SPEC 几何常量逐项一致 |
| M06-default-columns | 默认列数上限 4 | `src/render/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M06-default-columns:锚点命中 0 次（需恰好 1 次）：src/render/index.js |
| M07-fits-boundary | fits 边界（<= → <） | `src/render/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M07-fits-boundary:锚点命中 0 次（需恰好 1 次）：src/render/index.js |
| M08-s8-modulus | S8 取模收敛 | `src/core/s8.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M08-s8-modulus:锚点命中 0 次（需恰好 1 次）：src/core/s8.js |
| M09-s8-zero-offset | S8 零值参与贡献 | `src/core/s8.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M09-s8-zero-offset:锚点命中 0 次（需恰好 1 次）：src/core/s8.js |
| M10-fnv-offset | FNV-1a 偏移基数 | `src/render/outer.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M10-fnv-offset:锚点命中 0 次（需恰好 1 次）：src/render/outer.js |
| M11-conf-ticks | 置信刻度总数 | `src/render/outer.js` | ✅ 杀死 | ✗ SPEC 置信刻度实测 0..20 |
| M12-pad-zero | pad=0 的空值语义（?? → ||） | `src/render/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M12-pad-zero:锚点命中 0 次（需恰好 1 次）：src/render/index.js |
| M13-deep-equal | 深比较自反性 | `src/codec/patch.js` | ✅ 杀死 | ✗ CLI diff 文本含原值 |
| M14-s8-dot-count | S8 点阵点数公式 | `src/core/s8.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M14-s8-dot-count:锚点命中 0 次（需恰好 1 次）：src/core/s8.js |
| M15-norm-relations-dedupe | 规范形关系去重 | `src/normalize/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M15-norm-relations-dedupe:锚点命中 0 次（需恰好 1 次）：src/normalize/index.js |
| M16-axiom-requires | 公理前置检查 | `src/compose/axioms.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M16-axiom-requires:锚点命中 0 次（需恰好 1 次）：src/compose/axioms.js |
| M17-structure-scope-range | 结构层 scope 越界检查 | `src/validate/structure.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M17-structure-scope-range:锚点命中 0 次（需恰好 1 次）：src/validate/structure.js |
| M18-structure-relation-endpoint | 关系端点存在性检查 | `src/validate/structure.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M18-structure-relation-endpoint:锚点命中 0 次（需恰好 1 次）：src/validate/structure.js |
| M19-mapping-status | 映射三态判定 | `src/mapping/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M19-mapping-status:锚点命中 0 次（需恰好 1 次）：src/mapping/index.js |
| M20-decision-budget | 预算超限降级 unknown | `src/validate/decision.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M20-decision-budget:锚点命中 0 次（需恰好 1 次）：src/validate/decision.js |
| M21-alias-apply | 词根别名替换 | `src/normalize/aliases.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M21-alias-apply:锚点命中 0 次（需恰好 1 次）：src/normalize/aliases.js |
| M22-gcd-audit-forbidden | GCD 禁用关键字审计 | `src/gcd/index.js` | ✅ 杀死 | ✗ MUT 现源锚点全部有效（防目录过期） — M22-gcd-audit-forbidden:锚点命中 0 次（需恰好 1 次）：src/gcd/index.js |

## 存活的变异体（需要补断言）

无：全部变异体都被测试杀死。

## 判定口径

- killed：测试套件失败（非零退出或输出含失败标记）→ 断言有效。
- survived：测试全部通过 → 该行为的断言缺失或过弱。
- invalid：锚点命中次数 ≠ 1（源码改动导致目录过期）→ 不计入杀死率。
- error：执行器异常（超时/环境）→ 不计入杀死率，避免把基础设施问题当成测试强度。
