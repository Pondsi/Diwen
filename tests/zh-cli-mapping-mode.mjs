import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'diwen-zh-cli-'));
try{
 const fixture=path.join(dir,'cases.json'),out=path.join(dir,'report.md');
 fs.writeFileSync(fixture,JSON.stringify({cases:[{id:'probe',text:'water',gold:['water'],expectStatus:'STRUCTURED'}]}));
 const run=(args)=>spawnSync(process.execPath,[path.join(root,'src/cli.js'),'mapping-eval',fixture,...args],{cwd:root,encoding:'utf8'});
 const fixtureBytes=fs.readFileSync(fixture);
 const def=run([]),zh=run(['--lang','zh','--out',out]),legacy=run(['--lang','legacy']);
 assert.equal(legacy.status,0);
 assert.equal(def.status,1);
 assert.equal(def.stdout,zh.stdout); // 默认=显式zh（stdout 逐字节）
 assert.match(def.stderr,/（默认）/);
 assert.match(zh.stderr,/（显式）/);
 assert(!legacy.stdout.includes('显式中文'));
 assert.equal(zh.status,1); // 旧gold不变时，中文拒收使F1低于原0.5阈值，不篡改退出策略。
 assert.match(zh.stdout,/显式中文/);
 assert.match(zh.stdout,/REJECT/);
 const report=fs.readFileSync(out,'utf8');
 assert.match(report,/不构成独立中文语义验收/);
 assert.equal(zh.stdout,report+'\n');
 assert(fixtureBytes.equals(fs.readFileSync(fixture)));
 for(const args of [['--lang'],['--lang',''],['--lang','en'],['--lang','zh','--lang','zh'],['--lang','zh','--lang','en'],['--lang','legacy','--lang','zh'],['--lang=zh'],['--lang','--out',out]]){
  fs.writeFileSync(out,'保留原输出');
  const bad=run([...args,'--out',out]);
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/lang/);
  assert.equal(fs.readFileSync(out,'utf8'),'保留原输出');
 }
 console.log('CLI默认=显式中文、显式legacy回退、严格模式错误及无输出覆盖通过');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
