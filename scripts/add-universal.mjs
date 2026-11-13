import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const byEn = new Map(roots.map((r) => [r.lemma_en, r]));
const byZh = new Map(roots.map((r) => [r.lemma_zh, r]));
const used = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
let id = Math.max(...roots.map((r) => r.id));
const OBJ = 'Object', PROC = 'Process', QUAL = 'Quality';
const want = [
  ['drink','喝',PROC],['year','年',OBJ],['day','日',OBJ],['night','夜',OBJ],
  ['big','大',QUAL],['small','小',QUAL],['good','好',QUAL],['bad','坏',QUAL],
  ['hot','热',QUAL],['cold','冷',QUAL],['woman','女',OBJ],['child','小孩',OBJ],
  ['father','父亲',OBJ],['friend','朋友',OBJ],['book','书',OBJ],['school','学校',OBJ],
  ['car','汽车',OBJ],['work','工作',PROC],['know','知道',PROC],['want','想要',PROC],
  ['say','说',PROC],['love','爱',QUAL],['live_at','居住',PROC],['travel','旅行',PROC],
  ['learn_x','学习',PROC],['pay','付款',PROC],['help','帮助',PROC],['use','使用',PROC],
  ['open_x','打开',PROC],['close','关闭',PROC],['start','开始',PROC],['finish','完成',PROC],
  ['question','问题',OBJ],['answer_n','答案',OBJ],['name','名字',OBJ],['number_x','数字',OBJ],
  ['morning','早晨',OBJ],['evening','晚上',OBJ],['week','星期',OBJ],['month','月',OBJ],
  ['weather','天气',OBJ],['rain_x','下雨',PROC],['snow_x','下雪',PROC],['wind_x','刮风',PROC],
];
const added = []; const skipped = [];
for (const [e, z, t] of want) {
  if (byEn.has(e) || byZh.has(z)) { skipped.push(e); continue; }
  let pair = null;
  for (let a = 0; a <= 59 && !pair; a += 1) for (let b = 0; b <= 24; b += 1) if (!used.has(a + ':' + b)) { pair = [a, b]; break; }
  if (!pair) { skipped.push(e + '(no pair)'); continue; }
  used.add(pair[0] + ':' + pair[1]); id += 1;
  const rec = { id, s3a: pair[0], s3b: pair[1], field: 'universal' + (Math.floor(added.length / 20) + 1), lemma_en: e, lemma_zh: z, bfo_type: t, place: [{ role: 'C', type: t }], nsm: [t === PROC ? 'DO' : 'SOMETHING'] };
  roots.push(rec); byEn.set(e, rec); byZh.set(z, rec); added.push(e);
}
roots.forEach((r, i) => { r.id = i + 1; });
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(roots, null, 2) + String.fromCharCode(10), 'utf8');
fs.writeFileSync('C:/Users/p/.openclaw/workspace-cloud/tmp/add-univ.txt', 'added=' + added.length + ' skipped=' + skipped.length + String.fromCharCode(10) + 'A: ' + added.join(',') + String.fromCharCode(10) + 'S: ' + skipped.join(','), 'utf8');
