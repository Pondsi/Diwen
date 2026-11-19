# Round183 真实域 Gold 质量审计表

语义批准：false。本表为**审计提案**（非批准），供主人裁定 gold 清理范围。基线＝1-D pro+flash 增强标签 vs gold_A(436, qwen4-only)。
判定原则：公理②④（复合词构件无独立实义/无证不立→verbatim）+ jieba 复合词构件判定 + 1-D 交叉拒答/共识 + 辞书定义适用性。

错误总计 101（pro|flash 并集）。分类：{"compoundInternalRefused":20,"compoundInternalMapped":54,"fineGrainedConsensus":8,"genuineGap":5,"other":14}

## A 类·复合词构件 + 模型一致拒答（gold 强制映射可疑）（20）

★＝已纳入保守纠正提案（11 条，gold 义项语言学明确不成立）；其余字仍承载义，属覆盖扩张目标，不宜改 verbatim。

| id | 字 | 复合词 | 句子 | gold义 | pro | flash | 裁定 |
|---|---|---|---|---|---|---|---|
| A0009 | 里 | 哪里 | 那我问你你是哪里人 | inside | null | null | 「里」仅为复合词「哪里」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 inside 可疑，应 ve |
| A0011★ | 道 | 知道 | 我想知道你和本山大叔谁能忽悠谁 | principle | null | null | 「道」仅为复合词「知道」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 principle 可疑，应 |
| A0035★ | 打 | 打算 | 哎哟,不错嘛,你们有没有结婚的打算 | make | null | null | 「打」仅为复合词「打算」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 make 可疑，应 verb |
| A0037 | 中 | 初中 | 眼熟?!!笨蛋耳熟吧,敢问你哪初中的 | middle | null | null | 「中」仅为复合词「初中」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 middle 可疑，应 ve |
| A0048★ | 折 | 折腾 | 大半夜折腾,真难受 | bend | null | null | 「折」仅为复合词「折腾」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 bend 可疑，应 verb |
| A0049★ | 生 | 卫生 | 你喜欢用什么牌的卫生巾 | alive | null | null | 「生」仅为复合词「卫生」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 alive 可疑，应 ver |
| A0075★ | 志 | 同志 | 我就是妹子,没有同志倾向 | aspiration | null | null | 「志」仅为复合词「同志」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 aspiration 可疑， |
| A0153★ | 道 | 知道 | 早知道昨晚就不拒绝那个学长了 | principle | null | null | 「道」仅为复合词「知道」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 principle 可疑，应 |
| A0187 | 火 | 火车 | 你回家的火车票抢到了吗 | fire | null | null | 「火」仅为复合词「火车」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 fire 可疑，应 verb |
| A0211 | 感 | 喜感 | 不怎么帅，很喜感 | feel | null | null | 「感」仅为复合词「喜感」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 feel 可疑，应 verb |
| A0218 | 火 | 火车 | 一个人坐火车好无聊 | fire | null | null | 「火」仅为复合词「火车」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 fire 可疑，应 verb |
| A0247★ | 开 | 开心 | 各种不开心、不准说我 | open | null | null | 「开」仅为复合词「开心」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 open 可疑，应 verb |
| A0264★ | 道 | 知道 | 我也在陪着一个人,但是他不知道 | principle | null | null | 「道」仅为复合词「知道」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 principle 可疑，应 |
| A0303 | 尖 | 太尖 | 你的嘴太尖了,不跟你 | point | null | null | 「尖」仅为复合词「太尖」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 point 可疑，应 ver |
| A0333★ | 道 | 知道 | 我看你也不知道骗我的 | principle | null | null | 「道」仅为复合词「知道」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 principle 可疑，应 |
| A0347 | 火 | 火车 | 帮我弄张火车票撒 | fire | null | null | 「火」仅为复合词「火车」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 fire 可疑，应 verb |
| A0356 | 正 | 正太 | 正太分布公式的不定积分是哪个函数 | straight | null | null | 「正」仅为复合词「正太」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 straight 可疑，应  |
| A0367 | 数 | 算数 | 你说话不算数啊,我终于还是来单位加班啦〜 | number | null | null | 「数」仅为复合词「算数」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 number 可疑，应 ve |
| A0430★ | 打 | 打赌 | 我打赌输了,愿赌服输给你的 | make | null | null | 「打」仅为复合词「打赌」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 make 可疑，应 verb |
| A0432★ | 行 | 流行 | 这句话最近很流行诶 | walk | null | null | 「行」仅为复合词「流行」构件，无独立实义；pro+flash 一致拒答。gold 强制映射 walk 可疑，应 verb |

