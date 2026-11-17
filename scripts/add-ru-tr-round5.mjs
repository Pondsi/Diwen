// 第五轮：修掉语料里被「词干猜测」错挂的词形（匹配器的 stemIndex 启发式命中了错误概念）。
// 判据：逐句核对语义，只补精确词条（精确词条优先级高于词干猜测），不删任何已有条目。
// 这些词本身是常用实义词，任务要求「常用词 → 查 roots 找概念 ID → 加入 surfaces」。
import fs from 'node:fs';
const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));

const ADD = {
  ru: [
    // 词干猜测把 небольшом 挂到 527 sky，实际是「小的」= small 168
    ['небольшом', 168, '词干猜错 527:sky → 修 small 168'],
    ['небольшой', 168, '同上（原形）'],
    // недалеко 被猜成 2340 recently，实际是「在附近」= near 125
    ['недалеко', 125, '词干猜错 2340:recently → 修 near 125'],
    // банком 被猜成 551 bank_card，句中是「银行」柜台 → 375 bank_c
    ['банком', 375, '词干猜错 551:bank_card → 修 bank_c 375'],
    ['банк', 375, '银行原形（Банк 大写形态靠折叠命中）'],
    // подписывает 被猜成 385 subscribe，句中是「签合同」→ 308 sign
    ['подписывает', 308, '词干猜错 385:subscribe → 修 sign 308'],
    // выращивает 被猜成 773 express，句中是「种植」→ 1603 grow
    ['выращивает', 1603, '词干猜错 773:express → 修 grow 1603'],
    // чашку 被猜成 501? 实际未被覆盖；补「杯子」精确形
    ['чашку', 501, '杯子 的宾格形（同 чашка）'],
  ],
  tr: [
    // açın 被猜成 1270 bitter，句中是「打开」祈使 → 1001 open
    ['açın', 1001, '词干猜错 1270:bitter → 修 open 1001'],
    // geliyor 被猜成 1720 revenue，句中是「来」→ 1385 come
    ['geliyor', 1385, '词干猜错 1720:revenue → 修 come 1385'],
    // başlıyor 被猜成 2302 headline，句中是「开始」→ 45 begin
    ['başlıyor', 45, '词干猜错 2302:headline → 修 begin 45'],
    // kasada 被猜成 994 town，句中是「收银台」→ 692 checkout
    ['kasada', 692, '词干猜错 994:town → 修 checkout 692'],
    ['kasa', 692, '收银台原形'],
    // verir 被猜成 232 data，句中是「给」→ 11 give
    ['verir', 11, '词干猜错 232:data → 修 give 11'],
    // yağıyor 被猜成 354 oil，句中是「下雨」→ 532 rain
    ['yağıyor', 532, '词干猜错 354:oil → 修 rain 532'],
    // ateşim 被猜成 535 fire，句中是「发烧」→ 329 fever
    ['ateşim', 329, '词干猜错 535:fire → 修 fever 329'],
    // alıyor 被猜成 2292 citation，句中是「买/拿」→ 1002 take
    ['alıyor', 1002, '词干猜错 2292:citation → 修 take 1002'],
    // ararım 被猜成 1172 bee，句中是「打电话」→ 1560 call
    ['ararım', 1560, '词干猜错 1172:bee → 修 call 1560'],
    // doğar 被猜成 57 true，句中是「升起（太阳）」→ 169 rise
    ['doğar', 169, '词干猜错 57:true → 修 rise 169'],
    // satıyor 被猜成 871 cleaver，句中是「卖」→ 62 sell
    ['satıyor', 62, '词干猜错 871:cleaver → 修 sell 62'],
  ],
};

const styleOf = (raw) => {
  const m = raw.match(/\n([ \t]+)"/);
  return { indent: m ? m[1].length : 2, sizeTwoSpace: /\n  "size":/.test(raw) };
};
const render = (obj, style) => {
  let s = JSON.stringify(obj, null, style.indent) + '\n';
  if (style.sizeTwoSpace && style.indent === 1) s = s.replace(/\n "size":/, '\n  "size":');
  return s;
};

for (const [lang, list] of Object.entries(ADD)) {
  const sPath = `data/surfaces/${lang}.json`, pPath = `data/particles/${lang}.json`;
  const sRaw = fs.readFileSync(sPath, 'utf8'), pRaw = fs.readFileSync(pPath, 'utf8');
  const S = JSON.parse(sRaw), P = JSON.parse(pRaw);
  for (const [w, id, why] of list) {
    if (!byId.has(id)) { console.log(`BAD-ID ${lang} ${w} ${id}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { console.log(`EXISTS ${lang} ${w}=${S.concepts[w]}`); continue; }
    S.concepts[w] = id;
    const had = Object.prototype.hasOwnProperty.call(P.particles, w);
    if (had) delete P.particles[w];
    console.log(`ADD-S ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh}) ${had ? '[粒子已删] ' : ''}${why}`);
  }
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, render(S, styleOf(sRaw)), 'utf8');
  fs.writeFileSync(pPath, render(P, styleOf(pRaw)), 'utf8');
  console.log(`== ${lang}: surfaces=${S.size} particles=${P.size}`);
}
