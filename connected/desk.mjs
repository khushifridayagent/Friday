import {baseModel,routing,evaluate,quarantine} from './evolution.mjs';
import {recover} from './repair.mjs';
import {createApi,session} from '../server/core.mjs';
import {createSurface} from '../server/surface.mjs';
import {createRuntime} from '../manager-sidecar/manager/runtime.mjs';
import {createSurface as managerSurface} from '../manager-sidecar/manager/surface.mjs';

export function githubReader(env,fetchImpl){
 const allowed=new Set(String(env.FRIDAY_PRIVATE_REPOS||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean));
 return async(url,init)=>{
   const u=new URL(url);
   const match=u.pathname.match(/^\/repos\/([a-z0-9-]+\/[a-z0-9_.-]+)\/(?:actions|contents)\//i);
   if(u.origin!=='https://api.github.com'||u.username||u.password||!match||init.method!=='GET'||init.redirect!=='error')throw Error('invalid read');
   const headers=new Headers(init.headers);
   headers.delete('authorization');
   if(allowed.has(match[1].toLowerCase())){
     if(!/^github_pat_[a-zA-Z0-9_]{32,240}$/.test(env.FRIDAY_GITHUB_READ_TOKEN||''))return new Response(null,{status:403});
     headers.set('authorization','Bearer '+env.FRIDAY_GITHUB_READ_TOKEN);
   }
   return fetchImpl(url,{...init,headers});
 };
}

export function brief(projects,at){
 return projects.map(p=>{
   const r=p.latest,age=at-Date.parse(r?.checkedAt);
   let priority=4,action='No intervention suggested for this observation.';
   if(!p.enabled){priority=5;action='Paused. Review the scope before resuming.'}
   else if(p.openIssue||r?.status==='fail'){priority=0;action='Inspect failed jobs and verify a later run before closing.'}
   else if(p.goal?.state==='mismatch'){priority=1;action='Compare the file against the approved bytes.'}
   else if(!r||!Number.isFinite(age)||age<0||age>3*3600000||['unknown','no_runs'].includes(r.status)){
     priority=2;action='Obtain fresh evidence. Check permissions, quota and schedule.';
   }else if(p.goal&&p.goal.state!=='matched'){priority=2;action='File verification is incomplete. Check the path and response size.'}
   else if(r.status==='running'){priority=3;action='Wait for the run to finish.'}
   return {id:p.id,priority,action,workflow:p.workflow,branch:p.branch,run:r?.runId||null,
     status:r?.status||'unobserved',checked:r?.checkedAt||null,file:p.goal?.state||null,
     incident:p.openIssue?.latestFailureRunId||p.openIssue?.runId||null};
 }).sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id));
}

export function connected(chat,manager,{fetchImpl=fetch,now=Date.now}={}){
 const api=createApi({fetchImpl,now});
 const runtime=env=>createRuntime({fetchImpl:githubReader(env,fetchImpl),now,authenticate:session});
 const bind=env=>({...env,CONNECTED:true,MANAGER_DB:env.FRIDAY_DB,MANAGER_EXCLUDED_NAMES:env.MANAGER_EXCLUDED_NAMES||'reelbrain'});
 const router=async(req,env)=>{
   const path=new URL(req.url).pathname;
   if(!path.startsWith('/api/manager/')){
     if(['/api/status','/api/chat','/api/suggestions'].includes(path)){
       const route=await routing(env,now());
       env.edgeModel=route.model;
       if(route.model!==baseModel)env.rollback=()=>quarantine(env,'runtime_error');
     }
     return api(req,env);
   }
   const rt=runtime(env);
   if(path!=='/api/manager/brief')return rt.handler(req,env);
   if(req.method!=='GET'||new URL(req.url).search)return Response.json({error:'invalid_request'},{status:400});
   const res=await rt.handler(new Request(new URL('/api/manager/projects',req.url),{headers:req.headers}),env);
   if(!res.ok)return res;
   const items=brief((await res.json()).projects,now());
   if(env.FRIDAY_REPAIR_SCOPE){
     for(const item of items){
       const last=await env.FRIDAY_DB.prepare('SELECT branch,status,updated FROM friday_repairs WHERE target=? ORDER BY updated DESC LIMIT 1').bind(item.id).first();
       if(last)item.action+=' Last recovery '+new Date(last.updated).toISOString()+' · '+last.status+' · '+last.branch;
     }
   }
   return Response.json({items,trial:await routing(env,now())});
 };
 const home=createSurface(router,chat),desk=managerSurface(router,manager);
 return {
   fetch(req,env){
     const path=new URL(req.url).pathname;
     return (['/manager','/manager-ui.mjs','/manager.css','/manager.svg'].includes(path)?desk:home)(req,bind(env));
   },
   async scheduled(event,env){
     const config=bind(env),result=await runtime(config).scheduled(event,config);
     if(result.outcome==='complete'&&config.FRIDAY_REPAIR_SCOPE){
       try{result.recovery=await recover(config,fetchImpl,now)}catch{result.recovery='held'}
     }
     if(event?.cron==='*/15 * * * *'&&Number.isSafeInteger(event.scheduledTime)&&result.outcome!=='clock_rejected'){
       const slot=event.scheduledTime;
       await config.FRIDAY_DB.prepare('INSERT OR IGNORE INTO friday_pulses VALUES(?,?,?)').bind(slot,now(),result.outcome).run();
       await config.FRIDAY_DB.prepare('DELETE FROM friday_pulses WHERE slot<?').bind(slot-14*86400000).run();
       if(result.outcome==='complete')await evaluate(config,slot);
     }
     return result;
   }
 };
}
