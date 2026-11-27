# T6 扩展新词源研究（round186，2026-11-20，两子代理联网核实）

> **用途**：T6 逼近 ~10⁵ 人类词汇义扩展的**新词源候选清单**（现成词源 chengyu1-4+terms 已枯竭，make-batch5 仅 8 新鲜词）。本文件记录已**实际下载+逐条计数核实**（GitHub API + raw fetch，非 README 宣称）的开源中文词源，供 T6 恢复后策展使用。
> **状态**：T6 暂停（主人令 bulk 代批收尾后暂停，记录待后续）。本清单为恢复前置研究，**已核实可行**。
> **许可纪律**：迪文自定义许可（允许商用/允许再分发/须署名）。词源须**宽松许可**（MIT/Apache/BSD/公有领域/CC-BY 仅署名）方可纳入策展；**CC-BY-SA share-alike = 可用但须留痕**（其再分发限制与迪文 v2 不再冲突，衍出数据仍须保留 SA 归属说明）；GPL/LGPL/版权不明/proprietary = 拒绝。策展产出为迪文独立概念（lemma_zh 锚 + 纯中文定义），词源仅作**词形/义项参考**，须 faithful 引证留痕。

## 推荐短名单（已实际下载核实计数，宽松许可 + 大规模 + 有定义 + 纯中文）

| 排名 | 项目 | ★ | 许可 | 核实条目数 | 有定义? | 格式 | 评定 |
|---|---|---|---|---|---|---|---|
| 1 | **mapull/chinese-dictionary** | 855 | **MIT** | word **320,349**（285,985 有中文释义，99.4% 纯CJK）；idiom **49,639**（49,624 有释义+出处+例句） | **是** | JSON | **最佳**：净新增 43,388 词（40,683 有定义）+18,781 成语（超出 xinhua） |
| 2 | **pwxcoo/chinese-xinhua** | 11.8k | **MIT** | **ci.json 264,434 词语**（264,397 有定义，99.3% CJK）；idiom 30,895；**word.json 16,142 单字**；xiehouyu 14,032 | **是**（歇后语除外） | JSON | 词语释义齐全；**注意 264k 词语在 ci.json 非 word.json** |
| 3 | **dongrixinyu/JioNLP** | 3.9k | **Apache-2.0** | word_dictionary **33,988**（33,873 有定义；**11,680 编号多义 1./2./3.**）；xiehouyu 17,144；idiom 30,895+freq | **是，已分义** | zip→TSV | **最佳义项脚手架**（编号多义直接对应义项切分） |
| 4 | **amzxyz/rime-wanxiang-data** | 2.0k | **CC-BY-4.0**（仅署名，非SA→OK） | jichu **1,559,061**（99.99% CJK）；yixue 21,426/huaxue 33,091/yaopin 19,929 | 否（词+带调拼音+词频） | dict.yaml TSV | 最大词形库+域词（医学/化学/药品）；须模型策展定义 |
| 5 | **thunlp/THUOCL** | 1.2k | **MIT** | **157,172**/11域：medical 18,749/IT 16,000/law 9,896/caijing 3,830/chengyu 8,519/diming 44,805 | 否（词+DF） | TXT | 干净域词形（diming.txt 用 CR-only 换行，naive wc -l=0） |
| 6 | **thunlp/OpenHowNet** | 645 | **MIT**（仓库） | **237,973 义项**（已分义） | **是**（sememe DEF={}，POS，情感） | txt(zip) | sememe=最小语义单位↔NSM 对齐潜力；中英混合取 W_C，研究用途 caveat |
| 7 | **fxsjy/jieba** dict.txt | 35.2k | **MIT** | ~349k 条目 | 否（词+频+POS） | TXT | 最大词形库之一；过滤非中文 |

**净新增产量（已计算）**：mapull 超出 xinhua **43,388 词（40,683 有定义）+18,781 成语**；mapull∪xinhua = **322,062 不同 lemma**。JioNLP 仅新增 1 lemma 但是最佳义项脚手架。

## 已核实下载 URL（全部 HTTP 200）

- **#1 mapull 词语（320k，有定义）**：`https://raw.githubusercontent.com/mapull/chinese-dictionary/main/word/word.json`
- **#1 mapull 成语（49k，有定义+出处+例句）**：`https://raw.githubusercontent.com/mapull/chinese-dictionary/main/idiom/idiom.json`
- **#2 xinhua 词语（264k，有定义）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/ci.json`（`{ci, explanation}`）
- **#2 xinhua 成语（30,895）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/idiom.json`
- **#2 xinhua 单字（16,142）**：`https://raw.githubusercontent.com/pwxcoo/chinese-xinhua/master/data/word.json`
- **#3 JioNLP 词典（33,988，编号多义）**：`https://raw.githubusercontent.com/dongrixinyu/JioNLP/master/jionlp/dictionary/chinese_word_dictionary.zip`（另 xiehouyu.zip）
- **#4 rime-wanxiang 基础（1.56M）**：`https://raw.githubusercontent.com/amzxyz/rime-wanxiang-data/wanxiang/dicts/jichu.dict.yaml`（另 yixue/huaxue/yaopin）
- **#5 THUOCL 医学**：`https://raw.githubusercontent.com/thunlp/THUOCL/master/data/THUOCL_medical.txt`（另 _law/_IT/_caijing）
- **#6 OpenHowNet**：`https://thunlp.oss-cn-qingdao.aliyuncs.com/OpenHowNet/resources.zip`（或 openhownet.thunlp.org/download）
- **#7 jieba**：`https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt`

