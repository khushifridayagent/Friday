// Trusted single-owner D1 state; caller must authenticate owner operations before calling.
// Each accepted receipt, incident transition, durable deadline and lease release are one SQLite UPDATE.
import {normalizeTarget} from './github.mjs';
export const MANAGER_LIMITS=Object.freeze({projects:16,claims:4,intervalMs:900000,leaseMs:120000,manualCooldownMs:60000,backoffMaxMs:21600000,history:96,evidenceAgeMs:7*86400000});
const L=MANAGER_LIMITS, idOK=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(v);
const intID=v=>typeof v==='string'&&/^[1-9]\d{0,18}$/.test(v), iso=t=>t==null?null:new Date(t).toISOString();
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
function err(status,code){const e=new Error(code);e.status=status;e.code=code;throw e;}
function stamp(v){const n=typeof v==='number'?v:typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?Date.parse(v):NaN;
 if(!Number.isSafeInteger(n)||n<0||n>253402300799999-L.backoffMaxMs)err(400,'invalid_clock');return n;}
function getJ(v){return v==null?null:JSON.parse(v);}
function project(r){return {id:r.id,repo:r.repo,branch:r.branch,workflow:r.workflow,enabled:!!r.enabled,revision:r.rev,nextDueAt:iso(r.next_due),lastCheckedAt:iso(r.checked_at),
 latest:getJ(r.latest_json),openIssue:getJ(r.issue_json)};}
function unknown(reason){return {status:'unknown',runId:null,workflowId:null,runAttempt:null,headSha:null,observedAt:null,reason,url:null};}
function checkedEvidence(o,r,at){
 if(!plain(o)||!['pass','fail','running','no_runs','unknown'].includes(o.status)||typeof o.reason!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(o.reason))return unknown('invalid_evidence');
 if((o.status==='pass'&&o.reason!=='github_reported_success')||(o.status==='fail'&&!['github_reported_failure','github_reported_timed_out','github_reported_startup_failure'].includes(o.reason))||(o.status==='running'&&o.reason!=='run_in_progress')||(o.status==='no_runs'&&o.reason!=='no_runs_on_pinned_scope'))return unknown('inconsistent_evidence');
 if(o.runId==null){
   if(!['no_runs','unknown'].includes(o.status)||[o.workflowId,o.runAttempt,o.headSha,o.observedAt,o.url].some(x=>x!=null))return unknown('invalid_evidence');
   return {...unknown(o.reason),status:o.status};
 }
 if(o.status==='no_runs'||!intID(o.runId)||!intID(o.workflowId)||!Number.isSafeInteger(o.runAttempt)||o.runAttempt<1||o.runAttempt>10000||
   typeof o.headSha!=='string'||!/^[a-f0-9]{40}$/.test(o.headSha)||typeof o.observedAt!=='string'||
   !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(o.observedAt)||!Number.isFinite(Date.parse(o.observedAt))||
   o.url!=='https://github.com/'+r.repo+'/actions/runs/'+o.runId)return unknown('invalid_evidence');
 if((intID(r.workflow)&&r.workflow!==o.workflowId)||(r.workflow_id!=null&&r.workflow_id!==o.workflowId))return unknown('workflow_identity_changed');
 const time=Date.parse(o.observedAt);
 if(time>at+120000 || at-time>L.evidenceAgeMs)return unknown(time>at?'future_run_evidence':'old_run_evidence');
 const high=getJ(r.high_json);
 if(high){
   const oldTime=Date.parse(high.observedAt);
   if(o.runId===high.runId){
     if(time!==oldTime||o.headSha!==high.headSha)return unknown('inconsistent_run_identity');
     if(o.runAttempt<high.runAttempt)return unknown('stale_run_attempt');
     if(o.runAttempt===high.runAttempt&&['pass','fail'].includes(high.status)&&o.status!==high.status)
       return unknown(o.status==='running'?'stale_run_evidence':'conflicting_terminal_evidence');
   }else if(time<oldTime || BigInt(o.runId)<=BigInt(high.runId))return unknown('stale_run_evidence');
 }
 return {status:o.status,runId:o.runId,workflowId:o.workflowId,runAttempt:o.runAttempt,headSha:o.headSha,observedAt:iso(time),reason:o.reason,url:o.url};
}
const rejected=(c)=>({recorded:false,duplicate:false,stale:true,project:typeof c?.id==='string'?c.id:null,status:'unknown',issueTransition:'none'});
function suggestion(ev,open){if(open)return 'Inspect the failed run and verify a newer successful run of this pinned workflow before resolving.';
 return ({pass:'No incident to open from this workflow run. Continue scheduled observation.',running:'Wait for the workflow to finish; a running check is not a passing result.',no_runs:'No runs found on this pinned scope. Confirm the intended branch and workflow.',unknown:'Evidence is incomplete. Keep the previous conclusion open and recheck later.'})[ev.status]||'Inspect the recorded evidence.';}
