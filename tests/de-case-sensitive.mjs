import assert from 'node:assert/strict';
import {matchSurfaces} from '../src/lexicon/surfaces.js';

// 冻结的显式词形回归：不由待测词表生成预期，不宣称语境消歧正确。
const entries = [
 ['Arm',1059],['arm',1080],['essen',999],['Essen',351],
 ['rennen',1019],['Rennen',1659],['wissen',25],['Wissen',113],
 ['schreiben',244],['Schreiben',2730],['lesen',243],['Lesen',2729],
 ['reich',1079],['Reich',2394],['schulden',68],['Schulden',716],
 ['glaube',77],['Glaube',1954],['Treffen',311],['treffen',570],
 ['Morgen',544],['morgen',548],['stricken',1203],['Stricken',2725],
 ['graben',1206],['Graben',1746],['grillen',1894],['Grillen',2720],
 ['Werden',1982],['werden',2211],
];
let passed=0;
for (const [surface,id] of entries) {
 for (const morph of [false,true]) {
  for (const punctuation of [false,true]) {
   const text=punctuation?`(${surface})`:surface;
   const start=punctuation?1:0;
   const result=matchSurfaces(text,'de',{particles:false,morph,semitic:false});
   assert.deepEqual(result.spans,[{start,end:start+surface.length,surface,id}],`${text} morph=${morph}`);
   passed++;
  }
 }
}
console.log(JSON.stringify({passed,total:120,scope:'explicit-surface-case-preservation',semanticGold:false}));
