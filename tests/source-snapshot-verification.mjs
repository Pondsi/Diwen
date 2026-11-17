import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {extractSnapshotText,verifySourceSnapshots} from '../scripts/qa/verify-source-snapshots.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'diwen-source-test-'));
const bytes=Buffer.from('<html><body><p>Vi <b>fejrer</b> jul &amp; nyt&#229;r.</p><script>Invented sentence.</script><!-- Hidden quote. --></body></html>');
const p=path.join(dir,'source.html');fs.writeFileSync(p,bytes);
const base={entries:[{lang:'da',word:'fejrer',examples:[{id:'s1',acquisition:'source-page',url:'https://example.invalid/source',text:'Vi fejrer jul & nytår.',snapshot:{path:'source.html',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),url:'https://example.invalid/source',retrievedAt:'2026-11-15T00:00:00Z'}}]}]};
let passed=0;
const run=m=>verifySourceSnapshots(m,{evidenceRoot:dir});
function bad(name,edit,code){const m=structuredClone(base);edit(m.entries[0].examples[0]);const r=run(m);assert.equal(r.valid,false,name);assert(r.rows[0].issues.includes(code),name+': '+JSON.stringify(r));passed++;}
try{
 assert.equal(run(base).verified,1);passed++;
 bad('hash mismatch',x=>x.snapshot.sha256='0'.repeat(64),'SNAPSHOT_HASH_MISMATCH');
 bad('bad hash',x=>x.snapshot.sha256='bad','SNAPSHOT_HASH_INVALID');
 bad('missing snapshot',x=>delete x.snapshot,'SNAPSHOT_MISSING');
 bad('other URL',x=>x.snapshot.url='https://example.invalid/other','SNAPSHOT_URL_MISMATCH');
 bad('HTTP downgrade',x=>{x.url='http://example.invalid/source';x.snapshot.url=x.url;},'SNAPSHOT_URL_MISMATCH');
 bad('embedded credentials',x=>{x.url='https://u:p@example.invalid/source';x.snapshot.url=x.url;},'SNAPSHOT_URL_MISMATCH');
 bad('bad timestamp',x=>x.snapshot.retrievedAt='never','SNAPSHOT_DATE_INVALID');
 bad('parent traversal',x=>x.snapshot.path='../outside.html','SNAPSHOT_PATH_ESCAPE');
 bad('absolute path',x=>x.snapshot.path=p,'SNAPSHOT_PATH_INVALID');
 bad('Windows absolute path',x=>x.snapshot.path='C:\\outside.html','SNAPSHOT_PATH_INVALID');
 bad('missing file',x=>x.snapshot.path='missing.html','SNAPSHOT_NOT_READABLE');
 bad('not present',x=>x.text='Vi fejrer fødselsdag.','SENTENCE_NOT_IN_SNAPSHOT_TEXT');
 bad('script not evidence',x=>x.text='Invented sentence.','SENTENCE_NOT_IN_SNAPSHOT_TEXT');
 bad('comment not evidence',x=>x.text='Hidden quote.','SENTENCE_NOT_IN_SNAPSHOT_TEXT');
 const white=structuredClone(base);white.entries[0].examples[0].text='Vi  fejrer\njul & nytår.';assert.equal(run(white).valid,true);passed++;
 const indexed=structuredClone(base);indexed.entries[0].examples[0].acquisition='search-index';delete indexed.entries[0].examples[0].snapshot;assert.equal(run(indexed).checked,0);passed++;
 assert.equal(extractSnapshotText('<p>A&#x1F600;</p><style>fake</style><template>fake</template><noscript>fake</noscript>'),'A😀');passed++;
 const invalid=Buffer.from([0xc3,0x28]);fs.writeFileSync(path.join(dir,'invalid.html'),invalid);
 bad('invalid utf8',x=>{x.snapshot.path='invalid.html';x.snapshot.sha256=crypto.createHash('sha256').update(invalid).digest('hex');},'The encoded data was not valid for encoding utf-8');
 console.log(JSON.stringify({passed,total:passed,fixtureOnly:true,semanticApproval:false},null,2));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
