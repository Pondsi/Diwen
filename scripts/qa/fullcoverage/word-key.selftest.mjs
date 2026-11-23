// word-key 机械自测：回显变体可归一到同键、汉字内容不被模糊、不同词不碰撞。
import { normKey } from './word-key.mjs';
let bad = 0;
const eq = (a, b, m) => { if (normKey(a) !== normKey(b)) { bad++; console.log('FAIL', m, JSON.stringify(normKey(a)), '!=', JSON.stringify(normKey(b))); } };
const ne = (a, b, m) => { if (normKey(a) === normKey(b)) { bad++; console.log('FAIL 不应相等:', m); } };
eq('一丝不线，单木不林', '一丝不线单木不林', '中文逗号应被去掉');
eq('乘方（数学）', '乘方数学', '括号应被去掉');
eq('X 光', 'X光', '空格应被去掉');
eq('一、二次', '一二次', '顿号应被去掉');
ne('乘方', '幂乘', '不同词序不应合并');
ne('工人', '人工', '汉字内容不得被模糊化');
ne('三字', '三 字 谜', '长度不同不应相等');
if (normKey('乘方') !== '乘方') { bad++; console.log('FAIL 纯汉字词应原样'); }
console.log(bad ? 'WORD-KEY SELFTEST FAIL ' + bad : 'WORD-KEY SELFTEST OK 8 例');
process.exit(bad ? 1 : 0);
