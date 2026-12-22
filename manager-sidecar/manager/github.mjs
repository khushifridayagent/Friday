const ID=/^[1-9][0-9]{0,18}$/;
const REPO=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/;
const WF=/^(?:[1-9][0-9]{0,18}|[A-Za-z0-9_][A-Za-z0-9_.-]{0,73}\.ya?ml)$/;
const BRANCH=/^[A-Za-z0-9][A-Za-z0-9/_.-]{0,119}$/;
const active=new Set(['queued','requested','waiting','pending','in_progress']);
const red=new Set(['failure','timed_out','startup_failure']);
export function normalizeTarget(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['id','repo','branch','workflow'].includes(k)))return null;
 const {id,repo,branch,workflow}=raw;
 if(typeof id!=='string'||!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id)||
    typeof repo!=='string'||!REPO.test(repo)||repo.split('/').some(x=>x==='.'||x==='..')||
    typeof branch!=='string'||!BRANCH.test(branch)||branch.endsWith('/')||branch.endsWith('.')||branch.includes('..')||branch.includes('//')||branch.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'))||
    typeof workflow!=='string'||!WF.test(workflow)||workflow.includes('..'))return null;
 return {id,repo:repo.toLowerCase(),branch,workflow};
}
const held=(reason,status='unknown')=>({status,runId:null,workflowId:null,runAttempt:null,headSha:null,observedAt:null,reason,url:null});
function digit(v){ if(typeof v==='number'&&!Number.isSafeInteger(v))return null;const s=String(v);return ID.test(s)?s:null; }
function iso(s){return typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));}
async function jsonBounded(response) {
 if(!response.body||+(response.headers.get('content-length')||0)>600000)throw Error('too_large');
 const reader=response.body.getReader();let n=0;const parts=[];
 try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>600000){await reader.cancel().catch(()=>{});throw Error('too_large');}parts.push(x.value);}}finally{reader.releaseLock();}
 const buf=new Uint8Array(n);let p=0;for(const part of parts){buf.set(part,p);p+=part.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));
}
export async function observeGitHub(raw,{fetchImpl=fetch,now=Date.now,timeoutMs=10_000,token}={}){
 const headers=requestHeaders(token);
 if(!headers)return held('github_auth_invalid');
 const checked=normalizeTarget({id:raw?.id,repo:raw?.repo,branch:raw?.branch,workflow:raw?.workflow});
 if(!checked)return held('scope_invalid');
 const {repo,branch,workflow}=checked;
 const [owner,name]=repo.split('/');
 const url=new URL('https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(name)+'/actions/workflows/'+encodeURIComponent(workflow)+'/runs');
 url.searchParams.set('branch',branch);url.searchParams.set('per_page','5');
 const controller=new AbortController();
 const t=setTimeout(()=>controller.abort(),timeoutMs);
 try{
   const r=await fetchImpl(url.href,{method:'GET',redirect:'error',signal:controller.signal,headers});
   if(!r.ok){await r.body?.cancel().catch(()=>{});if(r.status===429||r.status===403)return held('github_quota_or_access');if(r.status===404)return held('repo_or_workflow_not_visible');return held('github_unavailable');}
   if(!/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(r.headers.get('content-type')||''))return held('unexpected_provider_type');
   let data;
   try{data=await jsonBounded(r);}catch{return held(controller.signal.aborted?'github_timeout':'invalid_provider_payload');}
   if(!data||!Array.isArray(data.workflow_runs)||data.workflow_runs.length>5||!Number.isSafeInteger(data.total_count)||data.total_count<data.workflow_runs.length)return held('invalid_provider_payload');
   if(!data.workflow_runs.length)return data.total_count===0?held('no_runs_on_pinned_scope','no_runs'):held('incomplete_provider_response');
   // Do not skip an invalid/foreign newer record and silently promote an older green one.
   const list=[];
   for(const row of data.workflow_runs){
    if(row?.event==='pull_request'&&row.head_branch===branch&&typeof row.head_repository?.full_name==='string'&&REPO.test(row.head_repository.full_name)&&row.head_repository.full_name.toLowerCase()!==repo)continue;
    if(!row||row.head_branch!==branch||typeof row.head_repository?.full_name!=='string'||row.head_repository.full_name.toLowerCase()!==repo||
       !digit(row.id)||!digit(row.workflow_id)||!Number.isInteger(row.run_attempt)||row.run_attempt<1||row.run_attempt>10000||
       !/^[a-f0-9]{40}$/.test(typeof row.head_sha==='string'?row.head_sha:'')||!iso(row.created_at)||Date.parse(row.created_at)>now()+120000||
       (ID.test(workflow)&&digit(row.workflow_id)!==workflow)||
       (!ID.test(workflow)&&typeof row.path==='string'&&row.path.split('@')[0]!=='.github/workflows/'+workflow))return held('run_evidence_outside_scope');
    list.push(row);
   }
   if(!list.length)return held('no_same_repository_run_in_sample');
   list.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||((BigInt(b.id)>BigInt(a.id))?1:(BigInt(b.id)<BigInt(a.id)?-1:b.run_attempt-a.run_attempt)));
   const row=list[0], runId=digit(row.id);
   if(list.some(x=>digit(x.workflow_id)!==digit(row.workflow_id)))return held('multiple_workflow_ids');
   const ev={runId,workflowId:digit(row.workflow_id),runAttempt:row.run_attempt,headSha:row.head_sha,observedAt:new Date(row.created_at).toISOString(),url:'https://github.com/'+repo+'/actions/runs/'+runId};
   if(active.has(row.status)&&row.conclusion==null)return {...ev,status:'running',reason:'run_in_progress'};
   if(row.status==='completed'&&row.conclusion==='success')return {...ev,status:'pass',reason:'github_reported_success'};
   if(row.status==='completed'&&red.has(row.conclusion))return {...ev,status:'fail',reason:'github_reported_'+row.conclusion};
   return {...ev,status:'unknown',reason:'not_conclusive'};
 }catch{return held(controller.signal.aborted?'github_timeout':'github_transport_error');}
 finally{clearTimeout(t);}
}
const gitHeaders={'accept':'application/vnd.github+json','x-github-api-version':'2022-11-28','user-agent':'Friday-Project-Manager/0.1'};
const tokenPattern=/^[A-Za-z0-9_]{20,512}$/;
function requestHeaders(token){
 if(token===undefined||token===null||token==='')return gitHeaders;
 if(typeof token!=='string'||!tokenPattern.test(token))return null;
 return {...gitHeaders,authorization:'Bearer '+token};
}
async function evidenceGet(url,{fetchImpl=fetch,timeoutMs=10_000,token}={}){
 const headers=requestHeaders(token);if(!headers)return null;
 const controller=new AbortController(); const t=setTimeout(()=>controller.abort(),timeoutMs);
 try{const r=await fetchImpl(url,{method:'GET',headers,redirect:'error',signal:controller.signal});
 if(!r.ok||!/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(r.headers.get('content-type')||'')){await r.body?.cancel().catch(()=>{});return null;}
 return await jsonBounded(r);}catch{return null;}finally{clearTimeout(t);}
}
export async function corroborateSuccess(project,e,options={}){
 if(e.status!=='pass'||!digit(e.runId)||!Number.isInteger(e.runAttempt))return false;
 const base='https://api.github.com/repos/'+project.repo+'/actions/runs/'+e.runId;
 const row=await evidenceGet(base+'/attempts/'+e.runAttempt,options);
 return !!row&&digit(row.id)===e.runId&&digit(row.workflow_id)===e.workflowId&&row.run_attempt===e.runAttempt&&row.status==='completed'&&row.conclusion==='success'&&row.head_branch===project.branch&&row.head_sha===e.headSha&&row.head_repository?.full_name?.toLowerCase?.()===project.repo&&iso(row.created_at)&&new Date(row.created_at).toISOString()===e.observedAt;
}
export async function diagnoseFailure(project,e,options={}){
 if(e.status!=='fail'||!digit(e.runId)||!Number.isInteger(e.runAttempt))return null;
 const base='https://api.github.com/repos/'+project.repo+'/actions/runs/'+e.runId+'/attempts/'+e.runAttempt+'/jobs?per_page=5';
 const payload=await evidenceGet(base,options);
 if(!payload||!Number.isSafeInteger(payload.total_count)||payload.total_count<0||!Array.isArray(payload.jobs)||payload.jobs.length>5||payload.jobs.length>payload.total_count)return {code:'job_evidence_unavailable',failedJobs:null,totalJobs:null};
 if(payload.jobs.some(j=>!j||digit(j.run_id)!==e.runId||j.head_sha!==e.headSha))return {code:'job_scope_mismatch',failedJobs:null,totalJobs:null};
 const failed=payload.jobs.filter(j=>j.status==='completed'&&red.has(j.conclusion)).length;
 return {code:payload.jobs.length<payload.total_count?'sampled_job_metadata':'job_metadata',failedJobs:failed,totalJobs:payload.total_count,sampledJobs:payload.jobs.length};
}
export const holdUncorroborated=e=>({...e,status:'unknown',reason:'success_could_not_be_corroborated'});
