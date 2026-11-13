import fs from 'node:fs';
import { loadSurfacePack, matchSurfaces } from '../src/lexicon/surfaces.js';
const samples = {
  zh: ['我每天早上喝水','他买了两本书和一支笔','孩子在学校的门口等妈妈','天气很冷要多穿衣服'],
  en: ['I drink water every morning','he bought two books and a pen','the child waits at the school door','the weather is cold'],
  ja: ['私は毎朝水を飲む','彼は本を二冊買った','子供は学校の門で母を待つ','天気が寒い'],
  es: ['yo bebo agua cada mañana','él compró dos libros y un bolígrafo','el niño espera en la puerta de la escuela','hace frío'],
  de: ['ich trinke jeden Morgen Wasser','er kaufte zwei Bücher und einen Stift','das Kind wartet an der Schultür','es ist kalt'],
  fr: ['je bois de l eau chaque matin','il a acheté deux livres et un stylo','l enfant attend à la porte de l école','il fait froid'],
};
const out = [];
let total = 0; let sum = 0;
for (const [lang, lines] of Object.entries(samples)) {
  const pack = loadSurfacePack(lang);
  let chars = 0; let matched = 0;
  for (const line of lines) { const m = matchSurfaces(line, lang, { pack }); chars += m.contentChars; matched += m.matchedChars; }
  const cov = chars ? matched / chars : 0;
  total += chars; sum += matched;
  out.push(lang + ' ' + (cov * 100).toFixed(1) + '% (' + matched + '/' + chars + ')');
}
out.push('ALL ' + ((sum / total) * 100).toFixed(1) + '%');
fs.writeFileSync('C:/Users/p/.openclaw/workspace-cloud/tmp/multi.txt', out.join(String.fromCharCode(10)), 'utf8');
