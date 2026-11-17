// da/sv/pl 表层词形扩展（2026-11-15）
// 规则：
//  - 常用词 → 必须在 data/roots.json 里有确切概念，才写入 surfaces
//  - 语法词/无词根对应的时间频率副词 → 写入 particles
//  - 同一词形若从 particles 迁到 surfaces，必须从 particles 删除（否则 A 类污染）
import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../src/lexicon/surfaces.js';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const validId = (id) => byId.has(id);

const TAGS = new Set(['v','n','t','q','c','m','o','r','h','a','p','x','w','g','b','s','l','f','e','in','out','up','off','on','no','for','at','same']);
const surfaceBase = (s) => {
  const i = s.lastIndexOf('_');
  if (i < 1) return null;
  const b = s.slice(0, i), t = s.slice(i + 1);
  return TAGS.has(t) && b ? b : null;
};

// ---- 词形补充：word -> concept id ----
const ADD_S = {
  da: [
    // 信件（th:จดหมาย / fa:نامه 已映射 396 message_m，本语族无 letter 词根）
    ['brev', 396], ['breve', 396], ['brevet', 396], ['brevene', 396],
    // 庆祝（ko:축하 / th:เฉลิมฉลอง 已映射 1632 festival）
    ['fejre', 1632], ['fejrer', 1632], ['fejrede', 1632], ['fejret', 1632], ['fejring', 1632],
    // 在家（nb:hjemme / cs:doma / nl:thuis 已映射 1389 home）
    ['hjemme', 1389],
    // 一起（cs:spolu / nb:sammen / sv:med 已映射 2356 along）
    ['sammen', 2356],
    // 向上（de:oben / it:sopra / ru:выше 已映射 121 above）
    ['over', 121], ['op', 121],
    // 建筑物、房间的常用变格形
    ['værelse', 992], ['værelser', 992], ['værelset', 992],
    ['huset', 990], ['huse', 990], ['husene', 990],
    // 词干过短导致前缀误归并（sø→saw/sow）的常用短词，直接立精确词条
    ['sø', 1138], ['søen', 1138], ['søer', 1138],
    // 序数「第五」由 five 承接（ar:الخامسة 同例）
    ['femte', 1375],
  ],
  sv: [
    ['brev', 396], ['brevet', 396], ['breven', 396], ['brevens', 396],
    ['fira', 1632], ['firar', 1632], ['firade', 1632], ['firat', 1632], ['firandet', 1632],
    ['hemma', 1389], ['hemmet', 1389],
    ['gamla', 1261], ['gammalt', 1261],
    ['rummet', 992], ['rummen', 992], ['rummens', 992],
    ['tillsammans', 2356], ['tillsamman', 2356],
    ['över', 121], ['ovan', 121], ['upp', 121],
    ['framför', 129], ['framemot', 129],
    ['klockan', 1476], ['klockor', 1476], ['klockorna', 1476],
    ['femte', 1375],
  ],
  pl: [
    // 庆祝
    ['świętować', 1632], ['świętuje', 1632], ['świętujemy', 1632], ['świętują', 1632], ['świętował', 1632], ['świętowanie', 1632],
    // 小 / 房子 / 花园 / 银行 / 二 / 公园 / 市场 / 街道 的工具格与位格
    ['małym', 168], ['mały', 168], ['mała', 168], ['małe', 168], ['małego', 168], ['małej', 168],
    ['domku', 990], ['domek', 990], ['domkiem', 990], ['domu', 1389],
    ['ogrodzie', 1457], ['ogród', 1457], ['ogrodu', 1457], ['ogrodem', 1457],
    ['bankiem', 375], ['banku', 375], ['banki', 375], ['banków', 375],
    ['dwoma', 1372], ['dwóch', 1372], ['dwoje', 1372],
    ['parku', 371], ['parkiem', 371], ['parki', 371],
    ['rynku', 275], ['rynkiem', 275], ['targ', 275], ['targu', 275],
    ['ul', 372], ['ulicy', 372], ['ulicę', 372], ['ulicą', 372], ['ulic', 372],
    // 序数「第五」在本词表由 five 承接（pl:pięć=1375 / ar:الخامسة 同例）
    ['piątej', 1375], ['piąty', 1375], ['piąta', 1375], ['piąte', 1375], ['piątego', 1375],
    // 一起（cs:spolu / nb:sammen 已映射 2356）
    ['razem', 2356],
  ],
};