## B 类·pro+flash 一致选他义（细粒度，模型常更优）（8）

跨模型共识 ≠ gold；须辞书复核裁定，部分模型选择更优（能→possibility、给→give、冷→cold）。纠正含循环风险，慎批。

| id | 字 | 复合词 | 句子 | gold义 | pro | flash | 裁定 |
|---|---|---|---|---|---|---|---|
| A0014 | 地 | 地 | 孔孟之乡，礼仪之帮。美女盛产地 | region | place | place | pro+flash 一致选 place（c131）≠gold region（c734）；跨模型共识候选义须辞书复核裁定。 |
| A0056 | 说 | 说 | 当然不是，说他的人才是。 | say | blame | blame | pro+flash 一致选 blame（c84）≠gold say（c31）；跨模型共识候选义须辞书复核裁定。 |
| A0125 | 时 | 时 | 今时今日这样的服务态度怎么行？ | time | current | current | pro+flash 一致选 current（c151）≠gold time（c1346）；跨模型共识候选义须辞书复核裁定 |
| A0135 | 给 | 给 | 你给别人也这么说的 | impose | for | for | pro+flash 一致选 for（cnull）≠gold impose（c3143）；跨模型共识候选义须辞书复核裁定。 |
| A0169 | 给 | 给 | 有人给你发工资吗 | impose | give | give | pro+flash 一致选 give（c11）≠gold impose（c3143）；跨模型共识候选义须辞书复核裁定。 |
| A0263 | 能 | 能 | 你能不能不敷衍我 | be_competent | possibility | possibility | pro+flash 一致选 possibility（cnull）≠gold be_competent（c3178）；跨模 |
| A0316 | 冷 | 冷 | 好冷 哪里复制粘贴来的 | quiet | cold | cold | pro+flash 一致选 cold（c1038）≠gold quiet（c2540）；跨模型共识候选义须辞书复核裁定。 |
| A0355 | 时 | 时 | 你感冒时是不是叫禽流感 | time | moment | moment | pro+flash 一致选 moment（c153）≠gold time（c1346）；跨模型共识候选义须辞书复核裁定。 |

## C 类·复合词构件 + 模型映射他义（细粒度判别）（54）

多为跨家族固有歧义（大 big/scale、时 time/moment），覆盖扩张难消，属不可约上限主体。

