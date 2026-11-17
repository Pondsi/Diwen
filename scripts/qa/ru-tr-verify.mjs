import fs from 'node:fs';
const roots = JSON.parse(fs.readFileSync('data/roots.json', 'utf8'));
const ids = new Set(roots.map((r) => r.id));
const log = [];
for (const lang of ['ru', 'tr']) {
  const sRaw = fs.readFileSync(`data/surfaces/${lang}.json`, 'utf8');
  const pRaw = fs.readFileSync(`data/particles/${lang}.json`, 'utf8');
  const S = JSON.parse(sRaw);
  const P = JSON.parse(pRaw);
  const sKeys = Object.keys(S.concepts), pKeys = Object.keys(P.particles);
  log.push(`--- ${lang}`);
  log.push(`format: ${S.format} / ${P.format}; lang: ${S.lang}/${P.lang}; script: ${S.script}/${P.script}`);
  log.push(`size field: S=${S.size} actual=${sKeys.length} | P=${P.size} actual=${pKeys.length}`);
  log.push(`dup keys (exact): S=${sKeys.length - new Set(sKeys).size} P=${pKeys.length - new Set(pKeys).size}`);
  const lowS = sKeys.map((k) => k.toLowerCase());
  log.push(`dup keys (case-fold): S=${lowS.length - new Set(lowS).size}`);
  const lowP = pKeys.map((k) => k.toLowerCase());
  log.push(`dup keys (case-fold): P=${lowP.length - new Set(lowP).size}`);
  const badIds = [...new Set(sKeys.map((k) => S.concepts[k]).filter((v) => !ids.has(v)))];
  log.push(`invalid concept ids: ${badIds.length ? badIds.join(',') : 'none'}`);
  const cross = sKeys.filter((k) => Object.prototype.hasOwnProperty.call(P.particles, k));
  log.push(`cross-table (same surface in both): ${cross.length} ${cross.slice(0, 12).join(',')}`);
  log.push(`has BOM: ${sRaw.charCodeAt(0) === 0xFEFF}/${pRaw.charCodeAt(0) === 0xFEFF}; ends NL: ${sRaw.endsWith('\n')}/${pRaw.endsWith('\n')}`);
  log.push(`has CR: ${/\r/.test(sRaw)}/${/\r/.test(pRaw)}`);
  log.push(`indent S=${JSON.stringify(sRaw.match(/\n([ \t]+)"/)?.[1])} P=${JSON.stringify(pRaw.match(/\n([ \t]+)"/)?.[1])}`);
  log.push(`empty values: ${sKeys.filter((k) => k === '').length}/${pKeys.filter((k) => k === '').length}`);
  log.push(`whitespace-padded keys: ${sKeys.filter((k) => k !== k.trim()).length}/${pKeys.filter((k) => k !== k.trim()).length}`);
}
console.log(log.join('\n'));
