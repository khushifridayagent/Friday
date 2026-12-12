import {q,reserve} from '../manager-sidecar/manager/auth.mjs';
import {evidenceGet,normalizeTarget} from '../manager-sidecar/manager/github.mjs';
import {createManagerState} from '../manager-sidecar/manager/state.mjs';
import {verifyFile} from '../manager-sidecar/manager/goals.mjs';

const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
export function eligible(p,scope,at){
 const r=p.latest,g=p.goal;
 if(!scope||!p.enabled||p.openIssue||g?.state!=='mismatch'||r?.status!=='pass'||
    !sha(r.headSha)||r.proof?.revision!==p.revision||r.proof.version!==g.version||
    r.proof.digest!==g.digest||r.proof.path!==g.path||r.proof.state!=='mismatch'||
    !/^[0-9a-f]{64}$/.test(g.digest)||!Number.isFinite(Date.parse(r.checkedAt))||
    Date.parse(r.checkedAt)>at||at-Date.parse(r.checkedAt)>1800000)return false;
 const t=normalizeTarget({id:p.id,repo:p.repo,branch:p.branch,workflow:p.workflow});
 return !!t&&scope.id===p.id&&scope.repo===p.repo&&scope.workflow===p.workflow&&
   scope.branch===p.branch&&scope.digest===g.digest&&scope.path===g.path&&
   /^(?:docs|reports)\/[A-Za-z0-9_-]{1,70}\.(?:txt|md|csv)$/.test(g.path);
}

export async function recover(env,fetchImpl,now=Date.now){
 if(!env.FRIDAY_REPAIR_SCOPE||!/^github_pat_[A-Za-z0-9_]{32,240}$/.test(env.FRIDAY_REPAIR_TOKEN||''))return 'off';
 const scope=JSON.parse(env.FRIDAY_REPAIR_SCOPE),db=env.MANAGER_DB,st=createManagerState(db,{now});
 const current=async()=>(await st.list(true)).projects.find(p=>eligible(p,scope,now()));
 const p=await current();
 if(!p)return 'idle';
 const fold=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 if(('reelbrain,'+(env.MANAGER_EXCLUDED_NAMES||'')).split(',').map(fold).filter(Boolean).some(n=>fold(p.repo).includes(n)))return 'excluded';
 const r=p.latest,g=p.goal;
 const previous=(await st.history(p.id)).observations.find(x=>x.status==='pass'&&sha(x.headSha)&&x.headSha!==r.headSha&&
   x.proof?.state==='matched'&&x.proof.version===g.version&&x.proof.digest===g.digest&&x.proof.path===g.path);
 if(!previous)return 'no_baseline';
 const job=[p.id,g.version,r.headSha].join(':'),branch='friday/restore-'+p.id+'-'+g.version+'-'+r.headSha.slice(0,12);
 const base='https://api.github.com/repos/'+p.repo;
 const existing=await q(db,'SELECT status FROM friday_repairs WHERE job=?',job).first();
 if(existing)return existing.status;
 const at=now(),day=Math.floor(at/86400000);
 if(!await reserve(db,'restore:'+day,(day+1)*86400000,2))return 'budget';
 const unchanged=async()=>{
   const v=await current();
   if(v?.revision!==p.revision||v.latest.headSha!==r.headSha||v.latest.runId!==r.runId)throw Error('stale');
 };
 const call=async(url,init)=>{
   if(!url.startsWith(base+'/')||init.redirect!=='error')throw Error('scope');
   const headers=new Headers(init.headers);
   headers.set('Authorization','Bearer '+env.FRIDAY_REPAIR_TOKEN);
   headers.set('User-Agent','Friday-restorer');
   return fetchImpl(url,{...init,headers});
 };
 const read=path=>evidenceGet(base+path,{fetchImpl:call});
 const getFile=ref=>read('/contents/'+g.path+'?ref='+ref);
 const head=await read('/git/ref/heads/'+p.branch);
 if(head?.object?.sha!==r.headSha||head.ref!=='refs/heads/'+p.branch)return 'branch_changed';
 const old=await getFile(previous.headSha),bad=await getFile(r.headSha);
 const check=(file,obs)=>verifyFile(p,obs,g,{fetchImpl:async()=>Response.json(file)});
 if(!sha(old?.sha)||!sha(bad?.sha)||(await check(old,previous))?.state!=='matched'||
    (await check(bad,r))?.actual!==r.proof.actual)return 'unverified';
 await unchanged();
 const row=await q(db,`INSERT OR IGNORE INTO friday_repairs(job,target,revision,branch,status,updated)
 SELECT ?,?,?,?,'pending',? FROM manager_projects WHERE id=? AND enabled=1 AND rev=? RETURNING job`,
 job,p.id,p.revision,branch,now(),p.id,p.revision).first();
 if(!row)return 'already_reserved';
 const write=async(path,method,body)=>{
   await unchanged();
   const res=await call(base+path,{method,redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),body:JSON.stringify(body)});
   if(!res.ok)throw Error('write_unconfirmed');
   return res.json();
 };
 let status='review_required';
 try{
   const ref=await write('/git/refs','POST',{ref:'refs/heads/'+branch,sha:r.headSha});
   if(ref.ref!=='refs/heads/'+branch||ref.object?.sha!==r.headSha)throw Error('ref_mismatch');
   const change=await write('/contents/'+g.path,'PUT',{message:'Restore verified file for review',content:old.content.replace(/[\r\n]/g,''),sha:bad.sha,branch});
   const id=change.commit?.sha;
   if(!sha(id)||id===r.headSha)throw Error('invalid_commit');
   const result=await verifyFile(p,{...r,headSha:id},g,{fetchImpl:call});
   const final=await read('/git/ref/heads/'+branch);
   if(result?.state==='matched'&&final?.object?.sha===id&&final.ref==='refs/heads/'+branch)status='branch_verified';
 }catch{/* An ambiguous write stays on hold. */}
 await q(db,'UPDATE friday_repairs SET status=?,updated=? WHERE job=?',status,now(),job).run();
 return status;
}
