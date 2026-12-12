import {setGoal,verifyFile} from './goals.mjs';
import {createManagerState} from './state.mjs';
import {normalizeTarget,observeGitHub,corroborateSuccess,diagnoseFailure,holdUncorroborated} from './github.mjs';
import {Fault,err,q,body,json,guard,login,logout,ownerConfigured,reserve,session} from './auth.mjs';
const HOUR=3600000,MIN=60000,DAY=24*HOUR;
const iso=n=>Number.isFinite(n)?new Date(n).toISOString():null;
const nullish=(x)=>x===null||x===undefined;
const nameFold=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function scopeAllowed(env,repo){
 const protectedNames=String(env.MANAGER_EXCLUDED_NAMES??'').split(',').map(nameFold).filter(Boolean);
 if(protectedNames.length>16||protectedNames.some(x=>x.length<3||x.length>80))return false;
 const target=nameFold(repo);
 return !protectedNames.some(name=>target.includes(name));
}
const issueSteps={
 confirmed_fail:'Open the exact Actions run and inspect the failed job. Keep this incident open until a later successful run from this same pinned workflow is independently checked.',
 uncertain:'Check GitHub visibility or the pinned workflow and branch. Missing or restricted evidence is not a recovery.',
};
function safeReason(e){return e instanceof Fault?e.code:typeof e?.code==='string'&&/^[a-z_]{2,50}$/.test(e.code)?e.code:'unavailable';}
export function createRuntime({fetchImpl=fetch,now=Date.now,stateFactory=createManagerState,authenticate=session}={}){
 const state=env=>stateFactory(env.MANAGER_DB,{now});
 const boundedFetch=env=>async(url,init)=>{
   const at=now(), window=Math.floor(at/HOUR);
   if(!await reserve(env.MANAGER_DB,'github:'+window,(window+1)*HOUR,48))return new Response(null,{status:429});
   return fetchImpl(url,init);
 };
 async function publicRead(env,st,claim,at){
   if(!await st.isCurrentClaim(claim,now()))return {outcome:'paused_or_lease_expired'};
   if(!scopeAllowed(env,claim.repo)){
     const held=await st.record(claim,{status:'unknown',reason:'outside_owner_policy'},now());
     return {outcome:held.stale?'paused_or_lease_expired':'unknown',record:held};
   }
   const wrapped={fetchImpl:boundedFetch(env),now};
   let obs=await observeGitHub(claim,wrapped);
   if(obs.status==='pass'){
     if(!await st.isCurrentClaim(claim,now()))return {outcome:'paused_or_lease_expired'};
     if(!await corroborateSuccess(claim,obs,wrapped))obs=holdUncorroborated(obs);
   }
   const db=env.MANAGER_DB;
   let diagnostic=null;
   if(obs.status==='fail'&&obs.runId&&obs.runAttempt){
     const known=await q(db,'SELECT payload FROM manager_followups WHERE target_id=? AND run_id=? AND attempt=?',claim.id,obs.runId,obs.runAttempt).first();
     if(!known&&await st.isCurrentClaim(claim,now()))diagnostic=await diagnoseFailure(claim,obs,wrapped);
   }
   let proof=null;
   if(obs.status==='pass'){
     const goal=await q(db,'SELECT * FROM manager_goals WHERE target=?',claim.id).first();
     if(goal?.path&&await st.isCurrentClaim(claim,now()))proof=await verifyFile(claim,obs,goal,wrapped);
   }
   const result=await st.record(claim,obs,now(),proof);
   if(result.recorded&&result.status==='fail'&&diagnostic&&['sampled_job_metadata','job_metadata'].includes(diagnostic.code))await q(db,
     "INSERT OR IGNORE INTO manager_followups (target_id,run_id,attempt,payload,checked_ms) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM manager_projects WHERE id=? AND enabled=1 AND rev=? AND json_extract(latest_json,'$.runId')=? AND json_extract(latest_json,'$.runAttempt')=?)",
     claim.id,obs.runId,obs.runAttempt,JSON.stringify(diagnostic),now(),claim.id,claim.revision,obs.runId,obs.runAttempt).run();
   return {outcome:result.stale?'paused_or_lease_expired':result.duplicate?'unchanged':result.recorded?result.status:'held',record:result};
 }
 async function list(env,st){
   const out=await st.list(true);
   return {projects:await Promise.all(out.projects.map(async p=>{
     const issue=p.openIssue;
     if(!issue)return p;
     const row=await q(env.MANAGER_DB,'SELECT payload FROM manager_followups WHERE target_id=? AND run_id=? AND attempt=? LIMIT 1',p.id,issue.latestFailureRunId||issue.runId,issue.latestFailureAttempt).first();
     return {...p,openIssue:{...issue,nextStep:p.latest?.status==='unknown'?issueSteps.uncertain:issueSteps.confirmed_fail,diagnostic:row?JSON.parse(row.payload):null}};
   }))};
 }
 async function scheduled(controller,env){
   const db=env.MANAGER_DB,at=now(),when=controller?.scheduledTime,canary=env.MANAGER_CANARY==='single';
   const period=canary?MIN:15*MIN,expected=canary?'* * * * *':'*/15 * * * *';
   if(!db?.prepare||controller?.cron!==expected||!Number.isSafeInteger(when)||when%period!==0||when>at+MIN||when<at-25*MIN)return {outcome:'clock_rejected'};
   if(!ownerConfigured(env))return {outcome:'workspace_not_configured'};
   let accepted;
   if(canary)accepted=await q(db,"INSERT OR IGNORE INTO manager_ticks (scheduled_ms,started_ms,outcome) SELECT ?,?,'running' WHERE NOT EXISTS(SELECT 1 FROM manager_ticks) RETURNING scheduled_ms",when,at).first();
   else accepted=await q(db,"INSERT OR IGNORE INTO manager_ticks (scheduled_ms,started_ms,outcome) VALUES (?,?,'running') RETURNING scheduled_ms",when,at).first();
   if(!accepted)return {outcome:'duplicate'};
   let counts={claimed:0,pass:0,fail:0,running:0,no_runs:0,unknown:0,unchanged:0,held:0,errors:0};
   try{
     await q(db,"UPDATE manager_ticks SET outcome='abandoned' WHERE finished_ms IS NULL AND scheduled_ms<? AND started_ms<?",when,at-3*MIN).run();
     await q(db,'DELETE FROM manager_ticks WHERE scheduled_ms<?',at-14*DAY).run();
     await q(db,'DELETE FROM manager_budget WHERE expires<=?',at).run();
     await q(db,'DELETE FROM manager_followups WHERE checked_ms<?',at-60*DAY).run();
     const st=state(env), claims=await st.claimDue({at,limit:2});
     counts.claimed=claims.length;
     for(const c of claims){
       try {const r=await publicRead(env,st,c,at);if(Object.hasOwn(counts,r.outcome))counts[r.outcome]++;else counts.held++;}
       catch {counts.errors++;}
     }
   }catch {counts.errors++;}
   const outcome=counts.errors?'degraded':'complete';
   await q(db,'UPDATE manager_ticks SET finished_ms=?,outcome=?,counts=? WHERE scheduled_ms=?',now(),outcome,JSON.stringify(counts),when).run();
   return {outcome,counts};
 }
 async function handler(req,env={}){
   try{
     const u=new URL(req.url), p=u.pathname,m=req.method,at=now();
     const item=p.match(/^\/api\/manager\/projects\/([a-z0-9][a-z0-9-]{0,47})\/(control|check|history|goal)$/);
     const methods={'/api/status':['GET'],'/api/login':['POST'],'/api/logout':['POST'],'/api/manager/projects':['GET','POST'],'/api/manager/health':['GET']};
     const allowed=Object.hasOwn(methods,p)?methods[p]:item?[item[2]==='history'?'GET':'POST']:[];
     if(!allowed.length)err(404,'not_found');if(!allowed.includes(m))err(405,'method_not_allowed');
     guard(req,u);
     const configured=ownerConfigured(env);
     if(p==='/api/status')return json({authenticated:!!(configured&&await authenticate(req,env,at)),authConfigured:configured});
     if(!configured)err(503,'workspace_not_configured');
     if(p==='/api/login')return await login(req,env,at);
     const s=await authenticate(req,env,at);
     if(!s)err(401,'unauthorized');
     const db=env.MANAGER_DB, st=state(env);
     if(p==='/api/logout')return await logout(db,s);
     if(p==='/api/manager/health'){
       const [latest,{projects}]=await Promise.all([q(db,'SELECT scheduled_ms,finished_ms,outcome,counts FROM manager_ticks ORDER BY scheduled_ms DESC LIMIT 1').first(),st.list()]);
       return json({lastScheduledAt:iso(latest?.scheduled_ms),lastFinishedAt:iso(latest?.finished_ms),lastScheduledOutcome:latest?.outcome||null,
         periodicityMinutes:15,targets:projects.filter(p=>p.enabled).length,
         due:projects.filter(p=>p.enabled&&!nullish(p.nextDueAt)&&(typeof p.nextDueAt==='number'?p.nextDueAt:Date.parse(p.nextDueAt))<=at).length,
         counts:latest?.counts?JSON.parse(latest.counts):null});
     }
     if(!item){
       if(m==='GET')return json(await list(env,st));
       const config=normalizeTarget(await body(req,['id','repo','branch','workflow']));
       if(!config||!scopeAllowed(env,config.repo))err(400,'invalid_target');
       const saved=await st.save(config);
       return json({project:saved},201);
     }
     const id=item[1],act=item[2];
     if(act==='goal'){
       const input=await body(req,['version','path','digest']);
       return json(await setGoal(db,id,input,at));
     }
     if(act==='history')return json(await st.history(id));
     if(act==='control'){
       const b=await body(req,['enabled']);if(typeof b.enabled!=='boolean')err(400,'invalid_enabled');
       return json({project:await st.setEnabled(id,b.enabled)});
     }
     await body(req,[]);
     const window=Math.floor(at/(15*MIN));
     if(!await reserve(db,'manual:'+window,(window+1)*15*MIN,8))err(429,'check_budget');
     const claims=await st.claimDue({at,limit:1,forceId:id});
     if(!claims.length)return json({outcome:'no_claim',project:(await list(env,st)).projects.find(p=>p.id===id)??null});
     const result=await publicRead(env,st,claims[0],at);
     return json({...result,project:(await list(env,st)).projects.find(p=>p.id===id)??null});
   }catch(e){if(e instanceof Fault)return json({error:e.code},e.status);
     if(Number.isInteger(e?.status)&&e.status>=400&&e.status<500)return json({error:safeReason(e)},e.status);
     return json({error:'storage_unavailable'},503);}
 }
 return {handler,scheduled};
}
