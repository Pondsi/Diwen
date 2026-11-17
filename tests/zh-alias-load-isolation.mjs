import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';
import { loadLexiconAliases } from '../src/mapping/index.js';
import { mapText } from '../src/index.js';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'diwen-alias-load-')),p=path.join(dir,'aliases.json');
const fixed=new Date('2026-01-01T00:00:00Z');
const official=new URL('../data/lexicon-aliases.json',import.meta.url);
const snapshot=()=>{const s=fs.statSync(official);return {sha256:crypto.createHash('sha256').update(fs.readFileSync(official)).digest('hex'),mtimeMs:s.mtimeMs,size:s.size};};
const protectedBefore=snapshot();
try{
 fs.writeFileSync(p,JSON.stringify({entries:{a:'甲'}}));fs.utimesSync(p,fixed,fixed);
 const a=loadLexiconAliases(p);a.entries.a='污染';
 const b=loadLexiconAliases(p);assert.notEqual(a,b);assert.equal(b.entries.a,'甲');
 const first=fs.statSync(p);
 fs.writeFileSync(p,JSON.stringify({entries:{a:'乙'}}));fs.utimesSync(p,fixed,fixed);
 const second=fs.statSync(p);assert.equal(first.size,second.size);assert.equal(first.mtimeMs,second.mtimeMs);
 assert.equal(loadLexiconAliases(p).entries.a,'乙');
 fs.writeFileSync(p,'{'.padEnd(second.size,' '));fs.utimesSync(p,fixed,fixed);
 assert.equal(fs.statSync(p).size,second.size);assert.equal(fs.statSync(p).mtimeMs,second.mtimeMs);
 assert.throws(()=>loadLexiconAliases(p),SyntaxError);
 fs.unlinkSync(p);assert.throws(()=>loadLexiconAliases(p),e=>e.code==='ENOENT');
 for(let i=0;i<3;i++){assert.equal(mapText('water',undefined,{lang:'zh'}).status,'REJECT');assert(mapText('water',undefined,{lang:'legacy'}).roots.length>0);assert.equal(mapText('water').roots.length,0);assert.equal(mapText('water').status,'REJECT');}
 console.log(JSON.stringify({returnObjectsIndependent:true,mutationDoesNotLeak:true,sameMetadata:{before:{size:first.size,mtimeMs:first.mtimeMs},after:{size:second.size,mtimeMs:second.mtimeMs},disk:'乙',loaded:'乙'},badJSONThrows:true,missingFileThrows:true,modeIsolation:true}));
}finally{fs.rmSync(dir,{recursive:true,force:true});assert.deepStrictEqual(snapshot(),protectedBefore);}
console.log(JSON.stringify({officialFileUnchanged:protectedBefore}));
