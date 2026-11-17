# 中文显式词形映射入口（第72轮）

现行总原则见 LANGUAGE-INDEPENDENT-MAPPING.md：语言自身为锚点，禁止其他语言充当语义参考；当前只做中文。

## 调用

```js
import { mapText } from './src/index.js';
const result = mapText('给予水', undefined, { lang: 'zh' });
```

显式 `lang:'zh'` 经公开入口传至实际匹配器，只注册 `lemma_zh`，不自动混入 `lemma_en`。旧别名表没有逐项语言来源，故此模式先保守地只接受含汉字且不含拉丁字母的别名。这不是“汉字=中文”的完整语言学定义；混写词、借词及非汉字中文形式需后续中文证据审查，不套用其他语言定义。

未传lang时仍是历史中英混合兼容模式，**不是已经符合独立映射规范的中文入口**。新中文任务必须显式传lang:'zh'；默认迁移尚未完成，不能把兼容行为当成规范例外。

本轮未实现其他显式lang，传入非zh值会报RangeError；没有恢复其他语言工作，也没有删除现存其他语言表层包或历史直接调用方式。

## 不变项

- 默认 minCoverage 仍为0.4，minRoots仍为1，分词开关保持；未采用待确认阈值。
- 覆盖率分母仍计汉字和ASCII字母，因此中文模式中未匹配的拉丁片段仍属未解析内容，不靠缩分母虚增覆盖率。
- 第72轮未迁移roots、简繁表层包、旧英文gold及lemmaIndex/evaluateMapping；第73轮后evaluateMapping预测选项已可显式zh，gold仍是历史兼容材料，不是独立中文金标。
- 模式已进入缓存键；键采用JSON结构序列化，非字符串别名目标不进入缓存，以防旧拼接签名碰撞与隐式类型混淆。

## 尚未完成

这只完成词形入口隔离，不证明中文独立义项完整、旧共享ID语义正确、评测真值独立或多语言可以合并。

第70轮发现的缓存缺陷已在第72/81/82轮分别做有界修复，第83轮另加每lex签名项数上限。修复与验收范围见对应轮次报告，不代表缓存普遍安全；root活引用及全局内存字节界不作新保证。

后续：中文本地义项ID与中文定义/来源/上下文/边界/反例；独立中文评测证据；迁移默认生产调用并逐一核验。不得仅将英文gold翻译/改成旧ID就称完成独立标注。

验收门禁：tests/zh-explicit-mapping-mode.mjs。原始回归与完整输出比较：tmp/research-20261116/round72-zh-entry/verification.json。

## CLI显式中文模式（第74轮）

命令：`node src/cli.js mapping-eval data/mapping-eval.json --lang zh --out <本次报告绝对路径>`。

仅接受分开的`--lang zh`一次；缺值、重复、其他值或等号形式均拒绝。参数错误在读取用例和写报告之前抛出。未传仍保持历史混合默认，不能把此增量当默认迁移完成。退出码仍用旧F1>=0.5阈值，不为中文模式改变；旧gold只用于历史兼容检查，报告明确非独立中文验收。`--out`成功路径仍是用户指定的覆写语义，使用独立路径保留既有成果；未改变其他CLI命令。

## 覆盖率公开入口（第84轮）

measureCoverage(cases, { lang: 'zh', segmentZh: true })经公开入口传至mapText；lexicon、minRoots、minCoverage沿用已有选项。显式zh结果包含mappingMode: 'zh'与independentChineseEvaluation: false，ormatCoverageReport明示仅词形/字符覆盖，不构成独立中文语义验收。

即使cases为空，非undefined且非zh的lang也在循环前抛RangeError。未传lang、空选项及lang:undefined保留历史混合默认结果/报告；本增量不等于全局默认迁移。空集比率的历史NaN行为本轮不改。覆盖分母、停用词、阈值、gold与独立义项均未改；类型声明明确可用选项但实际编译须独立验证。

专项：tests/zh-coverage-mapping-mode.mjs。

### 第84轮最终兼容边界

运行时仅接受lang未定义或zh；zh-TW、ZH、空串、null、数字均拒绝，不自动识别语言。options:null仍抛TypeError。空集三个比率仍NaN，报告仍NaN%。coverage与mapText均用RangeError，但错误文案不同，未承诺逐字一致。

类型最终采用已知选项提示重载与原unknown兼容重载，避免破坏历史宽类型调用。此声明不是严格静态门禁，非法选项可经unknown重载被编译接受，由运行时拒绝。项目本地与PATH未发现tsc，未执行真实编译。
