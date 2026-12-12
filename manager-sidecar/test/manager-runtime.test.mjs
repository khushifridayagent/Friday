import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {sqliteDb} from '../scripts/sqlite-d1.mjs';
import {createRuntime} from '../manager/runtime.mjs';
import {createManagerState} from '../manager/state.mjs';
const origin='https://friday.example.invalid',M=60000,start=Date.parse('2026-12-12T06:15:00Z');
const p={id:'test',repo:'fixture-org/work',branch:'main',workflow:'40'};
function kit(){
 const {raw,db}=sqliteDb();
 const r=()=>randomBytes(32).toString('base64url');
 const env={MANAGER_DB:db,FRIDAY_OWNER_TOKEN:r(),FRIDAY_SESSION_SECRET:r(),MANAGER_EXCLUDED_NAMES:'excluded-example'};
 const f={raw,db,env,time:start,cookie:'',calls:[],runId:140,conclusion:'failure',created:start-60000,webStatus:200,match:true};
 const provider=async(u,i)=>{
  const path=new URL(u).pathname;f.calls.push({u,i});
  if(path.includes("/contents/"))return f.file();
  if(f.webStatus!==200)return new Response(null,{status:f.webStatus});
  const row={id:f.runId,workflow_id:40,run_attempt:1,head_sha:'a'.repeat(40),head_branch:'main',created_at:new Date(f.created).toISOString().replace('.000Z','Z'),status:'completed',conclusion:f.conclusion,head_repository:{full_name:p.repo}};
  if(path.endsWith('/jobs'))return Response.json({total_count:1,jobs:[{run_id:f.runId,head_sha:'a'.repeat(40),status:'completed',conclusion:'failure'}]});
  if(path.endsWith('/attempts/1'))return Response.json(f.match?row:{...row,head_sha:'b'.repeat(40)});
  return Response.json({total_count:1,workflow_runs:[row]});
 };
 f.runtime=()=>createRuntime({now:()=>f.time,fetchImpl:provider});f.rt=f.runtime();
 f.req=(path,m='GET',data,other={})=>f.rt.handler(new Request(origin+path,{method:m,headers:{...(f.cookie?{Cookie:f.cookie}:{}),...(m==='GET'?{}:{Origin:origin,'Content-Type':'application/json'}),...other},body:data==null?undefined:JSON.stringify(data)}),env);
 f.auth=async()=>{const res=await f.req('/api/login','POST',{token:env.FRIDAY_OWNER_TOKEN});assert.equal(res.status,200);f.cookie=res.headers.get('set-cookie').split(';')[0];return res;};
 f.add=async(x=p)=>f.req('/api/manager/projects','POST',x);
 f.tick=(when=f.time,cron='*/15 * * * *')=>f.rt.scheduled({scheduledTime:when,cron},env);
 f.list=async()=> (await (await f.req('/api/manager/projects')).json()).projects;
 return f;
}
test('public status includes no project details, private list anonymous returns 401',async()=>{const f=kit();assert.deepEqual(await (await f.req('/api/status')).json(),{authenticated:false,authConfigured:true});assert.equal((await f.req('/api/manager/projects')).status,401);});
test('unset or reused secrets fail closed, no native provider request',async()=>{const f=kit();f.env.FRIDAY_SESSION_SECRET=f.env.FRIDAY_OWNER_TOKEN;assert.equal((await f.req('/api/login','POST',{})).status,503);assert.equal((await f.tick()).outcome,'workspace_not_configured');assert.equal(f.calls.length,0);});
test('correct owner token gets a scoped ephemeral cookie; logout revokes at database',async()=>{const f=kit();const a=await f.auth();assert.match(a.headers.get('set-cookie'),/^__Host-friday-manager=.*; Path=\/; Secure; HttpOnly; SameSite=Strict/);assert.equal((await f.req('/api/logout','POST',{})).status,200);assert.equal((await f.req('/api/manager/projects')).status,401);});
test('wrong token and cross-origin rejected before any outbound access',async()=>{const f=kit();assert.equal((await f.req('/api/login','POST',{token:'wrong'})).status,401);assert.equal((await f.req('/api/login','POST',{token:f.env.FRIDAY_OWNER_TOKEN},{Origin:'https://not-friday.example'})).status,403);assert.equal(f.calls.length,0);});
test('protected project never registered and no arbitrary GitHub path',async()=>{const f=kit();await f.auth();assert.equal((await f.add({...p,repo:'fixture/Excluded-Example-knowledge'})).status,400);assert.equal((await f.add({...p,repo:'url/../shell'})).status,400);assert.equal(f.calls.length,0);});
test('no public invoke route for timing and no claim to be scheduled after manual check',async()=>{const f=kit();await f.auth();await f.add();assert.equal((await f.req('/api/manager/scheduled','POST',{})).status,404);await f.req('/api/manager/projects/test/check','POST',{});const h=await (await f.req('/api/manager/health')).json();assert.equal(h.lastScheduledAt,null);assert.equal(h.targets,1);});
test('native-shaped tick persists failure incident and bounded automatic diagnosis after new runtime',async()=>{const f=kit();await f.auth();await f.add();assert.equal((await f.tick()).outcome,'complete');f.rt=f.runtime();const [a]=await f.list();assert.equal(a.latest.status,'fail');assert.equal(a.openIssue.runId,'140');assert.equal(a.openIssue.diagnostic.failedJobs,1);assert.equal(f.calls.length,2);assert.ok(f.calls.every(x=>x.i.method==='GET'));});
test('duplicate or overlapping native callbacks only give one provider sequence',async()=>{const f=kit();await f.auth();await f.add();const r=await Promise.all([f.tick(),f.tick(),f.tick()]);assert.equal(r.filter(x=>x.outcome==='duplicate').length,2);assert.equal(f.calls.length,2);});
test('missing, forged clock or unapproved cadence rejected by runtime',async()=>{const f=kit();await f.auth();await f.add();for(const [t,c] of [[start+1,'*/15 * * * *'],[start,'* * * * *'],[start-60*M,'*/15 * * * *']])assert.equal((await f.tick(t,c)).outcome,'clock_rejected');assert.equal(f.calls.length,0);});
test('real cutover requires successful second surface and same pinned evidence',async()=>{const f=kit();await f.auth();await f.add();await f.tick();f.time+=15*M;f.created=f.time-60000;f.runId=141;f.conclusion='success';f.match=false;await f.tick();let [a]=await f.list();assert.equal(a.latest.status,'unknown');assert.ok(a.openIssue);f.time+=30*M;f.match=true;await f.tick();[a]=await f.list();assert.equal(a.latest.status,'pass');assert.equal(a.openIssue,null);});
test('provider 503 holds existing failure and emits no green conclusion',async()=>{const f=kit();await f.auth();await f.add();await f.tick();f.time+=15*M;f.webStatus=503;await f.tick();const [a]=await f.list();assert.equal(a.latest.status,'unknown');assert.equal(a.openIssue.runId,'140');});
test('pause persists across new instance and prevents a due provider call',async()=>{const f=kit();await f.auth();await f.add();assert.equal((await f.req('/api/manager/projects/test/control','POST',{enabled:false})).status,200);f.rt=f.runtime();await f.tick();assert.equal(f.calls.length,0);assert.equal((await f.list())[0].enabled,false);});
test('defined hourly network budget makes transport fail closed before reaching GitHub',async()=>{const f=kit();await f.auth();await f.add();const win=Math.floor(f.time/3600000);f.raw.prepare('INSERT INTO manager_budget(bucket,value,expires) VALUES (?,?,?)').run('github:'+win,48,(win+1)*3600000);await f.tick();assert.equal(f.calls.length,0);assert.equal((await f.list())[0].latest.status,'unknown');});
test('two-target tick cap is independent of the watched registry size',async()=>{const f=kit();await f.auth();for(let n=0;n<4;n++){const st=createManagerState(f.db,{now:()=>f.time});await st.save({...p,id:'p'+n,workflow:String(40+n)});}const tick=await f.tick();assert.equal(tick.counts.claimed,2);});
test('canary accepts a single native-schedule callback and only the chosen cron',async()=>{const f=kit();await f.auth();await f.add();f.env.MANAGER_CANARY='single';assert.equal((await f.tick()).outcome,'clock_rejected');assert.equal((await f.tick(start,'* * * * *')).outcome,'complete');f.time+=M;assert.equal((await f.tick(f.time,'* * * * *')).outcome,'duplicate');});
test('temporary job lookup failure retries on another normal observation instead of freezing diagnostics',async()=>{
 const f=kit();let failJobs=true;
 const upstream=f.rt;
 const provider=async u=>{const pth=new URL(u).pathname,sha='a'.repeat(40);
 if(pth.endsWith('/jobs'))return failJobs?new Response(null,{status:503}):Response.json({total_count:1,jobs:[{run_id:140,head_sha:sha,status:'completed',conclusion:'failure'}]});
 return Response.json({total_count:1,workflow_runs:[{id:140,workflow_id:40,run_attempt:1,head_sha:sha,head_branch:'main',created_at:'2026-12-12T06:14:00Z',status:'completed',conclusion:'failure',head_repository:{full_name:p.repo}}]});};
 f.rt=createRuntime({now:()=>f.time,fetchImpl:provider});
 await f.auth();await f.add();await f.tick();assert.equal((await f.list())[0].openIssue.diagnostic,null);
 f.time+=15*M;failJobs=false;await f.tick();assert.equal((await f.list())[0].openIssue.diagnostic.failedJobs,1);
});
test('pause while diagnostic is in-flight prevents stale receipt and diagnostic persistence',async()=>{
 const f=kit();let unblock,enter;const reached=new Promise(r=>{enter=r}),gate=new Promise(r=>{unblock=r});
 const upstream=async u=>{const pth=new URL(u).pathname,sha='a'.repeat(40);
 if(pth.endsWith('/jobs')){enter();await gate;return Response.json({total_count:1,jobs:[{run_id:140,head_sha:sha,status:'completed',conclusion:'failure'}]});}
 return Response.json({total_count:1,workflow_runs:[{id:140,workflow_id:40,run_attempt:1,head_sha:sha,head_branch:'main',created_at:'2026-12-12T06:14:00Z',status:'completed',conclusion:'failure',head_repository:{full_name:p.repo}}]});};
 f.rt=createRuntime({now:()=>f.time,fetchImpl:upstream});
 await f.auth();await f.add();const active=f.tick();await reached;
 await f.req('/api/manager/projects/test/control','POST',{enabled:false});
 unblock();await active;assert.equal((await f.list())[0].latest,null);
 assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM manager_followups').get().n,0);
});

