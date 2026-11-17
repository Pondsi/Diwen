// 覆盖扩张 Phase 1 合并（round156）：13 候选义项入 dev（reuse→既有id / verbatim→null / approximate→244/248）。
// 零 roots 改动；holdout 冻结不动。来源 tmp/coverage-proposals.md（zdic 取证 + 3 家族交叉验证）。
// 用法：node scripts/qa/merge-coverage.mjs [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CAND = path.join(ROOT, 'data', 'zh-sense-candidates.json');
const ROOTS = path.join(ROOT, 'data', 'roots.json');
const dry = process.argv.includes('--dry');
const Z = 'https://www.zdic.net/hans/';
// surface → 追加 senses（按提案）
const ADD = {
  '开': [
    { sense_key: 'hold', pinyin: 'kāi', concept: null, definitionZh: '举行。', example: '～运动会。', source: Z + '开', verbatim: true, verbatimNote: '举行义（开会/开运动会，真实域f-01）；待立convene概念，暂verbatim' },
    { sense_key: 'issue', pinyin: 'kāi', concept: 244, definitionZh: '列举，写出。', example: '～单子。～发票。', source: Z + '开', verbatim: false, approximate: true, migrateTo: 'issue_document' },
    { sense_key: 'turn_on', pinyin: 'kāi', concept: 2970, definitionZh: '发动或操纵；启动、接通（电器）。', example: '～动。～车。', source: Z + '开', verbatim: false },
    { sense_key: 'complement', pinyin: 'kāi', concept: null, definitionZh: '放在动词后面，表示效果。', example: '躲～。', source: Z + '开', verbatim: true, verbatimNote: '语法补语义（躲开/离开，f-02）；整词离开422优先，暂verbatim（P3）' },
  ],
  '生': [
    { sense_key: 'occur', pinyin: 'shēng', concept: 43, definitionZh: '发出，起动。', example: '～病。～气。～效。', source: Z + '生', verbatim: false },
    { sense_key: 'profession', pinyin: 'shēng', concept: 248, definitionZh: '有学问或有专业知识的人。', example: '儒～。医～。', source: Z + '生', verbatim: false, approximate: true, migrateTo: 'professional_person' },
  ],
  '行': [
    { sense_key: 'carry_out', pinyin: 'xíng', concept: 103, definitionZh: '实际地做。', example: '～礼。～医。～文。', source: Z + '行', verbatim: false },
    { sense_key: 'firm', pinyin: 'háng', concept: null, definitionZh: '某些营业所。', example: '银～。花～。商行。', source: Z + '行', verbatim: true, verbatimNote: '行háng营业所义（银行/商行，g-09）；待立firm概念，暂verbatim' },
    { sense_key: 'travel', pinyin: 'xíng', concept: 831, definitionZh: '走；出行。', example: '～走。步～。旅～。', source: Z + '行', verbatim: false },
  ],
  '面': [
    { sense_key: 'meet', pinyin: 'miàn', concept: 570, definitionZh: '会见，直接接头的。', example: '当～。～议。～晤。', source: Z + '面', verbatim: false },
  ],
  '差': [
    { sense_key: 'lack', pinyin: 'chà', concept: 2033, definitionZh: '缺欠。', example: '还～十元钱。', source: Z + '差', verbatim: false },
  ],
  '重': [
    { sense_key: 'severe', pinyin: 'zhòng', concept: null, definitionZh: '程度深。', example: '～色。～病。～望。～创。', source: Z + '重', verbatim: true, verbatimNote: '重zhòng程度深义（严重/重病，f1-10）；待立severe概念，暂verbatim' },
  ],
  '点': [
    { sense_key: 'a_bit', pinyin: 'diǎn', concept: null, definitionZh: '量词，用于小的或少的。', example: '两三～雨。几～泪水。', source: Z + '点', verbatim: true, verbatimNote: '少量量词义（一点/两三点雨，b-20）；量词由S1槽承载，暂verbatim（同面/measure_word）' },
  ],
};
const cand = JSON.parse(fs.readFileSync(CAND, 'utf8'));
const roots = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
const ids = new Set(roots.map((r) => r.id));
const PY = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/;
let added = 0, skipped = 0; const errors = [];
for (const [surface, senses] of Object.entries(ADD)) {
  const entry = cand.entries.find((e) => e.surface === surface);
  if (!entry) { errors.push('surface 不存在: ' + surface); continue; }
  const existing = new Set(entry.senses.map((s) => s.sense_key));
  for (const s of senses) {
    if (existing.has(s.sense_key)) { skipped++; continue; }
    if (!/^[a-z][a-z0-9_]*$/.test(s.sense_key)) errors.push('sense_key 非法: ' + s.sense_key);
    if (!PY.test(s.pinyin)) errors.push('pinyin 非法: ' + s.sense_key + '/' + s.pinyin);
    if (s.verbatim && s.concept !== null) errors.push('verbatim 挂概念: ' + s.sense_key);
    if (!s.verbatim && s.concept !== null && !ids.has(s.concept)) errors.push('concept 不存在: ' + s.sense_key + '/' + s.concept);
    entry.senses.push(s); existing.add(s.sense_key); added++;
  }
}
if (errors.length) { console.error('结构校验失败:\n' + errors.join('\n')); process.exit(1); }
console.log(`added=${added} skipped=${skipped} surfaces=${Object.keys(ADD).length} errors=0`);
if (!dry) { fs.writeFileSync(CAND, JSON.stringify(cand, null, 2) + '\n'); console.log('written', CAND); }
else console.log('(dry-run, 未写盘)');