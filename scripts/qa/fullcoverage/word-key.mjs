// 词形归一键：只去空白与中西标点，不动汉字——用于把模型回显的变体词形（去逗号、改全半角）对应回输入词。
// 独立成模块（而非放在 curate-local 内）是为了能被 selftest 无副作用地导入：curate-local 顶层即开始跑批。
export const normKey = (x) => String(x).replace(/[\s，、；;：:．。.、“”\"'’‘（）()【】\[\]《》〈〉！!？?～~\-—_]/g, '');