test('enrollment becomes excluded without any outbound access when policy narrows',async()=>{const f=kit();await f.auth();await f.add();f.env.MANAGER_EXCLUDED_NAMES='fixture-org';await f.tick();const [a]=await f.list();assert.equal(a.latest.reason,'outside_owner_policy');assert.equal(f.calls.length,0);});
test('provider green older than the evidence ceiling cannot enter tick counts as pass',async()=>{const f=kit();await f.auth();await f.add();f.conclusion='success';f.created=f.time-8*24*60*M;const x=await f.tick();assert.equal(x.counts.pass,0);assert.equal(x.counts.unknown,1);assert.equal((await f.list())[0].latest.reason,'old_run_evidence');});
test('rerun does not attach an earlier attempt’s job counts to the latest failure',async()=>{
 const f=kit();let attempt=1,jobsOK=true;
 const upstream=async u=>{const path=new URL(u).pathname,sha='a'.repeat(40);
  if(path.endsWith('/jobs'))return jobsOK?Response.json({total_count:1,jobs:[{run_id:140,head_sha:sha,status:'completed',conclusion:'failure'}]}):new Response(null,{status:503});
  return Response.json({total_count:1,workflow_runs:[{id:140,workflow_id:40,run_attempt:attempt,head_sha:sha,head_branch:'main',created_at:'2026-12-12T06:14:00Z',status:'completed',conclusion:'failure',head_repository:{full_name:p.repo}}]});};
 f.rt=createRuntime({now:()=>f.time,fetchImpl:upstream});await f.auth();await f.add();await f.tick();
 assert.equal((await f.list())[0].openIssue.diagnostic.failedJobs,1);
 attempt=2;jobsOK=false;f.time+=15*M;await f.tick();
 let issue=(await f.list())[0].openIssue;assert.equal(issue.latestFailureAttempt,2);assert.equal(issue.diagnostic,null);
 jobsOK=true;f.time+=15*M;await f.tick();issue=(await f.list())[0].openIssue;assert.equal(issue.latestFailureAttempt,2);assert.equal(issue.diagnostic.failedJobs,1);
});
const goalUrl='/api/manager/projects/test/goal';
const goal={version:1,path:'out/summary.txt',digest:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
const sample={type:'file',path:goal.path,size:3,encoding:'base64',content:'YWJj'};
async function setupGoal(){
 const f=kit();await f.auth();await f.add();f.conclusion='success';
 f.file=()=>Response.json(sample);
 f.change=(edit={})=>f.req(goalUrl,'POST',{...goal,...edit});
 assert.equal((await f.change()).status,200);
 return f;
}
for(const [name,edit,state] of [
 ['correct bytes',{},'matched'],['wrong bytes',{content:'QUJD'},'mismatch'],
 ['wrong path',{path:'wrong'},'unavailable'],['directory',{type:'dir'},'unavailable'],
 ['unknown encoding',{encoding:'none'},'unavailable'],['malformed base64',{content:'%%%'} ,'unavailable'],
 ['oversize',{size:393217},'unavailable'],['truncation',{size:4},'unavailable'],
 ['submodule',{submodule_git_url:'url'},'unavailable'],['missing',null,'unavailable']
])test('goal | '+name,async()=>{
 const f=await setupGoal();
 f.file=()=>edit?Response.json({...sample,...edit}):new Response(null,{status:404});
 await f.tick();f.rt=f.runtime();
 const [item]=await f.list();
 assert.equal(item.goal.state,state);
 assert.equal(item.latest.status,'pass');
 assert.equal(f.calls[2].u,'https://api.github.com/repos/fixture-org/work/contents/out/summary.txt?ref='+'a'.repeat(40));
 assert.equal(f.calls[2].i.redirect,'error');
 assert.ok(!JSON.stringify(item).includes('YWJj'));
});
test('goal | reject invalid and unauthorized edits',async()=>{
 const f=await setupGoal();
 for(const path of ['../x','a//b','https://example.org','x?ref=main','a%2fb','/x','x#y','./x',null])
   assert.equal((await f.change({version:2,path})).status,400);
 assert.equal((await f.change({version:2,digest:'bad'})).status,400);
 f.cookie='';assert.equal((await f.change({version:2})).status,401);
});
test('goal | concurrent updates accept one revision and fence old receipt',async()=>{
 const f=await setupGoal();await f.tick();
 const results=await Promise.all([f.change({version:2}),f.change({version:2})]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 assert.equal((await f.list())[0].goal.state,'pending');
});
test('goal | cancellation during file read revokes lease',async()=>{
 const f=await setupGoal();
 f.file=async()=>{await f.change({version:2,path:null,digest:null});return Response.json(sample)};
 await f.tick();const [item]=await f.list();assert.equal(item.latest,null);assert.equal(item.goal,undefined);
});
test('goal | paused mid-read',async()=>{
 const f=await setupGoal();
 f.file=async()=>{await f.req('/api/manager/projects/test/control','POST',{enabled:false});return Response.json(sample)};
 await f.tick();const [item]=await f.list();assert.equal(item.latest,null);assert.equal(item.goal.state,'paused');
});
test('goal | no read on uncorroborated run',async()=>{
 const f=await setupGoal();f.match=false;await f.tick();
 assert.equal(f.calls.length,2);assert.equal((await f.list())[0].goal.state,'pending');
});
test('goal | retry same run after quota and preserve both receipts',async()=>{
 const f=await setupGoal();f.file=()=>new Response(null,{status:429});await f.tick();
 f.time+=15*M;f.file=()=>Response.json(sample);await f.tick();
 const history=await (await f.req('/api/manager/projects/test/history')).json();
 assert.deepEqual(history.observations.map(x=>x.proof.state),['matched','unavailable']);
});