| id | 字 | 复合词 | 句子 | gold义 | pro | flash | 裁定 |
|---|---|---|---|---|---|---|---|
| A0019 | 记 | 日记 | 喜欢吸血鬼日记里的大门！ | written_record | written_record | null | 「记」在复合词「日记」中；gold=written_record，模型选 written_record/null，须核复 |
| A0020 | 生 | 生活 | 爱是你我，用心交织的生活~ | alive | alive | null | 「生」在复合词「生活」中；gold=alive，模型选 alive/null，须核复合词义是否承载该字义。 |
| A0026 | 间 | 人间 | 最爱没有之一 红亮的颜色 肥腻的汤汁 人间美味 | between | between | null | 「间」在复合词「人间」中；gold=between，模型选 between/null，须核复合词义是否承载该字义。 |
| A0036 | 心 | 心肝 | 你是我的心肝宝贝甜蜜饯 | heart | mind | mind | 「心」在复合词「心肝」中；gold=heart，模型选 mind/mind，须核复合词义是否承载该字义。 |
| A0045 | 大 | 大美女 | 赵迪是个大美女～ | scale | big | scale | 「大」在复合词「大美女」中；gold=scale，模型选 big/scale，须核复合词义是否承载该字义。 |
| A0067 | 手 | 手机 | 手机里好友为啥没有你 | portable | null | portable | 「手」在复合词「手机」中；gold=portable，模型选 null/portable，须核复合词义是否承载该字义。 |
| A0068 | 会 | 我会 | 嗯嗯，我会自己盖被子哦 | be_able_to | null | be_able_to | 「会」在复合词「我会」中；gold=be_able_to，模型选 null/be_able_to，须核复合词义是否承载该 |
| A0069 | 干 | 干嘛 | 不想上课你想干嘛？！好好活着吧亲！ | do | null | do | 「干」在复合词「干嘛」中；gold=do，模型选 null/do，须核复合词义是否承载该字义。 |
| A0070 | 密 | 隐密 | 那我想和你说隐密的话 | secret | null | secret | 「密」在复合词「隐密」中；gold=secret，模型选 null/secret，须核复合词义是否承载该字义。 |
| A0074 | 头 | 牛头 | 你回答的牛头不对马嘴 | head | head | null | 「头」在复合词「牛头」中；gold=head，模型选 head/null，须核复合词义是否承载该字义。 |
| A0087 | 湿 | 潮湿 | 我的心像大雨将至那么潮湿 | wet | null | wet | 「湿」在复合词「潮湿」中；gold=wet，模型选 null/wet，须核复合词义是否承载该字义。 |
| A0088 | 清 | 清新 | 看什么 重口味还是小清新？ | clear | null | unmixed | 「清」在复合词「清新」中；gold=clear，模型选 null/unmixed，须核复合词义是否承载该字义。 |
| A0089 | 听 | 好听 | 嗯嗯，他们的歌都很好听！ | hear | null | hear | 「听」在复合词「好听」中；gold=hear，模型选 null/hear，须核复合词义是否承载该字义。 |
| A0091 | 年 | 新年 | 你为什么不换个颜色啊,新年新气象吗 | year | new_year | new_year | 「年」在复合词「新年」中；gold=year，模型选 new_year/new_year，须核复合词义是否承载该字义。 |
| A0092 | 冷 | 冷静 | 腹黑冷静帅气什么的最喜欢了！ | indifferent | quiet | quiet | 「冷」在复合词「冷静」中；gold=indifferent，模型选 quiet/quiet，须核复合词义是否承载该字义。 |
| A0103 | 开 | 开心 | 你开心，我就开心呐 | open | open | null | 「开」在复合词「开心」中；gold=open，模型选 open/null，须核复合词义是否承载该字义。 |
| A0115 | 大 | 大学 | 刘兆文觉得武汉大学好！ | scale | null | scale | 「大」在复合词「大学」中；gold=scale，模型选 null/scale，须核复合词义是否承载该字义。 |
| A0116 | 聚 | 三聚 | 三聚氰胺里参奶粉 | gather | gather | null | 「聚」在复合词「三聚」中；gold=gather，模型选 gather/null，须核复合词义是否承载该字义。 |
| A0122 | 意 | 注意 | 注意,是几号的车票 | meaning | meaning | null | 「意」在复合词「注意」中；gold=meaning，模型选 meaning/null，须核复合词义是否承载该字义。 |
| A0147 | 风 | 风流 | 风流和语文有关吗 | demeanor | demeanor | null | 「风」在复合词「风流」中；gold=demeanor，模型选 demeanor/null，须核复合词义是否承载该字义。 |
| A0161 | 数 | 数学 | 等我哪儿天考数学我问你 | number | null | number | 「数」在复合词「数学」中；gold=number，模型选 null/number，须核复合词义是否承载该字义。 |
| A0163 | 清 | 清秋 | 更哪堪冷落清秋节 | quiet | clear | null | 「清」在复合词「清秋」中；gold=quiet，模型选 clear/null，须核复合词义是否承载该字义。 |
| A0171 | 真 | 真的 | 真的吗?你为什么这么说 | true | indeed | true | 「真」在复合词「真的」中；gold=true，模型选 indeed/true，须核复合词义是否承载该字义。 |
| A0180 | 思 | 意思 | 公共汽车是什么意思 | idea | idea | null | 「思」在复合词「意思」中；gold=idea，模型选 idea/null，须核复合词义是否承载该字义。 |
| A0183 | 年 | 过年 | 过年不能回家怎么办 | new_year | null | new_year | 「年」在复合词「过年」中；gold=new_year，模型选 null/new_year，须核复合词义是否承载该字义。 |
| A0184 | 长 | 增长 | 睡眠有助于增长…… | grow | null | grow | 「长」在复合词「增长」中；gold=grow，模型选 null/grow，须核复合词义是否承载该字义。 |
| A0198 | 硬 | 硬伤 | 妈呀!智商是硬伤 | hard | null | hard | 「硬」在复合词「硬伤」中；gold=hard，模型选 null/hard，须核复合词义是否承载该字义。 |
| A0203 | 时 | 同时 | 你的女朋友和明天的真题同时掉到水里,你先去救哪个 | time | moment | moment | 「时」在复合词「同时」中；gold=time，模型选 moment/moment，须核复合词义是否承载该字义。 |
| A0217 | 离 | 远离 | 我尝试远离你不让你看见我的丑脸 | distance | leave | leave | 「离」在复合词「远离」中；gold=distance，模型选 leave/leave，须核复合词义是否承载该字义。 |
| A0219 | 大 | 大学 | 我也是耶,你什么大学 | scale | null | scale | 「大」在复合词「大学」中；gold=scale，模型选 null/scale，须核复合词义是否承载该字义。 |
| A0220 | 地 | 地方 | 冬冷夏凉有哪些地方 | region | place | place | 「地」在复合词「地方」中；gold=region，模型选 place/place，须核复合词义是否承载该字义。 |
| A0260 | 理 | 物理 | 没有阿,物理治疗法有木有 | reason | science | science | 「理」在复合词「物理」中；gold=reason，模型选 science/science，须核复合词义是否承载该字义。 |
| A0287 | 地 | 天崩地裂 | 想你想的天崩地裂！ | earth | particle_de | earth | 「地」在复合词「天崩地裂」中；gold=earth，模型选 particle_de/earth，须核复合词义是否承载该字 |
| A0295 | 高 | 高兴 | 那你怎么能让我高兴 | fervent | null | fervent | 「高」在复合词「高兴」中；gold=fervent，模型选 null/fervent，须核复合词义是否承载该字义。 |
| A0298 | 生 | 女生 | 天秤座的女生怎么样 | student | student | null | 「生」在复合词「女生」中；gold=student，模型选 student/null，须核复合词义是否承载该字义。 |
| A0301 | 要 | 不要 | 我爸爸不要我说。。 | want | want | request | 「要」在复合词「不要」中；gold=want，模型选 want/request，须核复合词义是否承载该字义。 |
| A0322 | 薄 | 薄幸 | 他是个负心薄幸寡情之人，花心，不负责任，谎话连篇 | cold_treatment | mean | mean | 「薄」在复合词「薄幸」中；gold=cold_treatment，模型选 mean/mean，须核复合词义是否承载该字义 |
| A0330 | 朝 | 天朝 | 天朝最接近神的男人！ | court | dynasty | court | 「朝」在复合词「天朝」中；gold=court，模型选 dynasty/court，须核复合词义是否承载该字义。 |
| A0335 | 分 | 数分 | 大傻瓜！数分最容易了，球哥给我满分啦。 | divide | null | distinguish | 「分」在复合词「数分」中；gold=divide，模型选 null/distinguish，须核复合词义是否承载该字义。 |
| A0338 | 生 | 男生 | 男生和女生有什么区别 | student | null | student | 「生」在复合词「男生」中；gold=student，模型选 null/student，须核复合词义是否承载该字义。 |
| A0342 | 稀 | 稀罕 | 不稀罕你…我有人了 | few | null | few | 「稀」在复合词「稀罕」中；gold=few，模型选 null/few，须核复合词义是否承载该字义。 |
| A0352 | 稀 | 稀罕 | 不理你了!我不稀罕你了 | few | few | null | 「稀」在复合词「稀罕」中；gold=few，模型选 few/null，须核复合词义是否承载该字义。 |
| A0359 | 动 | 冲动 | 失恋了有找前男友的冲动  该怎么办 | action | affect | affect | 「动」在复合词「冲动」中；gold=action，模型选 affect/affect，须核复合词义是否承载该字义。 |
| A0371 | 数 | 数学 | 数学专业本科跟人力资源专业的研究生我该选哪个 | number | number | null | 「数」在复合词「数学」中；gold=number，模型选 number/null，须核复合词义是否承载该字义。 |
| A0390 | 上 | 上帝 | 说说上帝之手什么意思 | above | high_rank | high_rank | 「上」在复合词「上帝」中；gold=above，模型选 high_rank/high_rank，须核复合词义是否承载该字 |
| A0391 | 记 | 忘记 | 忘记吃药了,我的儿 | remember | null | remember | 「记」在复合词「忘记」中；gold=remember，模型选 null/remember，须核复合词义是否承载该字义。 |
| A0392 | 慢 | 慢性 | 慢性胃炎如何医治 | slow | slow | null | 「慢」在复合词「慢性」中；gold=slow，模型选 slow/null，须核复合词义是否承载该字义。 |
| A0393 | 说 | 再说 | 再说脏话,封了你的嘴 | say | say | null | 「说」在复合词「再说」中；gold=say，模型选 say/null，须核复合词义是否承载该字义。 |
| A0395 | 静 | 静脉 | 简述肝门静脉的侧支循环 | still | still | null | 「静」在复合词「静脉」中；gold=still，模型选 still/null，须核复合词义是否承载该字义。 |
| A0398 | 燥 | 枯燥 | 好枯燥我在上交规课 | dry | null | dry | 「燥」在复合词「枯燥」中；gold=dry，模型选 null/dry，须核复合词义是否承载该字义。 |
| A0399 | 差 | 差不多 | 嘻嘻、这才差不多 | difference | null | difference | 「差」在复合词「差不多」中；gold=difference，模型选 null/difference，须核复合词义是否承载 |
| A0402 | 白 | 蛋白 | 没有蛋白质,健康个屁 | white | null | white | 「白」在复合词「蛋白」中；gold=white，模型选 null/white，须核复合词义是否承载该字义。 |
| A0412 | 思 | 意思 | 你这又是什么意思 | idea | idea | null | 「思」在复合词「意思」中；gold=idea，模型选 idea/null，须核复合词义是否承载该字义。 |
| A0415 | 大 | 大众 | 太不真诚,欺骗大众 | big | scale | scale | 「大」在复合词「大众」中；gold=big，模型选 scale/scale，须核复合词义是否承载该字义。 |

