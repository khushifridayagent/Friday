import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sqliteDb} from '../manager-sidecar/scripts/sqlite-d1.mjs';
import {connected,githubReader,brief} from '../connected/desk.mjs';
const origin='https://example.test',base='/api/manager/projects';
const key=()=>randomBytes(32).toString('base64url');
export function kit(){
 const {raw,db}=sqliteDb();
 raw.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
 raw.exec(readFileSync(new URL('../connected/evolution.sql',import.meta.url),'utf8'));
 const env={FRIDAY_DB:db,FRIDAY_OWNER_TOKEN:key(),FRIDAY_SESSION_SECRET:key(),FRIDAY_DATA_KEY:key()};
 const app=connected({},{},{fetchImpl:async()=>Response.json({total_count:0,workflow_runs:[]})});
 const f={env,app,cookie:'',raw};
 f.call=(path,body,headers={})=>app.fetch(new Request(origin+path,{method:body?'POST':'GET',
  headers:{origin,cookie:f.cookie,'content-type':'application/json',...headers},body:body?JSON.stringify(body):undefined}),env);
 f.login=async()=>{const r=await f.call('/api/login',{token:env.FRIDAY_OWNER_TOKEN});assert.equal(r.status,200);f.cookie=r.headers.get('set-cookie').split(';')[0]};
 return f;
}
const sample={id:'paper',repo:'mock/tools',branch:'main',workflow:'build.yml'};
for(const path of [base,'/api/projects','/api/manager/brief','/api/manager/health',base+'/paper/history'])
 test('owner needed '+path,async()=>assert.equal((await kit().call(path)).status,401));
test('single session and cross-room revocation',async()=>{
 const f=kit();await f.login();
 assert.equal((await f.call(base,sample)).status,201);
 assert.equal((await f.call('/api/import',{projectId:'demo',title:'Title',text:'private notes'})).status,201);
 const body=await (await f.call('/api/manager/brief')).json();
 assert.equal(body.items[0].id,'paper');
 assert.ok(!JSON.stringify(body).includes('private notes'));
 assert.equal((await f.call('/api/logout',{})).status,200);
 assert.equal((await f.call(base)).status,401);
});
test('exclusion enforced',async()=>{const f=kit();await f.login();assert.equal((await f.call(base,{...sample,repo:'mock/reel-brain'})).status,400)});
test('cross origin rejected',async()=>{const f=kit();await f.login();assert.equal((await f.call(base,sample,{origin:'https://other.invalid'})).status,403)});
test('scheduled observation survives request boundaries',async()=>{
 const f=kit();await f.login();await f.call(base,sample);
 const tick={scheduledTime:Math.floor(Date.now()/900000)*900000,cron:'*/15 * * * *'};
 const result=await f.app.scheduled(tick,f.env);
 assert.equal(result.counts.claimed,1);
 assert.equal((await f.app.scheduled(tick,f.env)).outcome,'duplicate');
 assert.equal((await (await f.call('/api/manager/brief')).json()).items[0].status,'no_runs');
});
const repo='https://api.github.com/repos/org/repo',url=repo+'/actions/runs';
const options={method:'GET',redirect:'error',headers:{authorization:'wrong'}};
const env={FRIDAY_GITHUB_READ_TOKEN:'github_pat_'+randomBytes(32).toString('hex'),FRIDAY_PRIVATE_REPOS:'org/repo'};
for(const [name,path,init] of [
 ['http',url.replace('https','http')],['other host',url.replace('github.com','github.com.example.test')],
 ['unrelated path',repo+'/issues'],['traversal',repo+'/actions/../issues'],['write',url,{method:'POST'}],
 ['redirect',url,{redirect:'follow'}],['credentials',url.replace('https://','https://me@')]
])test('deny '+name,async()=>{
 let called=false;await assert.rejects(githubReader(env,()=>{called=true})(path,{...options,...init}));assert.equal(called,false)
});
for(const [name,path,priv] of [['actions',url,true],['contents',repo+'/contents/readme',true],['prefix',url.replace('repo/','repo2/'),false],['other owner',url.replace('org','other'),false]])
 test('token scope '+name,async()=>{
 const token=await githubReader(env,(_,i)=>i.headers.get('authorization'))(path,options);
 assert.equal(token,priv?'Bearer '+env.FRIDAY_GITHUB_READ_TOKEN:null);
});
test('missing credential fails closed',async()=>assert.equal((await githubReader({...env,FRIDAY_GITHUB_READ_TOKEN:''},()=>assert.fail())(url,options)).status,403));
const now=Date.now(),pass={status:'pass',checkedAt:new Date(now).toISOString()};
for(const [name,fields,priority] of [
 ['unobserved',{},2],['passing',{latest:pass},4],['paused',{enabled:false},5],
 ['incident',{latest:pass,openIssue:{runId:'1'}},0],['failure',{latest:{status:'fail'}},0],
 ['mismatch',{latest:pass,goal:{state:'mismatch'}},1],['unknown',{latest:{...pass,status:'unknown'}},2],
 ['pending',{latest:pass,goal:{state:'pending'}},2],['running',{latest:{...pass,status:'running'}},3],
 ['stale',{latest:{...pass,checkedAt:'2020-01-01'}},2],['future',{latest:{...pass,checkedAt:'2099-01-01'}},2]
])test('brief '+name,()=>assert.equal(brief([{...sample,enabled:true,...fields}],now)[0].priority,priority));
const cloud='Cloudflare / @cf/meta/llama-3.3-70b-instruct-fp8-fast';
const request={prompt:'test',consent:true,modelRoute:cloud};
async function ai(){
 const f=kit();await f.login();f.calls=[];
 f.env.AI={run:async (model,data)=>{f.calls.push({model,data});return {response:'Test answer'}}};
 return f;
}
for(const route of ['chat','suggestions'])test('edge '+route,async()=>{
 const f=await ai();assert.equal((await (await f.call('/api/status')).json()).modelRoute,cloud);
 const r=await f.call('/api/'+route,request);assert.equal(r.status,200);
 assert.equal((await r.json()).text,'Test answer');
 assert.equal(f.calls.length,1);assert.ok(!JSON.stringify(f.calls).includes(f.env.FRIDAY_OWNER_TOKEN));
 assert.ok(!f.calls[0].data.messages[0].content.includes('Claude'));
});
for(const [name,change,status] of [['missing route',{modelRoute:undefined},409],['stale provider',{modelRoute:'Anthropic'},409],['consent',{consent:false},403],['forged model',{model:'foo'},400]])
 test('no dispatch '+name,async()=>{const f=await ai();assert.equal((await f.call('/api/chat',{...request,...change})).status,status);assert.equal(f.calls.length,0)});
for(const [name,out] of [['truncated',{response:'text',usage:{completion_tokens:768}}],['empty',{response:' '}],['tools',{response:'hi',tool_calls:[{}]}],['malformed',{}]])
 test('edge rejects '+name,async()=>{const f=await ai();f.env.AI.run=async()=>out;assert.equal((await f.call('/api/chat',request)).status,502)});
test('limit prevents second call',async()=>{const f=await ai();f.env.FRIDAY_DAILY_CALL_LIMIT=1;
 await f.call('/api/chat',request);assert.equal((await f.call('/api/chat',request)).status,429);assert.equal(f.calls.length,1)});
test('partial Claude config never sends to alternate provider',async()=>{
 const f=await ai();f.env.ANTHROPIC_MODEL='claude-demo';assert.equal((await f.call('/api/chat',request)).status,409);assert.equal(f.calls.length,0);
});