const fingerprint=e=>JSON.stringify([e.status,e.reason,e.runId,e.workflowId,e.runAttempt,e.headSha,e.proof]);
export function createManagerState(db,{now=Date.now,random=()=>crypto.randomUUID()}={}){
 if(!db?.prepare)err(503,'manager_storage_unavailable');
 const st=(q,...args)=>args.length?db.prepare(q).bind(...args):db.prepare(q);
 const row=id=>st('SELECT * FROM manager_projects WHERE id=?',id).first();
 const get=async(id)=>{if(!idOK(id))err(400,'invalid_project_id');const r=await row(id);if(!r)err(404,'manager_project_not_found');return r;};
 const fence='id=? AND repo=? AND branch=? AND workflow=? AND enabled=1 AND rev=? AND lease=? AND lease_at<=? AND lease_until>?';
 function scope(c,at){return plain(c)&&idOK(c.id)&&typeof c.lease==='string'&&typeof c.repo==='string'&&typeof c.branch==='string'&&typeof c.workflow==='string'&&Number.isSafeInteger(c.revision)?[c.id,c.repo,c.branch,c.workflow,c.revision,c.lease,at,at]:null;}
 return {
   async list(withGoals=false){
     const sql=withGoals
       ? 'SELECT p.*,g.version,g.path,g.digest FROM manager_projects p LEFT JOIN manager_goals g ON g.target=p.id ORDER BY p.id LIMIT 17'
       : 'SELECT * FROM manager_projects ORDER BY id LIMIT 17';
     const rows=(await st(sql).all()).results;
     if(!Array.isArray(rows)||rows.length>L.projects)err(503,'invalid_manager_registry');
     return {projects:rows.map(r=>{
       const p=project(r);
       if(!r.path)return p;
       const {version,path,digest}=r,proof=p.latest?.proof;
       const current=!p.openIssue&&p.latest?.status==='pass'&&proof?.revision===p.revision&&
         proof.version===version&&proof.path===path&&proof.digest===digest;
       p.goal={version,path,digest,state:!p.enabled?'paused':current?proof.state:'pending'};
       return p;
     })};
   },
   async save(raw){if(!plain(raw))err(400,'invalid_target');const t=normalizeTarget({...raw,branch:raw.branch===undefined?'main':raw.branch});if(!t)err(400,'invalid_target');
     const at=stamp(now());const r=await st('INSERT INTO manager_projects(id,repo,branch,workflow,enabled,next_due) SELECT ?,?,?,?,1,? WHERE (SELECT COUNT(*) FROM manager_projects)<? ON CONFLICT DO NOTHING RETURNING *',t.id,t.repo,t.branch,t.workflow,at,L.projects).first();
     if(r)return project(r);const old=await row(t.id);if(old&&old.repo===t.repo&&old.branch===t.branch&&old.workflow===t.workflow)return project(old);
     if(old)err(409,'manager_project_conflict');
     if(await st('SELECT id FROM manager_projects WHERE repo=? AND branch=? AND workflow=?',t.repo,t.branch,t.workflow).first())err(409,'scope_already_watched');
     err(409,'manager_project_limit');},
   async setEnabled(id,enabled){if(typeof enabled!=='boolean')err(400,'invalid_enabled');await get(id);const at=stamp(now());
     const r=await st('UPDATE manager_projects SET enabled=?,rev=rev+1,lease=NULL,lease_at=NULL,lease_until=NULL,next_due=CASE WHEN ?=1 AND failures=0 THEN ? ELSE next_due END WHERE id=? AND enabled<>? RETURNING *',+enabled,+enabled,at,id,+enabled).first();return project(r||await get(id));},
   async claimDue({at:time=now(),limit=L.claims,forceId}={}){const at=stamp(time);if(!Number.isInteger(limit)||limit<1||limit>L.claims)err(400,'invalid_claim_limit');if(forceId!=null&&!idOK(forceId))err(400,'invalid_project_id');
     const seed=random();if(typeof seed!=='string'||seed.length<1||seed.length>96)err(503,'lease_generation_failed');
     const due=forceId!=null?'id=? AND (next_due<=? OR failures=0)':'next_due<=?';
     const args=forceId!=null?[forceId,at]:[at];
     const rows=(await st("UPDATE manager_projects SET lease=?||':'||id||':'||(lease_seq+1),lease_seq=lease_seq+1,lease_at=?,lease_until=?,last_attempt=?,next_due=? WHERE id IN (SELECT id FROM manager_projects WHERE enabled=1 AND (lease IS NULL OR lease_until<=?) AND (last_attempt IS NULL OR last_attempt<=?) AND "+due+' ORDER BY next_due,COALESCE(last_attempt,-1),id LIMIT ?) RETURNING id,repo,branch,workflow,rev,lease,lease_until',seed,at,at+L.leaseMs,at,at+L.leaseMs,at,at-L.manualCooldownMs,...args,limit).all()).results;
     if(!Array.isArray(rows))err(503,'invalid_manager_registry');return rows.map(r=>({id:r.id,repo:r.repo,branch:r.branch,workflow:r.workflow,revision:r.rev,lease:r.lease,leaseUntil:iso(r.lease_until)}));},
   async isCurrentClaim(claim,time=now()){const at=stamp(time),args=scope(claim,at);return args?!!await st('SELECT id FROM manager_projects WHERE '+fence,...args).first():false;},
   async record(claim,observation,time=now(),proof=null){const at=stamp(time),args=scope(claim,at);if(!args)return rejected(claim);const r=await st('SELECT * FROM manager_projects WHERE '+fence,...args).first();if(!r)return rejected(claim);
     const ev=checkedEvidence(observation,r,at),high=getJ(r.high_json),hist=getJ(r.history_json);
     if(!Array.isArray(hist)||hist.length>L.history)err(503,'invalid_manager_history');
     let issue=getJ(r.issue_json),issueTransition='none';
     if(ev.status==='fail'){
       if(!issue){issue={runId:ev.runId,workflowId:ev.workflowId,headSha:ev.headSha,observedAt:ev.observedAt,url:ev.url,reason:ev.reason,openedAt:iso(at),latestFailureRunId:ev.runId,latestFailureAt:ev.observedAt,latestFailureAttempt:ev.runAttempt};issueTransition='opened';}
       else if(ev.workflowId===issue.workflowId&&BigInt(ev.runId)>=BigInt(issue.latestFailureRunId))issue={...issue,latestFailureRunId:ev.runId,latestFailureAt:ev.observedAt,latestFailureAttempt:ev.runAttempt};
     }else if(ev.status==='pass'&&issue&&ev.workflowId===issue.workflowId&&BigInt(ev.runId)>BigInt(issue.latestFailureRunId)&&Date.parse(ev.observedAt)>Date.parse(issue.latestFailureAt)){issue=null;issueTransition='closed';}
     const receipt={...ev,...(ev.status==="pass"&&proof?{proof}:{}),checkedAt:iso(at),issueTransition,nextAction:suggestion(ev,issue)},key=fingerprint(ev);
     const duplicate=hist.some(x=>fingerprint(x)===key);if(!duplicate)hist.unshift(receipt);if(hist.length>L.history)hist.length=L.history;
     const failures=ev.status==='unknown'?Math.min(6,r.failures+1):0,next=at+Math.min(L.backoffMaxMs,L.intervalMs*2**failures);
     const highNext=ev.runId==null?high:ev;
     const x=await st('UPDATE manager_projects SET lease=NULL,lease_at=NULL,lease_until=NULL,next_due=?,checked_at=?,failures=?,workflow_id=COALESCE(workflow_id,?),high_json=?,latest_json=?,issue_json=?,history_json=? WHERE '+fence+' RETURNING id',next,at,failures,ev.workflowId,highNext?JSON.stringify(highNext):null,JSON.stringify(receipt),issue?JSON.stringify(issue):null,JSON.stringify(hist),...args).first();
     return x?{recorded:true,duplicate,stale:false,project:r.id,status:ev.status,issueTransition}:rejected(claim);},
   async history(id){const r=await get(id),h=getJ(r.history_json);if(!Array.isArray(h)||h.length>L.history)err(503,'invalid_manager_history');return {observations:h};}
 };
}