## D 类·独立字 + 模型一致拒答但 gold 有义（5）

可能模型过度拒答或 enhance 不足；gold 多成立。

| id | 字 | 复合词 | 句子 | gold义 | pro | flash | 裁定 |
|---|---|---|---|---|---|---|---|
| A0185 | 精 | 精 | 恭喜你摆脱一个黏人精 | sprite | null | null | 「精」独立出现，pro+flash 一致拒答但 gold 有义；可能 enhance 覆盖不足或 gold 过映射。 |
| A0196 | 对 | 对 | 对了,你是萌妹纸么 | correct | null | null | 「对」独立出现，pro+flash 一致拒答但 gold 有义；可能 enhance 覆盖不足或 gold 过映射。 |
| A0283 | 好 | 好 | 嘉利姐姐好，我是糖糖！ | good | null | null | 「好」独立出现，pro+flash 一致拒答但 gold 有义；可能 enhance 覆盖不足或 gold 过映射。 |
| A0346 | 燥 | 燥 | 最近燥的晚上睡不着了,都 | dry | null | null | 「燥」独立出现，pro+flash 一致拒答但 gold 有义；可能 enhance 覆盖不足或 gold 过映射。 |
| A0421 | 淡 | 淡 | 淡定,这也是他和我说的最后一句话 | indifferent | null | null | 「淡」独立出现，pro+flash 一致拒答但 gold 有义；可能 enhance 覆盖不足或 gold 过映射。 |

