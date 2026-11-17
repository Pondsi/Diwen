// ru / tr 表层词形扩展（2026-11-15）
// 规则：
//  - 实义词 → data/surfaces/<lang>.json（必须有确切 roots.json 概念 id）
//  - 语法功能词 → data/particles/<lang>.json
//  - 同一词形若从 particles 迁到 surfaces，必须从 particles 删除（避免 A 类污染）
//  - 只增不改；保留原文件的缩进/换行风格（particles 的 "size" 行是 2 空格缩进的既有风格）
import fs from 'node:fs';
import path from 'node:path';

const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const validId = (id) => byId.has(id);

// ---- 实义词形：word -> concept id ----
const ADD_S = {
  ru: [
    // two 1372：два 已登记，补阴性/复数间接格（две = 阴性主格，двух = 复数属格/前置格）
    ['две', 1372, 'два=1372 two 的阴性形式（同词位）'],
    ['двух', 1372, 'два=1372 two 的复数属格/前置格'],
    // open 1001：открывать=1001 open；открыть 是完成体同义动词，补祈使式
    ['открой', 1001, 'открывать=1001 open 的完成体单数祈使'],
    ['откройте', 1001, 'открывать=1001 open 的完成体复数/敬称祈使'],
    // serve_v 1902：uk:подають / cs:подают / pl:podaje 均已映射 1902（上菜/供应）
    ['подают', 1902, '同 uk:подають / cs:подают = 1902 serve_v（上菜）'],
    ['подавать', 1902, 'подают 的不定式，同 1902 serve_v'],
  ],
  tr: [
    // letter：本词表无 letter 词根；先例 fr:lettre=396、th/fa 先例，前轮 da/sv brev 亦定 396
    ['mektup', 396, 'fr:lettre=396 message_m；前轮 da/sv brev 同定 396'],
  ],
};

// ---- 语法功能词：word -> role ----
// 代词属语法功能词（不承载概念），按任务口径进 particles。
// 注：es:propio / pl:własny / cs:vlastní 把「own」类形容词挂到概念 17；
//     ru:свой 是同源的物主代词，本表按 uk:свій=PRON 的先例走 particles（保守，不抢概念）。
const ADD_P = {
  ru: [
    // 物主代词 мой 的性/数/格变体（мой 本身已在 particles:PRON）
    ['моя', 'PRON'], ['моё', 'PRON'], ['мои', 'PRON'], ['моего', 'PRON'], ['моей', 'PRON'], ['моему', 'PRON'],
    // 反身物主代词 свой（“自己的”），先例 uk:свій=PRON
    ['свой', 'PRON'], ['своя', 'PRON'], ['своё', 'PRON'], ['свои', 'PRON'],
    ['своего', 'PRON'], ['своей', 'PRON'], ['своему', 'PRON'],
  ],
  tr: [],
};

const BACKUP = 'data/_ru-tr-backup-20261115';
fs.mkdirSync(BACKUP, { recursive: true });

const styleOf = (raw) => {
  const m = raw.match(/\n([ \t]+)"/);
  return { indent: m ? m[1].length : 2, sizeTwoSpace: /\n  "size":/.test(raw) };
};

const render = (obj, style) => {
  let s = JSON.stringify(obj, null, style.indent) + '\n';
  if (style.sizeTwoSpace && style.indent === 1) s = s.replace(/\n "size":/, '\n  "size":');
  return s;
};

const log = [];
for (const lang of ['ru', 'tr']) {
  const sPath = `data/surfaces/${lang}.json`;
  const pPath = `data/particles/${lang}.json`;
  const sRaw = fs.readFileSync(sPath, 'utf8');
  const pRaw = fs.readFileSync(pPath, 'utf8');
  fs.writeFileSync(path.join(BACKUP, `${lang}.surfaces.json`), sRaw, 'utf8');
  fs.writeFileSync(path.join(BACKUP, `${lang}.particles.json`), pRaw, 'utf8');

  const sStyle = styleOf(sRaw), pStyle = styleOf(pRaw);
  const S = JSON.parse(sRaw);
  const P = JSON.parse(pRaw);
  const before = { s: Object.keys(S.concepts).length, p: Object.keys(P.particles).length };

  let sAdd = 0, pAdd = 0, pMove = 0;
  for (const [w, id, why] of ADD_S[lang] ?? []) {
    if (!validId(id)) { log.push(`BAD-ID ${lang} ${w} -> ${id}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`EXISTS-S ${lang} ${w}=${S.concepts[w]}`); continue; }
    S.concepts[w] = id;
    sAdd += 1;
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) {
      delete P.particles[w];
      pMove += 1;
      log.push(`MOVE ${lang} ${w}: particles -> surfaces(${id} ${byId.get(id).lemma_en})  ${why}`);
    } else {
      log.push(`ADD-S ${lang} ${w} -> ${id} (${byId.get(id).lemma_en}/${byId.get(id).lemma_zh})  ${why}`);
    }
  }

  for (const [w, role] of ADD_P[lang] ?? []) {
    if (!P.roles[role]) { log.push(`BAD-ROLE ${lang} ${w} ${role}`); continue; }
    if (Object.prototype.hasOwnProperty.call(S.concepts, w)) { log.push(`SKIP-P ${lang} ${w} 已在 surfaces=${S.concepts[w]}`); continue; }
    if (Object.prototype.hasOwnProperty.call(P.particles, w)) { log.push(`EXISTS-P ${lang} ${w}=${P.particles[w]}`); continue; }
    P.particles[w] = role;
    pAdd += 1;
    log.push(`ADD-P ${lang} ${w} -> ${role}`);
  }

  // 键序稳定：concepts / particles 按原顺序 + 追加（JS 对象保序）
  S.size = Object.keys(S.concepts).length;
  P.size = Object.keys(P.particles).length;

  fs.writeFileSync(sPath, render(S, sStyle), 'utf8');
  fs.writeFileSync(pPath, render(P, pStyle), 'utf8');
  log.push(`== ${lang}: surfaces ${before.s} -> ${S.size} (+${sAdd})   particles ${before.p} -> ${P.size} (+${pAdd} -${pMove})`);
}

fs.writeFileSync('tmp/_ru-tr-addlog.txt', log.join('\n') + '\n', 'utf8');
console.log(log.join('\n'));
