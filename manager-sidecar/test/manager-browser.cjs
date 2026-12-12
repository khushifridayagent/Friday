/* UI acceptance: real Chromium against the actual static assets. Private state and API are synthetic.
   Run with node --test test/manager-browser.cjs; requires playwright plus an available Chromium. */
'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..','public'), assetNames=new Set(['index.html','style.css','mark.svg','manager-ui.mjs']);
let browser, server,origin;
before(async()=>{server=http.createServer((req,res)=>{let f=new URL(req.url,'http://localhost').pathname;if(f==='/')f='/index.html';f=f.slice(1);if(!assetNames.has(f)){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':{html:'text/html',mjs:'application/javascript',css:'text/css',svg:'image/svg+xml'}[f.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});fs.createReadStream(path.join(root,f)).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;browser=await chromium.launch({headless:true,...(process.env.FRIDAY_CHROMIUM?{executablePath:process.env.FRIDAY_CHROMIUM}:{}),args:['--disable-dev-shm-usage']});console.log('# Chromium release:',browser.version());});
after(async()=>{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));});
const stamp='2026-12-12T04:00:00.000Z', repo='fictional/desk-proof';
const run=(s,n)=>({status:s,runId:n,headSha:'a'.repeat(40),checkedAt:stamp,observedAt:stamp,reason:'synthetic receipt',url:'https://github.com/'+repo+'/actions/runs/'+n});
const specimen=()=>({id:'paper',repo,branch:'main',workflow:'check.yml',enabled:true,latest:run('pass',42),openIssue:null});
const clone=x=>JSON.parse(JSON.stringify(x));const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const e=(p,id)=>p.locator('#'+id),note=p=>e(p,'notice').innerText(),button=(p,label)=>p.getByRole('button',{name:label,exact:true});
const seen=(f,path,method)=>f.calls.filter(x=>x.path===path&&(!method||x.method===method));
async function fixture(opts={}){
 const ctx=await browser.newContext({viewport:{width:1120,height:820}});const f={auth:true,configured:true,projects:[specimen()],health:{lastScheduledAt:null,periodicityMinutes:15,targets:1},calls:[],external:[],errors:[],fault:{},history:[run('pass',42),run('running',41)],...opts};
 ctx.on('page',p=>p.on('pageerror',err=>f.errors.push(err.message)));
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin){f.external.push(u.origin);return route.abort()}if(!u.pathname.startsWith('/api/'))return route.continue();const path=u.pathname,method=req.method(),body=req.postData()?req.postDataJSON():null;f.calls.push({path,method,body,search:u.search});
 const respond=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 const fault=f.fault[path];if(fault){if(fault.delay)await wait(fault.delay);if(fault.abort)return route.abort();if(fault.status)return respond(fault.body||{error:'unavailable'},fault.status)}
 if(path==='/api/status')return respond({authenticated:f.auth,authConfigured:f.configured});
 if(path==='/api/login'){if(body?.token!=='test-owner-only')return respond({error:'unauthorized'},401);f.auth=true;return respond({authenticated:true})}
 if(path==='/api/logout'){f.auth=false;return respond({authenticated:false})}
 if(!f.auth)return respond({error:'unauthorized'},401);
 if(path==='/api/manager/health')return respond(f.health);
 if(path==='/api/manager/projects'){if(method==='POST'){if(f.projects.some(p=>p.id===body.id))return respond({error:'duplicate'},409);f.projects.push({...body,enabled:true,latest:null,openIssue:null});return respond({added:body.id},201)}return respond({projects:f.projects})}
 const [,id,part]=path.match(/^\/api\/manager\/projects\/([a-z0-9_-]+)\/(control|check|history|goal)$/)||[];const item=f.projects.find(p=>p.id===id);
 if(!item)return respond({error:'not_found'},404);
 if(part==='goal'){item.goal=body.path?{...body,state:'pending'}:null;item.revision++;return respond({ok:true})}
 if(part==='history')return respond({observations:f.history});
 if(part==='control'){item.enabled=body.enabled;return respond({ok:true})}
 if(part==='check')return respond({outcome:'observed'});
 return respond({error:'not_found'},404);
 });
 const p=await ctx.newPage();p.setDefaultTimeout(4000);await p.goto(origin+'/');
 await p.waitForFunction(()=>!document.querySelector('#notice').textContent.includes('Checking workspace access'));
 return {ctx,p,f};
}
function check(group,num,name,fn,opts){test(group+'-'+String(num).padStart(2,'0')+' '+name,async()=>{const o=await fixture(typeof opts==='function'?opts():opts);try{await fn(o);assert.deepEqual(o.f.external,[]);assert.deepEqual(o.f.errors,[])}finally{await o.ctx.close()}})}
async function until(p,re){await p.waitForFunction(s=>new RegExp(s,'i').test(document.querySelector('#notice').textContent),re.source)}
async function setForm(p,{id='different',repo='demo/scope',branch='release',workflow='release.yml'}={}){for(const [name,v] of Object.entries({'project-key':id,repo,branch,workflow}))await e(p,name).fill(v)}
const data=(fn)=>()=>{const a=specimen();fn(a);return {projects:[a]}};
check('ACCESS',1,'locked desk requests only public status',async({p,f})=>{assert.deepEqual(f.calls.map(c=>c.path),['/api/status']);assert.equal(await e(p,'workspace').isVisible(),false);assert.doesNotMatch(await p.locator('body').innerText(),/fictional\/desk-proof/);},{auth:false});
check('ACCESS',2,'unconfigured owner has no sign-in or project data',async({p})=>{assert.match(await note(p),/not configured/);assert.equal(await e(p,'login').isVisible(),false);},{auth:false,configured:false});
check('ACCESS',3,'incorrect token clears input and remains locked',async({p})=>{await e(p,'token').fill('not-the-token');await button(p,'Unlock desk').click();await until(p,/did not unlock/);assert.equal(await e(p,'token').inputValue(),'');assert.equal(await e(p,'workspace').isVisible(),false)},{auth:false});
check('ACCESS',4,'correct token opens the desk only after confirmed session',async({p,f})=>{await e(p,'token').fill('test-owner-only');await e(p,'login').locator('button').click();await until(p,/Private register loaded/);assert.ok(await e(p,'workspace').isVisible());assert.equal(seen(f,'/api/login','POST').length,1);assert.ok(seen(f,'/api/status','GET').length>=2)},{auth:false});
check('ACCESS',5,'explicit lock removes even the hidden private DOM',async({p,f})=>{await button(p,'Lock desk').click();await until(p,/Desk locked/);assert.equal(await e(p,'projects').textContent(),'');assert.equal(await e(p,'clock-status').textContent(),'');assert.equal(f.auth,false)});
check('ACCESS',6,'expired session refuses a manual refresh and scrubs records',async({p,f})=>{f.auth=false;await button(p,'Refresh desk').click();await until(p,/Session ended/);assert.equal(await e(p,'workspace').isVisible(),false);assert.doesNotMatch(await p.locator('body').textContent(),/fictional\/desk-proof/)});
check('ACCESS',7,'failed status is not treated as authorized',async({p,f})=>{assert.ok(await e(p,'retry-access').isVisible());assert.equal(seen(f,'/api/manager/projects').length,0);},{fault:{'/api/status':{status:503}}});
check('ACCESS',8,'logout failure clears UI without claiming server revocation',async({p})=>{await button(p,'Lock desk').click();await until(p,/not confirmed/);assert.equal(await e(p,'projects').textContent(),'');},{fault:{'/api/logout':{status:503}}});
check('ACCESS',9,'no user material or tokens in browser storage',async({p})=>{assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);assert.equal(new URL(p.url()).search,'')});
check('ACCESS',10,'locking another tab clears data in this one',async({p,ctx})=>{const tab=await ctx.newPage();await tab.goto(origin+'/');await until(tab,/Private register loaded/);await button(tab,'Lock desk').click();await until(p,/Desk locked/);assert.equal(await e(p,'projects').textContent(),'')});
check('OBS',1,'passed result has a run receipt rather than declaring project complete',async({p})=>{assert.match(await e(p,'projects').innerText(),/Run passed/);assert.equal(await p.getByRole('link',{name:'Run #42'}).getAttribute('href'),'https://github.com/'+repo+'/actions/runs/42');assert.match(await e(p,'projects').innerText(),/No intervention suggested for this run/)});
check('OBS',2,'failed run and open item show next step distinctly',async({p})=>{const t=await e(p,'projects').innerText();assert.match(t,/Run failed/);assert.match(t,/REVIEW ITEM/i);assert.match(t,/Read the captured result/);assert.match(t,/1 failed among 2 inspected; 2 jobs reported in total/)},data(a=>{a.latest=run('fail',43);a.openIssue={runId:43,url:a.latest.url,openedAt:stamp,nextStep:'Read the captured result',diagnostic:{failedJobs:1,sampledJobs:2,totalJobs:2}}}));
check('OBS',3,'unrecognized state fails closed as unknown',async({p})=>{assert.match(await e(p,'projects').innerText(),/Unknown/);assert.match(await e(p,'projects').innerText(),/fresh evidence/)},data(a=>{a.latest.status='something-new'}));
check('OBS',4,'no runs is not a verified pass or a failure',async({p})=>{assert.match(await e(p,'projects').innerText(),/No runs found/);assert.doesNotMatch(await e(p,'projects').innerText(),/Run passed/)},data(a=>a.latest={status:'no_runs',runId:null,url:null,checkedAt:stamp}));
check('OBS',5,'missing first observation shows a pending baseline',async({p})=>{assert.match(await e(p,'projects').innerText(),/Not checked/);assert.match(await e(p,'projects').innerText(),/No receipt/)},data(a=>a.latest=null));
check('OBS',6,'foreign source links are never navigable',async({p,f})=>{assert.equal(await e(p,'projects').locator('a').count(),0);assert.equal(f.external.length,0)},data(a=>a.latest.url='https://elsewhere.invalid/fictional/page'));
check('OBS',7,'same platform wrong run ID is not trusted',async({p})=>{assert.equal(await e(p,'projects').locator('a').count(),0);assert.match(await e(p,'projects').innerText(),/no verified link/)},data(a=>a.latest.url='https://github.com/'+repo+'/actions/runs/44'));
check('OBS',8,'query or fragment on evidence URL fails closed',async({p})=>{assert.equal(await e(p,'projects').locator('a').count(),0)},data(a=>a.latest.url+='?extra=1'));
check('OBS',9,'open item precedes successful watch in register',async({p})=>{assert.equal(await p.locator('article h3').first().innerText(),'urgent')},()=>{const q=specimen();q.id='urgent';q.latest=run('fail',74);q.openIssue={openedAt:stamp,runId:74,url:q.latest.url};return {projects:[specimen(),q]}});
check('OBS',10,'manual availability is not a scheduler receipt',async({p})=>{assert.match(await e(p,'clock-status').innerText(),/No scheduler wake recorded/);assert.match(await e(p,'clock-status').innerText(),/manual check does not prove recurrence/)});
check('OBS',11,'old scheduler receipt is labeled delayed',async({p})=>assert.match(await e(p,'clock-status').innerText(),/may be delayed/),{health:{lastScheduledAt:'2020-01-01T00:00:00Z',periodicityMinutes:15,lastScheduledOutcome:'complete'}});
check('OBS',12,'missing health does not fabricate recency',async({p})=>{assert.match(await e(p,'clock-status').innerText(),/Schedule state unavailable/);assert.ok(await e(p,'projects').locator('article').count()>0)},{fault:{'/api/manager/health':{status:503}}});
check('OBS',13,'source text rendered as inert literal text',async({p})=>{assert.match(await e(p,'projects').innerText(),/<b>fictional<\/b>/);assert.equal(await e(p,'projects').locator('dd b').count(),0)},data(a=>a.latest.reason='<b>fictional</b>'));
check('CTRL',1,'add explicitly pins repo, branch and workflow',async({p,f})=>{await setForm(p);await button(p,'Add to watchlist').click();await until(p,/scope saved/);assert.deepEqual(seen(f,'/api/manager/projects','POST')[0].body,{id:'different',repo:'demo/scope',branch:'release',workflow:'release.yml'});assert.match(await e(p,'projects').innerText(),/release\.yml/)});
check('CTRL',2,'non-workflow file cannot create a watch',async({p,f})=>{await setForm(p,{workflow:'README.md'});await button(p,'Add to watchlist').click();await until(p,/workflow filename/);assert.equal(seen(f,'/api/manager/projects','POST').length,0)});
check('CTRL',3,'repository URL instead of name rejected before transport',async({p,f})=>{await setForm(p,{repo:'https://github.com/demo/scope'});await button(p,'Add to watchlist').click();await until(p,/owner\/repository/);assert.equal(seen(f,'/api/manager/projects','POST').length,0)});
check('CTRL',4,'pause persists false; manual checks disabled',async({p,f})=>{await button(p,'Pause watch').click();await until(p,/Watch setting saved/);assert.deepEqual(seen(f,'/api/manager/projects/paper/control','POST')[0].body,{enabled:false});assert.ok(await button(p,'Check source').isDisabled());assert.match(await e(p,'projects').innerText(),/paused/)});
check('CTRL',5,'resume is explicit and does not start a check automatically',async({p,f})=>{await button(p,'Resume watch').click();await until(p,/Watch setting saved/);assert.deepEqual(seen(f,'/api/manager/projects/paper/control','POST')[0].body,{enabled:true});assert.equal(seen(f,'/api/manager/projects/paper/check').length,0)},data(a=>a.enabled=false));
check('CTRL',6,'explicit check gets a bounded manual outcome',async({p,f})=>{await button(p,'Check source').click();await until(p,/Manual check response/);assert.deepEqual(seen(f,'/api/manager/projects/paper/check','POST')[0].body,{});assert.match(await note(p),/not a scheduled wake/)});
check('CTRL',7,'ordinary refresh performs no mutations',async({p,f})=>{await button(p,'Refresh desk').click();await p.waitForFunction(()=>!document.querySelector('#refresh').disabled);assert.equal(f.calls.filter(x=>x.method!=='GET').length,0)});
check('CTRL',8,'history retrieval changes no source or state',async({p,f})=>{await button(p,'View receipts').click();await until(p,/history opened/);assert.equal(await p.locator('.history li').count(),2);assert.equal(seen(f,'/api/manager/projects/paper/check').length,0);assert.equal(seen(f,'/api/manager/projects/paper/history','GET').length,1);await button(p,'Hide receipts').click();assert.equal(await p.locator('.history').count(),0)});
check('CTRL',9,'duplicate ID conflict leaves form and original intact',async({p})=>{await setForm(p,{id:'paper'});await button(p,'Add to watchlist').click();await until(p,/conflicts/);assert.equal(await e(p,'project-key').inputValue(),'paper');assert.equal(await p.locator('article').count(),1)});
check('CTRL',10,'held manual source check does not retry or label it a pass',async({p,f})=>{await button(p,'Check source').click();await until(p,/on hold/);assert.equal(seen(f,'/api/manager/projects/paper/check','POST').length,1);assert.doesNotMatch(await note(p),/success|completed/i)},{fault:{'/api/manager/projects/paper/check':{status:429}}});
check('CTRL',11,'invalid project list is unavailable not an empty watchlist',async({p})=>{assert.match(await e(p,'projects').innerText(),/No verified project list/);assert.doesNotMatch(await e(p,'projects').innerText(),/No watched projects/)},{projects:[{id:'bad'}]});
check('CTRL',12,'numeric workflow identifier is accepted',async({p,f})=>{await setForm(p,{workflow:'124098'});await button(p,'Add to watchlist').click();await until(p,/scope saved/);assert.equal(seen(f,'/api/manager/projects','POST')[0].body.workflow,'124098')});
check('VIEW',1,'320px phone has no horizontal scroll',async({p})=>{await p.setViewportSize({width:320,height:700});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))});
check('VIEW',2,'390px phone exposes entire add form',async({p})=>{await p.setViewportSize({width:390,height:844});const r=await e(p,'workflow').boundingBox();assert.ok(r.x>=0&&r.x+r.width<=390);assert.ok(await button(p,'Add to watchlist').isVisible())});
check('VIEW',3,'desktop intake and register never overlap',async({p})=>{const a=await e(p,'projects').boundingBox(),b=await p.locator('aside').boundingBox();assert.ok(a.x+a.width<=b.x)});
check('VIEW',4,'headings retain hierarchy and register landmark',async({p})=>{assert.equal(await p.getByRole('heading',{level:1}).count(),1);assert.equal(await p.getByRole('region',{name:'Private project manager'}).count(),1)});
check('VIEW',5,'text fields have accessible labels',async({p})=>{for(const label of ['Project ID','Public repository','Branch','Workflow filename or numeric ID'])assert.equal(await p.getByRole('textbox',{name:label,exact:true}).count(),1)});
check('VIEW',6,'skip link reaches main from keyboard',async({p})=>{await p.keyboard.press('Tab');assert.equal(await p.locator('a.skip').evaluate(x=>x===document.activeElement),true);await p.keyboard.press('Enter');assert.equal(await e(p,'main').evaluate(x=>x===document.activeElement),true)});
check('VIEW',7,'evidence opens without opener access',async({p})=>{const a=p.getByRole('link',{name:'Run #42'});assert.equal(await a.getAttribute('target'),'_blank');assert.match(await a.getAttribute('rel'),/noopener/);assert.match(await a.getAttribute('rel'),/noreferrer/)});
check('VIEW',8,'receipt toggle retains focus and expansion attribute',async({p})=>{await button(p,'View receipts').click();await until(p,/history opened/);const b=button(p,'Hide receipts');assert.equal(await b.getAttribute('aria-expanded'),'true');assert.equal(await b.evaluate(x=>x===document.activeElement),true)});
check('VIEW',9,'long repo identifiers wrap at narrow width',async({p})=>{await p.setViewportSize({width:320,height:700});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))},data(a=>a.repo='fictional/'+'long'.repeat(24)));
check('VIEW',10,'public-only scope and action boundary are visible',async({p})=>{const s=await p.locator('aside').innerText();assert.match(s,/public GitHub Actions/);assert.match(s,/cannot push code, rerun jobs, or deploy/)});

