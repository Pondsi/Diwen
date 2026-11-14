// v7 checks: 20-bit root code + multilingual surface layer + private packs.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ROOT_CODE_BITS, ROOT_SPACE, CODE_FORMAT, encodeRootCode, decodeRootCode, corruptRootCode, rootCodeDistance,
} from '../src/core/rootcode.js';
import { loadLexicon } from '../src/lexicon/index.js';
import {
  loadSurfacePack, listLanguages, matchSurfaces, mergeSurfacePacks, SURFACE_DIR,
} from '../src/lexicon/surfaces.js';
import {
  encodeMeasurement, decodeMeasurement, measurementsEqual, normalizeNumber,
} from '../src/compose/measurement.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

export function runV7(check, section) {
  section('V7 词根码 2^20');
  check('ROOT_CODE_BITS = 20', ROOT_CODE_BITS === 20);
  check('ROOT_SPACE = 1048576', ROOT_SPACE === 1048576);
  check('CODE_FORMAT 已标注', CODE_FORMAT === 'diwen-code/1');

  const ids = [0, 1, 1023, 1024, 1034, 65535, 999999, 1048575];
  let rtOk = true;
  for (const id of ids) {
    const code = encodeRootCode(id);
    const back = decodeRootCode(code.s3a, code.s3b);
    if (back.id !== id || back.ok !== true || back.correctedCells !== 0) rtOk = false;
  }
  check('边界 id 往返无损', rtOk);

  const c1 = encodeRootCode(42); const c1b = encodeRootCode(42);
  check('编码确定性', rootCodeDistance(c1, c1b) === 0);
  check('不同 id 编码不同', rootCodeDistance(encodeRootCode(42), encodeRootCode(43)) > 0);
  check('S3a 尺寸 12x12', c1.s3a.length === 12 && c1.s3a.every((r) => r.length === 12));
  check('S3b 尺寸 8x8', c1.s3b.length === 8 && c1.s3b.every((r) => r.length === 8));

  let allOk = true;
  const lex = loadLexicon();
  for (const r of lex.roots) {
    const code = encodeRootCode(r.id - 1);
    const back = decodeRootCode(code.s3a, code.s3b);
    if (back.id !== r.id - 1) { allOk = false; break; }
  }
  check('全部 ' + lex.size + ' 个概念往返', allOk);

  let tolOk = true;
  for (const id of [0, 7, 512, 1034, 1048575]) {
    const code = encodeRootCode(id);
    const bad = corruptRootCode(code, 5, 3);
    const back = decodeRootCode(bad.s3a, bad.s3b);
    if (back.id !== id || back.ok !== true) tolOk = false;
  }
  check('S3a 翻 5 格 + S3b 翻 3 格仍正确', tolOk);

  // Repetition codes cannot detect a majority flip in one block; this is a
  // documented limit, recorded here so it can never regress silently.
  const limitCode = encodeRootCode(1024);
  const overLimit = limitCode.s3a.map((row, i) => (i === 0 ? row.map((_, c) => (row[c] ? 0 : 1)) : row.slice()));
  const limitBack = decodeRootCode(overLimit, limitCode.s3b);
  check('超过半数翻转会解错（重复码已知上限）', limitBack.id !== 1024);

  section('V7 多语言表层');
  const langs = listLanguages(SURFACE_DIR);
  check('表层包 27 种语言', langs.length === 27, langs.join(','));
  const packs = {};
  let packOk = true;
  for (const l of langs) {
    const p = loadSurfacePack(l);
    packs[l] = p;
    if (p.lang !== l || !p.concepts || Object.keys(p.concepts).length < 40) packOk = false;
  }
  check('每包 lang 自洽且条目 >= 40', packOk);

  // 六语言同概念检验：27 语言中仅这 6 种有对照译文（zh/en 全表 + ja/es/de/fr 核心包）
  const WORD_LANGS = ['zh', 'en', 'ja', 'es', 'de', 'fr'];
  const word = { zh: '水', en: 'water', ja: '水', es: 'agua', de: 'Wasser', fr: 'eau' };
  const idsByLang = {};
  let sameConcept = true;
  let baseId = null;
  for (const l of WORD_LANGS) {
    const m = matchSurfaces(word[l], l, { pack: packs[l] });
    idsByLang[l] = m.ids[0];
    if (baseId === null) baseId = m.ids[0];
    if (m.ids.length !== 1 || m.ids[0] !== baseId) sameConcept = false;
  }
  check('六语「水」映射到同一概念', sameConcept, JSON.stringify(idsByLang));

  const whole = matchSurfaces('Wasserflasche', 'de', { pack: packs.de });
  check('拉丁文整词匹配不切词', whole.ids.length === 0);
  const token = matchSurfaces('das Wasser ist kalt', 'de', { pack: packs.de });
  check('德语句子命中 water 与 cold', token.ids.includes(idsByLang.de) && token.ids.length === 2, JSON.stringify(token.ids));

  const merged = mergeSurfacePacks([packs.zh, { format: 'diwen-surface/1', lang: 'zh', concepts: { 私人词: 1 } }]);
  check('私有包可覆盖合并', merged.concepts['私人词'] === 1 && Object.keys(merged.concepts).length > Object.keys(packs.zh.concepts).length);

  section('V7 概念与语言解耦');
  const zhSent = matchSurfaces('人喝水', 'zh', { pack: packs.zh });
  const jaSent = matchSurfaces('人が水を飲む', 'ja', { pack: packs.ja });
  const zhIds = zhSent.ids.slice().sort((a, b) => a - b).join(',');
  const jaIds = jaSent.ids.slice().sort((a, b) => a - b).join(',');
  check('中文与日文同句得同概念集', zhIds === jaIds, zhIds + ' vs ' + jaIds);
  check('中文覆盖率为 1', zhSent.coverage === 1, String(zhSent.coverage));

  section('V7 非语言内容');
  const temp = { quantity: 9001, value: 23.5, unit: 9002 };
  const payload = encodeMeasurement(temp);
  const back = decodeMeasurement(payload);
  check('测量值往返无损', back.value === 23.5 && back.quantity === 9001 && back.unit === 9002);

  check('测量值规范化稳定', measurementsEqual({ quantity: 1, value: 23.5, unit: 2 }, { quantity: 1, value: 23.50, unit: 2 }));
  check('规范化 23.50 与 23.5 相同', JSON.stringify(normalizeNumber(23.50)) === JSON.stringify(normalizeNumber(23.5)));
  check('负值测量往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: -40, unit: 4 })).value === -40);
  check('零值测量往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 0, unit: 4 })).value === 0);
  check('整数大值往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 1000000, unit: 4 })).value === 1000000);
  check('小数值往返', decodeMeasurement(encodeMeasurement({ quantity: 3, value: 0.001, unit: 4 })).value === 0.001);

  let rejected = false;
  try { encodeMeasurement({ quantity: 3, value: NaN, unit: 4 }); } catch (e) { rejected = true; }
  check('NaN 被拒', rejected);
  let rejectedId = false;
  try { encodeMeasurement({ quantity: -1, value: 1, unit: 4 }); } catch (e) { rejectedId = true; }
  check('非法概念 id 被拒', rejectedId);

  const coord = { quantity: 9100, value: 31.2, unit: 9101 };
  const coordBack = decodeMeasurement(encodeMeasurement(coord));
  check('坐标分量往返', coordBack.value === 31.2);

  const v7Report = { space: ROOT_SPACE, languages: langs, concepts: lex.size };
  return v7Report;
}
