# T6 扩展新词源研究（round186，2026-11-20）

> **用途**：T6 逼近 ~10⁵ 人类词汇义扩展的**新词源候选清单**（现成词源 chengyu1-4+terms 已枯竭，make-batch5 仅 8 新鲜词）。本文件记录已**联网核实**（GitHub API + raw 文件抽样）的开源中文词源，供 T6 恢复后策展使用。
> **状态**：T6 暂停（主人令 bulk 代批收尾后暂停，记录待后续）。本清单为恢复前置研究。
> **许可纪律**：迪文自定义许可（允许商用/禁再分发/署名）。词源须**宽松许可**（MIT/Apache/BSD/公有领域）方可纳入策展；**CC-BY-SA share-alike = 风险旗标**（传染再分发限制）；版权不明/proprietary = 拒绝。策展产出为迪文独立概念（lemma_zh 锚 + 纯中文定义），词源仅作**词形/义项参考**，须 faithful 引证留痕。

## 推荐短名单（已核实，宽松许可 + 大规模 + 有定义 + 纯中文）

| 排名 | 项目 | Stars | 许可 | 规模 | 有定义? | 格式 | 评定 |
|---|---|---|---|---|---|---|---|
| 1 | **pwxcoo/chinese-xinhua** | 11.8k | **MIT** | 264,434 词语 + 31,648 成语 + 14,032 歇后语 | **是**（explanation+pinyin+derivation） | JSON/CSV | **最佳**：纯中文词形+完整中文释义，直接可策展 |
| 2 | **thunlp/OpenHowNet** | 645 | **MIT**（仓库） | **237,973 义项**（已义项切分） | **是**（sememe DEF={}，POS，情感） | txt(zip) | **语义最契合**：sememe=最小语义单位，已分义；但中英混合（取 W_C），自定义 txt 解析，HowNet 核心数据有研究用途 caveat |
| 3 | **thunlp/THUOCL** | 1.16k | **MIT** | ~150k+ 词，11 领域 | 否（词+DF 词频） | TXT | 干净词形（IT/medical/law/food/animal/diming 等域） |
| 4 | **fxsjy/jieba** dict.txt | 35.2k | **MIT** | ~349k 条目 | 否（词+频+POS） | TXT | 最大词形库；须过滤非中文 |
| 5 | Embedding/Chinese-Word-Vectors | 12.3k | Apache-2.0 | 百万级（腾讯） | 否 | 外部 vocab | 仅词形；off-repo 下载 |

## 已核实下载 URL（raw）

- **#1 词语（264k，有定义）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/word.json`
- **#1 成语（31k，有定义）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/idiom.json`
- **#1 歇后语（14k）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/xiehouyu.json`
- **#2 OpenHowNet 数据**：`https://thunlp.oss-cn-qingdao.aliyuncs.com/OpenHowNet/resources.zip`（或 openhownet.thunlp.org/download）
- **#3 THUOCL 成语**：`https://raw.githubusercontent.com/thunlp/THUOCL/master/data/THUOCL_chengyu.txt`（11 域文件：IT/medical/law/food/animal/diming…）
- **#4 jieba 词典**：`https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt`

## 拒绝/风险（许可不合规）

- **CC-CEDICT**：**CC-BY-SA 4.0 share-alike = 风险旗标**；释义为英文非纯中文。canonical cc-cedict/cc-cedict API 404；镜像存在（mdsills/cccedict MIT-parser、edvardsr/cc-cedict）。**避免**用于 proprietary 策展。
- **dictkit/data-dicts**（9★）：释义丰富（现代汉语词典第7版/现代汉语大词典/新华成语大词典/重編國語辭典 CSV）**但 README 明确版权归原作者出版机构 = 版权 → 拒绝**。仅 MOE 重編國語辭典子集开放（CC-BY-ND，繁体）。
- **SogouLab/搜狗细胞词库**：**无开放数据仓库**；仅转换器（studyzy/imewlconverter、lewangdev/scel2txt、howl-anderson/scel2txt）。`.scel` 内容 proprietary Sogou，许可不明，无定义 → 拒绝。
- 现代汉语词典/汉语大词典 extracts：一般版权 scrape（见 dictkit）→ 拒绝，除非 MOE/open 子集。

## T6 恢复建议（策展策略）

1. **首选 #1 chinese-xinhua**（word.json+idiom.json，~295k 有定义中文条目，MIT）：直接策展为概念（lemma_zh=word，definitionZh=explanation 纯中文，bfo/nsm 按义判定）。规模最大且释义齐全。
2. **#2 OpenHowNet sememe** 作义项结构脚手架（237k 已分义，sememe↔NSM 对齐潜力），取 W_C 中文词形，注意研究用途 caveat。
3. **#3/#4 补词形**（THUOCL 域词/jieba 大词库），无定义者须模型策展定义（curate-local/curate-worker）。
4. **许可留痕**：每词源 source 字段引证（项目 URL + 许可），策展产出迪文独立概念（非复制词源文本，faithful 释义）。
5. **管线就绪**：`curate-local.mjs`（本地单线程）/`curate-worker.mjs`（1-D，恢复后限 3 并发）/`merge-fullcoverage.mjs`（lemma_zh 去重+gold 冻结+pin 同步）/`make-batch5.mjs`（新词源切片）。
6. **质量门**：definitionZh≥4字纯中文/bfo∈11/nsm⊆65/lemma_zh 唯一真实/Unihan 拼音/跨家族代批（bulk-review 管线复用）。

## 核实来源

- [pwxcoo/chinese-xinhua](https://github.com/pwxcoo/chinese-xinhua)
- [thunlp/OpenHowNet](https://github.com/thunlp/OpenHowNet)
- [thunlp/THUOCL](https://github.com/thunlp/THUOCL)
- [fxsjy/jieba](https://github.com/fxsjy/jieba)
- [Embedding/Chinese-Word-Vectors](https://github.com/Embedding/Chinese-Word-Vectors)
- [dictkit/data-dicts](https://github.com/dictkit/data-dicts)（拒绝：版权）
- [studyzy/imewlconverter](https://github.com/studyzy/imewlconverter)（搜狗转换器，非数据）

> 研究子代理 A 核实（GitHub API + raw 抽样，gh CLI 缺席用 curl）；子代理 B 补充域词源/成语 dataset 待并入。semanticApproval=false（词源研究非语义批准）。