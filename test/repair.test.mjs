import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {sqliteDb} from '../manager-sidecar/scripts/sqlite-d1.mjs';
import {recover} from '../connected/repair.mjs';
const hex=v=>createHash('sha256').update(v).digest('hex'),good='a'.repeat(40),bad='b'.repeat(40),fixed='c'.repeat(40);
const t={id:'demo',branch:'main',workflow:'ci.yml',repo:'org/example',path:'docs/out.txt',digest:hex('good')};
function setup(opts={}){
 const {raw,db}=sqliteDb();raw.exec(readFileSync(new URL('../connected/repairs.sql',import.meta.url),'utf8'));
 const env={MANAGER_DB:db,FRIDAY_REPAIR_SCOPE:JSON.stringify({...t,...opts.scope}),FRIDAY_REPAIR_TOKEN:'github_pat_'+randomBytes(32).toString('hex')};
 const receipt=(match)=>({status:'pass',headSha:match?good:bad,runId:match?'1':'2',checkedAt:new Date().toISOString(),proof:{
 revision:2,version:2,digest:t.digest,path:t.path,actual:hex(match?'good':'bad'),state:match?'matched':'mismatch'}});
 raw.prepare('INSERT INTO manager_projects(id,repo,branch,workflow,enabled,next_due,latest_json,history_json) VALUES (?,?,?,?,1,0,?,?)').run(t.id,t.repo,t.branch,t.workflow,JSON.stringify(receipt(false)),JSON.stringify(opts.empty?[]:[receipt(true)]));
 raw.prepare('INSERT INTO manager_goals VALUES (?,2,?,?,0)').run(t.id,t.path,t.digest);
 const writes=[];
 let ref;
 const fetchImpl=async(url,init)=>{
   const u=new URL(url);assert.equal(u.origin,'https://api.github.com');assert.equal(init.redirect,'error');
   if(init.method!=='GET'){
     const data=JSON.parse(init.body);writes.push(data);
     if(opts.lost)throw Error();
     if(init.method==='POST'){
       ref=data.ref;
       if(opts.pause)raw.exec('UPDATE manager_projects SET enabled=0');
       return Response.json({ref,object:{sha:bad}});
     }
     return Response.json({commit:{sha:fixed}});
   }
   if(u.pathname.endsWith('/heads/main'))return Response.json({ref:'refs/heads/main',object:{sha:opts.changed?good:bad}});
   if(u.pathname.includes('/git/ref/'))return Response.json({ref,object:{sha:fixed}});
   const id=u.searchParams.get('ref');
   const bytes=id===good&&!opts.poison||id===fixed&&!opts.corrupt?'good':'bad';
   return Response.json({type:'file',size:bytes.length,encoding:'base64',path:t.path,sha:id,content:btoa(bytes)});
 };
 return {run:()=>recover(env,fetchImpl),env,writes};
}
test('new branch only and verify bytes before success',async()=>{
 const f=setup();assert.equal(await f.run(),'branch_verified');assert.equal(f.writes.length,2);
 assert.match(f.writes[1].branch,/^friday\/restore-/);assert.equal(f.writes[1].content,btoa('good'));
 await f.run();assert.equal(f.writes.length,2);
});
for(const key of Object.keys(t))test('reject changed '+key,async()=>{const f=setup({scope:{[key]:'other'}});assert.equal(await f.run(),'idle');assert.equal(f.writes.length,0)});
for(const [opt,result,count] of [['empty','no_baseline',0],['changed','branch_changed',0],['poison','unverified',0],['lost','review_required',1],['pause','review_required',1],['corrupt','review_required',2]]){
 test(opt,async()=>{const f=setup({[opt]:true});assert.equal(await f.run(),result);await f.run();assert.equal(f.writes.length,count)});
}
test('off by default',async()=>assert.equal(await recover({}),'off'));
test('simultaneous restores dispatch once',async()=>{const f=setup();await Promise.all([f.run(),f.run()]);assert.equal(f.writes.length,2)});