## 次要（已核实，补充用）

- [drkameleon/complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) MIT ★337，`main/complete.json` **11,470** HSK 2.0/3.0 词（pinyin/POS/freq；释义**英文**须策展中文）。
- [ivankra/hsk30](https://github.com/ivankra/hsk30) MIT ★91 CSV。
- [mozillazg/pinyin-data](https://github.com/mozillazg/pinyin-data) MIT ★1,526 `kTGHZ2013.txt`=通用规范汉字表 8,105（仅拼音）。
- [hotvulcan/finance_i18n](https://github.com/hotvulcan/finance_i18n) MIT ★17 ~11k 财务术语 en→zh。
- [yebuqiu/open-termbank](https://github.com/yebuqiu/open-termbank) Apache-2.0 + 数据 CC-BY-4.0，9 域 CSV（小）。
- [qianchang/zici](https://github.com/qianchang/zici) MIT ★32 现代汉语常用字表+字频。

## 拒绝/风险（许可不合规，已核实）

- **CC-CEDICT**：CC-BY-SA 4.0 share-alike = 风险旗标；释义英文非纯中文。
- **dictkit/data-dicts**（9★）：释义丰富（现代汉语词典第7版/汉语大词典/新华成语大词典/重編國語辭典）**但 README 明确版权归原作者出版机构 = 版权 → 拒绝**。仅 MOE 重編國語辭典子集开放（CC-BY-ND，繁体）。
- **rime-ice** GPL-3.0 ★20,287；**rime-essay** LGPL-3.0；**makemeahanzi** NOASSERTION（CC-CEDICT-derived）；**jingmo** GPL-3.0 → 拒绝（copyleft）。
- **KellyHwong/EECS-Terminology**：仓库 MIT 但数据=Microsoft Term Collection 28,620 行，description 空 → 出处风险。
- **GopherCoder/dictionary-of-chinese**（谚语/成语）/ **lxs602/Chinese-Mandarin-Dictionaries** / **Chengxcy/rime_clinic**：无 license（+版权词典）→ 拒绝。
- **SogouLab/搜狗细胞词库**：无开放数据仓库，仅转换器（studyzy/imewlconverter 等），.scel proprietary → 拒绝。
- **BCC/CCL**：未找到开放词频仓库。**无宽松许可带定义的谚语 dataset**——xiehouyu（谜面/谜底）是唯一开放谚语类源。

## T6 恢复建议（策展策略）

1. **首选 #1 mapull/chinese-dictionary**（word.json 320k + idiom.json 49k，MIT，释义齐全，净新增 43k 词）+ **#2 xinhua ci.json 264k**（并集 322k lemma）：直接策展为概念（lemma_zh=词，definitionZh=explanation 纯中文，bfo/nsm 按义判定）。
2. **#3 JioNLP 编号多义**（11,680 多义词）作义项切分脚手架（1./2./3. 直接对应 sense_key）。
3. **#6 OpenHowNet sememe** 作语义结构（237k 已分义，sememe↔NSM 对齐），取 W_C 中文词形，注意研究用途 caveat。
4. **#4 rime-wanxiang（1.56M）/#5 THUOCL 域词/#7 jieba** 补词形（无定义者模型策展定义，curate-local/curate-worker）。
5. **许可留痕**：每词源 source 字段引证（项目 URL + 许可），策展产出迪文独立概念（非复制词源文本，faithful 释义）。CC-BY-4.0（rime-wanxiang/open-termbank）须署名留痕。
6. **管线就绪**：`curate-local.mjs`（本地单线程）/`curate-worker.mjs`（1-D，恢复后限 3 并发）/`merge-fullcoverage.mjs`（lemma_zh 去重+gold 冻结+pin 同步）/`make-batch5.mjs`（新词源切片）。
7. **质量门**：definitionZh≥4字纯中文/bfo∈11/nsm⊆65/lemma_zh 唯一真实/Unihan 拼音/跨家族代批（bulk-review 管线复用）。
8. **规模估算**：mapull∪xinhua 322k lemma + JioNLP/rime 域词 → 远超 ~10⁵ 人类词汇义目标（round184 证 T6 可达）；策展+去重+质量门后逼近 ~10⁵ 可行。

## 核实来源（两子代理实际下载+计数）

- [mapull/chinese-dictionary](https://github.com/mapull/chinese-dictionary) · [pwxcoo/chinese-xinhua](https://github.com/pwxcoo/chinese-xinhua) · [dongrixinyu/JioNLP](https://github.com/dongrixinyu/JioNLP)
- [amzxyz/rime-wanxiang-data](https://github.com/amzxyz/rime-wanxiang-data) · [thunlp/THUOCL](https://github.com/thunlp/THUOCL) · [thunlp/OpenHowNet](https://github.com/thunlp/OpenHowNet) · [fxsjy/jieba](https://github.com/fxsjy/jieba)
- 拒绝参照：[dictkit/data-dicts](https://github.com/dictkit/data-dicts)（版权）· [KellyHwong/EECS-Terminology](https://github.com/KellyHwong/EECS-Terminology)（出处风险）

> 研究子代理 A（GitHub API+raw 抽样）+ B（实际下载+逐条计数，修正 word.json/ci.json 混淆）核实。semanticApproval=false（词源研究非语义批准）。