## E 类·单模型分歧/边界（14）

单模型方差或边界，非系统缺口。

| id | 字 | 复合词 | 句子 | gold义 | pro | flash | 裁定 |
|---|---|---|---|---|---|---|---|
| A0017 | 老 | 老 | 老了不可怕 可怕的是老了还没伴儿！ | old | old | null | pro=old flash=null gold=old；单模型分歧或边界。 |
| A0018 | 吃 | 吃 | 别吃了 饿死事小，胖死事大啊 | eat | eat | null | pro=eat flash=null gold=eat；单模型分歧或边界。 |
| A0071 | 会 | 我会 | 我会好好听你说的 | surely | be_able_to | surely | pro=be_able_to flash=surely gold=surely；单模型分歧或边界。 |
| A0136 | 面临 | 面临 | 老三即将面临癫痫 | confront | confront | null | pro=confront flash=null gold=confront；单模型分歧或边界。 |
| A0140 | 冷 | 冷 | 你每次讲的笑话比这外面的气温还冷 | cold | cold | null | pro=cold flash=null gold=cold；单模型分歧或边界。 |
| A0182 | 左 | 左 | 矮油！好羞射。。今儿个是押左还是押右呢？ | left | null | left | pro=null flash=left gold=left；单模型分歧或边界。 |
| A0240 | 先 | 先 | 那就先做好朋友吧 | before | first | before | pro=first flash=before gold=before；单模型分歧或边界。 |
| A0271 | 厚 | 厚 | 你脸皮那么厚,长那么丑 | thick | thick | null | pro=thick flash=null gold=thick；单模型分歧或边界。 |
| A0291 | 上 | 上 | 刚来,折腾了半天,电脑卡死了,只能手机上了,就因为你 | go_to | go_to | attend | pro=go_to flash=attend gold=go_to；单模型分歧或边界。 |
| A0332 | 想 | 想 | 我想骂你有不忍心 | want_to | null | want_to | pro=null flash=want_to gold=want_to；单模型分歧或边界。 |
| A0364 | 淡 | 淡 | 我懂了，不说了，爱淡了，梦远了 | indifferent | light_dilute | indifferent | pro=light_dilute flash=indifferent gold=indifferent；单模型分歧或边界 |
| A0408 | 顶 | 顶 | 你给我回的被人顶没了 | push_up | replace | null | pro=replace flash=null gold=push_up；单模型分歧或边界。 |
| A0418 | 本 | 本事 | 几天不见,你还长本事了 | verbatim | null | self | pro=null flash=self gold=verbatim；单模型分歧或边界。 |
| A0420 | 多 | 多 | 好吧。。多放点盐 | many | null | many | pro=null flash=many gold=many；单模型分歧或边界。 |
