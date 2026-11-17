// 中文义项候选索引层结构校验（决策⑭，data/zh-sense-candidates.json）。
// 只证明结构/唯一性/concept 存在性，不证明来源真实性、义项正确或人工批准。
// 语言独立口径：仅 zh，不跨语言共享义项集（语言独立映射硬规则）。
// 决策4（第113轮）：pinyin 格式升硬门禁，依 ISO7098:2015 §6/§7（小写拉丁+声调符号/ü，禁数字声调/大写/v）。
// 候选层为逐义项辨音标注，采用音节空格分隔（quán miàn）；区别于 §4.6  bibliographic 词内连写正词法。
import { isValidPinyin } from '../../src/validate/pinyin-guard.js';

export function validateSenseCandidates(data, opts = {}) {
  const errors = [];
  const rootIds = opts.rootIds instanceof Set ? opts.rootIds : (Array.isArray(opts.rootIds) ? new Set(opts.rootIds) : null);
  const outcome = () => ({ valid: errors.length === 0, structuralPass: errors.length === 0, errors, semanticApproval: false, independentGold: false, requiresHumanReview: true });
  const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const text = (x) => typeof x === 'string' && x.trim().length > 0;
  const zh = (x) => text(x) && /[㐀-鿿]/u.test(x);
  const keys = (x, allowed, p) => { if (!object(x)) { errors.push(p + '必须为对象'); return false; } for (const k of Object.keys(x)) if (!allowed.includes(k)) errors.push(p + '未知字段:' + k); return true; };

  if (!keys(data, ['format', 'sourceLanguage', 'independentGold', 'entries'], '顶层')) return outcome();
  if (data.format !== 'diwen-zh-sense-candidates/1') errors.push('format错误');
  if (data.sourceLanguage !== 'zh') errors.push('sourceLanguage必须zh（语言独立，不跨语言共享）');
  if (data.independentGold !== false) errors.push('不得声明独立gold');
  if (!Array.isArray(data.entries)) { errors.push('entries必须数组'); return outcome(); }

  const surfaces = new Set();
  for (const [i, entry] of data.entries.entries()) {
    const p = 'entries[' + i + ']';
    if (!keys(entry, ['surface', 'senses'], p)) continue;
    if (!zh(entry.surface)) errors.push(p + '.surface须含中文');
    else if (surfaces.has(entry.surface)) errors.push(p + '.surface重复:' + entry.surface);
    else surfaces.add(entry.surface);
    if (!Array.isArray(entry.senses) || entry.senses.length === 0) { errors.push(p + '.senses必须非空数组'); continue; }

    const senseKeys = new Set();
    for (const [j, s] of entry.senses.entries()) {
      const q = p + '.senses[' + j + ']';
      if (!keys(s, ['sense_key', 'pinyin', 'concept', 'definitionZh', 'example', 'source', 'verbatim', 'verbatimNote', 'approximate', 'migrateTo'], q)) continue;
      if (typeof s.sense_key !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s.sense_key)) errors.push(q + '.sense_key须为稳定小写标识符');
      else if (senseKeys.has(s.sense_key)) errors.push(q + '.sense_key组内重复:' + s.sense_key);
      else senseKeys.add(s.sense_key);
      if (s.pinyin !== undefined) {
        if (!text(s.pinyin)) errors.push(q + '.pinyin须为非空文本（多音字辨音）');
        else if (!s.pinyin.trim().split(/\s+/).every(isValidPinyin)) errors.push(q + '.pinyin格式违规（ISO7098：小写+声调符号/ü，禁数字声调/大写/v，多音节空格分隔）:' + s.pinyin);
      }
      if (!zh(s.definitionZh)) errors.push(q + '.definitionZh须含中文');
      if (!zh(s.example)) errors.push(q + '.example须含中文例句');
      if (!text(s.source)) errors.push(q + '.source引证留痕缺失');
      if (typeof s.verbatim !== 'boolean') errors.push(q + '.verbatim须为布尔');

      const hasConcept = s.concept !== null && s.concept !== undefined;
      if (hasConcept) {
        if (!Number.isInteger(s.concept)) errors.push(q + '.concept须为整数roots id或null');
        else if (rootIds && !rootIds.has(s.concept)) errors.push(q + '.concept指向不存在的roots id:' + s.concept);
      }

      if (s.verbatim === true) {
        // 如实指向原文：禁止强映射到概念
        if (hasConcept) errors.push(q + '.verbatim:true不得挂concept（禁止强映射）');
        if (!text(s.verbatimNote)) errors.push(q + '.verbatim:true须带verbatimNote说明无概念原因');
      } else if (s.verbatim === false) {
        if (!hasConcept) errors.push(q + '.verbatim:false必须映射到concept');
      }

      if (s.approximate === true) {
        if (!hasConcept) errors.push(q + '.approximate:true须挂concept');
        if (!text(s.migrateTo)) errors.push(q + '.approximate:true须带migrateTo迁移目标');
      }
      if (s.approximate !== undefined && typeof s.approximate !== 'boolean') errors.push(q + '.approximate须为布尔');
    }
  }
  return outcome();
}