// ---- 语法词补充：word -> role ----
const ADD_P = {
  da: [
    ['have', 'AUX'], ['havde', 'AUX'], ['haft', 'AUX'], ['hav', 'AUX'],
    ['skulle', 'AUX'], ['burde', 'AUX'], ['måtte', 'AUX'],
    ['gøre', 'AUX'], ['gjort', 'AUX'],
    ['mit', 'PRON'], ['mine', 'PRON'],
    ['hjem', 'PREP'], ['hjemad', 'PREP'],
    ['først', 'DEG'], ['sidst', 'DEG'], ['netop', 'DEG'], ['næsten', 'DEG'], ['kun', 'DEG'],
  ],
  sv: [
    ['ha', 'AUX'], ['haft', 'AUX'], ['har', 'AUX'],
    ['kunna', 'AUX'], ['kunnat', 'AUX'], ['måste', 'AUX'], ['måst', 'AUX'],
    ['ville', 'AUX'], ['velat', 'AUX'],
    ['mitt', 'PRON'], ['mina', 'PRON'],
    ['hem', 'PREP'], ['hemåt', 'PREP'],
    ['först', 'DEG'], ['sist', 'DEG'], ['nästan', 'DEG'], ['endast', 'DEG'],
  ],
  pl: [
    // 物主代词变格（pl:moje / mój 已在粒子表，补齐同族）
    ['moja', 'PRON'], ['moją', 'PRON'], ['mojej', 'PRON'], ['mojego', 'PRON'],
    ['moim', 'PRON'], ['moich', 'PRON'], ['moimi', 'PRON'],
    ['twoja', 'PRON'], ['twoją', 'PRON'], ['twojej', 'PRON'], ['twojego', 'PRON'],
    ['jego', 'PRON'],
    // 时间频率副词（本词表无 daily 词根）
    ['codziennie', 'DEG'], ['codzienny', 'DEG'], ['codzienna', 'DEG'],
    ['wczoraj', 'DEG'], ['jutro', 'DEG'], ['dziś', 'DEG'],
  ],
};

const log = [];
let changed = 0;

for (const lang of ['da', 'sv', 'pl']) {
  const sPath = `data/surfaces/${lang}.json`;
  const pPath = `data/particles/${lang}.json`;
  const S = JSON.parse(fs.readFileSync(sPath, 'utf8'));
  const P = JSON.parse(fs.readFileSync(pPath, 'utf8'));
  const addS = ADD_S[lang] ?? [];
  const addP = ADD_P[lang] ?? [];

  let sAdded = 0, pAdded = 0, pMoved = 0;
  const moved = new Set();

  for (const [w, id] of addS) {
    if (!validId(id)) { log.push(`BAD-ID ${lang} ${w} -> ${id}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`EXISTS-S ${lang} ${w}=${S.concepts[w]}`); continue; }
    S.concepts[w] = id;
    sAdded += 1;
    // 若该词形原本在粒子表里，移除（避免 A 类污染 + 让概念优先）
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) {
      delete P.particles[w];
      moved.add(w);
      pMoved += 1;
      log.push(`MOVE ${lang} ${w}: particles -> surfaces(${id} ${byId.get(id).lemma_en})`);
    } else {
      log.push(`ADD-S ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})`);
    }
  }

  for (const [w, role] of addP) {
    if (!P.roles[role]) { log.push(`BAD-ROLE ${lang} ${w} ${role}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) {
      // 已有概念词条时不再加粒子（概念优先，加了也是死键）
      log.push(`SKIP-P ${lang} ${w} 已在 surfaces=${S.concepts[w]}`);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) { log.push(`EXISTS-P ${lang} ${w}=${P.particles[w]}`); continue; }
    P.particles[w] = role;
    pAdded += 1;
    log.push(`ADD-P ${lang} ${w} -> ${role}`);
  }

  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;
  fs.writeFileSync(sPath, JSON.stringify(S, null, 2) + '\n', 'utf8');
  fs.writeFileSync(pPath, JSON.stringify(P, null, 2) + '\n', 'utf8');
  log.push(`== ${lang}: surfaces +${sAdded} (-> ${S.size})  particles +${pAdded} -${pMoved} (-> ${P.size})`);
  changed += sAdded + pAdded;
}

fs.writeFileSync('tmp/_dasvpl-addlog.txt', log.join('\n') + '\n', 'utf8');
console.log(log.filter((l) => l.startsWith('==')).join('\n'));
console.log('changed', changed);