check('OBS',14,'incomplete job sample distinguishes observed and reported totals',async({p})=>{const t=await e(p,'projects').innerText();assert.match(t,/2 failed among 5 inspected; 25 jobs reported in total/);assert.doesNotMatch(t,/of 25 checked/i)},data(a=>{a.latest=run('fail',43);a.openIssue={openedAt:stamp,runId:43,url:a.latest.url,diagnostic:{failedJobs:2,sampledJobs:5,totalJobs:25}}}));
check('OBS',15,'unknown job total never produces a quantitative evidence claim',async({p})=>assert.doesNotMatch(await e(p,'projects').innerText(),/jobs reported in total|Job evidence/i),data(a=>{a.latest=run('fail',43);a.openIssue={openedAt:stamp,runId:43,url:a.latest.url,diagnostic:{failedJobs:1,sampledJobs:5,totalJobs:null}}}));
check('CTRL',13,'branch reference outside approved shape is rejected locally',async({p,f})=>{await setForm(p,{branch:'main..other'});await button(p,'Add to watchlist').click();await until(p,/workflow filename/);assert.equal(seen(f,'/api/manager/projects','POST').length,0)});
check('goal',1,'pin and remove from narrow screen',async({p,f})=>{
 await p.setViewportSize({width:375,height:810});
 await p.getByText('Add a file check').click();
 await p.getByLabel('Repository file path').fill('out/result.txt');
 await p.getByLabel('Expected SHA-256').fill('A'.repeat(64));
 await button(p,'Save file check').click();
 await p.getByText('out/result.txt · pending').waitFor();
 assert.equal(f.projects[0].goal.digest,'a'.repeat(64));
 await p.getByText('Edit file check').click();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await button(p,'Remove file check').click();
 await p.getByText('Add a file check').waitFor();
 assert.equal(f.projects[0].goal,null);
},{projects:[{...specimen(),revision:1}]});
