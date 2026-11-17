import assert from 'node:assert/strict';
import { validateSenseCandidates } from '../scripts/qa/validate-zh-sense-candidates.mjs';

// 合成程序夹具，不是语言来源、金标或审定词义。
const rootIds = new Set([1, 2, 3]);
const base = { format: 'diwen-zh-sense-candidates/1', sourceLanguage: 'zh', independentGold: false, entries: [] };
const entry = {
  surface: '面',
  senses: [
    { sense_key: 'noodle', concept: 1, definitionZh: '面条，面粉做的条状食品', example: '他早上吃面。', source: '《现代汉语词典》第7版', verbatim: false },
    { sense_key: 'aspect', concept: null, definitionZh: '方面，事物的一部分或维度', example: '全面考虑。', source: '《现代汉语词典》第7版', verbatim: true, verbatimNote: '合成夹具：故意置 concept=null 以测试 verbatim 义项须带 note 的契约（非真实词表状态）' },
    { sense_key: 'face_n', concept: 2, definitionZh: '脸，头的前部', example: '面带微笑。', source: '《现代汉语词典》第7版', verbatim: false },
  ],
};
const valid = { ...base, entries: [entry] };
const V = (x) => validateSenseCandidates(x, { rootIds });

assert(V(valid).valid, JSON.stringify(V(valid).errors));
assert(V(base).valid); // 空 entries 合法

// 合法近似挂靠（known-imprecision + 迁移计划）
const approx = structuredClone(valid);
approx.entries[0].senses[1] = { sense_key: 'comprehensive_approx', concept: 3, definitionZh: '全面，各方面都照顾到', example: '全面发展。', source: '《现代汉语词典》第7版', verbatim: false, approximate: true, migrateTo: 'comprehensive' };
assert(V(approx).valid, JSON.stringify(V(approx).errors));

// 合法多音字辨音字段（pinyin 可选文本）
const py = structuredClone(valid);
py.entries[0].senses[0].pinyin = 'miàn';
assert(V(py).valid, JSON.stringify(V(py).errors));

// 决策4（第113轮）：合法多音节词（音节空格分隔，ISO7098 声调符号）
const pyMulti = structuredClone(valid);
pyMulti.entries[0].senses[0].pinyin = 'quán miàn';
assert(V(pyMulti).valid, JSON.stringify(V(pyMulti).errors));

const mutations = [
  (x) => { x.format = 'wrong'; },
  (x) => { x.sourceLanguage = 'en'; },
  (x) => { x.independentGold = true; },
  (x) => { x.entries[0].surface = ''; },
  (x) => { x.entries[0].surface = 'abc'; },
  (x) => { x.entries[0].senses = []; },
  (x) => { x.entries[0].senses[1].sense_key = 'noodle'; }, // 组内重复
  (x) => { x.entries[0].senses[0].sense_key = 'Noodle'; }, // 非法大写
  (x) => { x.entries[0].senses[0].concept = '1'; }, // 非整数
  (x) => { x.entries[0].senses[0].concept = 999; }, // 不存在 id
  (x) => { x.entries[0].senses[1].concept = 1; }, // verbatim:true 挂 concept
  (x) => { delete x.entries[0].senses[1].verbatimNote; }, // verbatim:true 缺 note
  (x) => { x.entries[0].senses[0].concept = null; }, // verbatim:false 无 concept
  (x) => { x.entries[0].senses[0].definitionZh = ''; },
  (x) => { x.entries[0].senses[0].definitionZh = 'foreign only'; },
  (x) => { x.entries[0].senses[0].example = ''; },
  (x) => { x.entries[0].senses[0].source = ''; },
  (x) => { x.entries[0].senses[0].verbatim = 'yes'; }, // 非布尔
  (x) => { x.entries.push(structuredClone(x.entries[0])); }, // surface 重复
  (x) => { x.entries[0].senses[0].extra = 1; }, // 未知字段
  (x) => { x.entries[0].senses[0].approximate = true; }, // approximate 缺 migrateTo
  (x) => { x.entries[0].senses[0].pinyin = 123; }, // pinyin 非文本
  (x) => { x.entries[0].senses[0].pinyin = '  '; }, // pinyin 空白
  (x) => { x.entries[0].senses[0].pinyin = 'zhong4'; }, // 数字声调（ISO7098 禁）
  (x) => { x.entries[0].senses[0].pinyin = 'Zhong'; }, // 大写（ISO7098 禁）
  (x) => { x.entries[0].senses[0].pinyin = 'lv'; }, // v 代 ü（ISO7098 禁）
];
for (const mutate of mutations) {
  const x = structuredClone(valid);
  mutate(x);
  assert.equal(V(x).valid, false, 'mutation 应被拒: ' + mutate.toString());
}

// rootIds 未提供时跳过存在性检查，但其余结构规则仍生效
const noIds = validateSenseCandidates(valid);
assert(noIds.valid);
const badNoIds = structuredClone(valid); badNoIds.entries[0].senses[1].concept = 1;
assert.equal(validateSenseCandidates(badNoIds).valid, false);

for (const input of [null, {}, { ...base, entries: null }]) assert.equal(V(input).valid, false);

const flags = V(valid);
assert.equal(flags.semanticApproval, false);
assert.equal(flags.independentGold, false);
assert.equal(flags.requiresHumanReview, true);

console.log('中文义项候选索引合同：' + mutations.length + '类反例 + 近似挂靠 + 空输入 + 不批准门禁通过；无语义批准');