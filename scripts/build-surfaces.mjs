import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const byEn = new Map(); byEn.set('constructor', null);
for (const r of roots) if (!byEn.has(r.lemma_en)) byEn.set(r.lemma_en, r);
const dir = D + 'data/surfaces/';
fs.mkdirSync(dir, { recursive: true });
const zh = {}; for (const r of roots) if (!(r.lemma_zh in zh)) zh[r.lemma_zh] = r.id;
const en = {}; for (const r of roots) if (!(r.lemma_en in en)) en[r.lemma_en] = r.id;
const write = (lang, script, concepts) => {
  const pack = { format: 'diwen-surface/1', lang, script, size: Object.keys(concepts).length, concepts };
  fs.writeFileSync(dir + lang + '.json', JSON.stringify(pack, null, 2) + String.fromCharCode(10), 'utf8');
  return Object.keys(concepts).length;
};
const report = [];
report.push('zh=' + write('zh', 'han', zh));
report.push('en=' + write('en', 'latin', en));
const ja = [['人','person'],['水','water'],['火','fire'],['山','mountain'],['川','river'],['木','wood'],['手','hand'],['頭','head'],['心','heart'],['目','eye'],['耳','ear'],['口','mouth'],['家','house'],['門','door'],['道','road'],['町','town'],['国','country'],['金','money'],['食べる','eat'],['飲む','drink'],['見る','see'],['話す','speak'],['与える','give'],['取る','take'],['大きい','big'],['小さい','small'],['良い','good'],['悪い','bad'],['暑い','hot'],['寒い','cold'],['女','woman'],['子供','child'],['母','mother'],['父','father'],['友','friend'],['本','book'],['学校','school'],['車','car'],['仕事','work'],['眠る','sleep'],['歩く','walk'],['走る','run'],['買う','buy'],['売る','sell'],['知る','know'],['言う','say']];
const es = [['persona','person'],['agua','water'],['fuego','fire'],['montaña','mountain'],['río','river'],['madera','wood'],['mano','hand'],['cabeza','head'],['corazón','heart'],['ojo','eye'],['oreja','ear'],['boca','mouth'],['casa','house'],['puerta','door'],['camino','road'],['ciudad','city'],['país','country'],['dinero','money'],['comer','eat'],['beber','drink'],['ver','see'],['hablar','speak'],['dar','give'],['tomar','take'],['grande','big'],['pequeño','small'],['bueno','good'],['malo','bad'],['caliente','hot'],['frío','cold'],['mujer','woman'],['niño','child'],['madre','mother'],['padre','father'],['amigo','friend'],['libro','book'],['escuela','school'],['coche','car'],['trabajo','work'],['dormir','sleep'],['caminar','walk'],['correr','run'],['comprar','buy'],['vender','sell'],['saber','know'],['decir','say']];
const de = [['Mensch','person'],['Wasser','water'],['Feuer','fire'],['Berg','mountain'],['Fluss','river'],['Holz','wood'],['Hand','hand'],['Kopf','head'],['Herz','heart'],['Auge','eye'],['Ohr','ear'],['Mund','mouth'],['Haus','house'],['Tür','door'],['Weg','road'],['Stadt','city'],['Land','country'],['Geld','money'],['essen','eat'],['trinken','drink'],['sehen','see'],['sprechen','speak'],['geben','give'],['nehmen','take'],['groß','big'],['klein','small'],['gut','good'],['schlecht','bad'],['heiß','hot'],['kalt','cold'],['Frau','woman'],['Kind','child'],['Mutter','mother'],['Vater','father'],['Freund','friend'],['Buch','book'],['Schule','school'],['Auto','car'],['Arbeit','work'],['schlafen','sleep'],['gehen','walk'],['laufen','run'],['kaufen','buy'],['verkaufen','sell'],['wissen','know'],['sagen','say']];
const fr = [['personne','person'],['eau','water'],['feu','fire'],['montagne','mountain'],['rivière','river'],['bois','wood'],['main','hand'],['tête','head'],['cœur','heart'],['œil','eye'],['oreille','ear'],['bouche','mouth'],['maison','house'],['porte','door'],['route','road'],['ville','city'],['pays','country'],['argent','money'],['manger','eat'],['boire','drink'],['voir','see'],['parler','speak'],['donner','give'],['prendre','take'],['grand','big'],['petit','small'],['bon','good'],['mauvais','bad'],['chaud','hot'],['froid','cold'],['femme','woman'],['enfant','child'],['mère','mother'],['père','father'],['ami','friend'],['livre','book'],['école','school'],['voiture','car'],['travail','work'],['dormir','sleep'],['marcher','walk'],['courir','run'],['acheter','buy'],['vendre','sell'],['savoir','know'],['dire','say']];
const build = (lang, script, pairs) => {
  const concepts = {}; const missing = [];
  for (const [s, lemma] of pairs) { const r = byEn.get(lemma); if (r) concepts[s] = r.id; else missing.push(s + '->' + lemma); }
  report.push(lang + '=' + write(lang, script, concepts) + ' missing=' + missing.length + (missing.length ? ' [' + missing.slice(0, 6).join(' ') + ']' : ''));
};
build('ja', 'han', ja); build('es', 'latin', es); build('de', 'latin', de); build('fr', 'latin', fr);
fs.writeFileSync('C:/Users/p/.openclaw/workspace-cloud/tmp/surf-report.txt', report.join(String.fromCharCode(10)), 'utf8');
