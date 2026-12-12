// No client-side persistence, embedded owner records, analytics, model calls, or direct provider traffic.
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e};
const txt=(v,max=350)=>typeof v==='string'?v.slice(0,max):'';
const ID=/^[a-z0-9][a-z0-9-]{0,47}$/;
const REPO=/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const WORKFLOW=/^(?:[1-9][0-9]{0,18}|[A-Za-z0-9_][A-Za-z0-9._-]{0,73}\.ya?ml)$/;
const STATES={pass:'Run passed',fail:'Run failed',running:'In progress',no_runs:'No runs found',unknown:'Unknown'};
const isObj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const state=s=>Object.hasOwn(STATES,s)?s:'unknown';
const okayRepo=s=>typeof s==='string'&&REPO.test(s)&&!['.','..'].includes(s.split('/')[1]);
const okayWorkflow=s=>typeof s==='string'&&s.length<=80&&WORKFLOW.test(s)&&!s.includes('..');
const okayBranch=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9/_.-]{0,119}$/.test(s)&&!s.endsWith('/')&&!s.endsWith('.')&&!s.includes('..')&&!s.includes('//')&&!s.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
const timeValue=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0?x:typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(x)?Date.parse(x):NaN;
function date(x){const t=timeValue(x);if(!Number.isFinite(t)||Math.abs(t)>8.64e15)return 'not recorded';return new Date(t).toISOString().replace('T',' ').replace(/:\d\d\.\d{3}Z$/,' UTC')}
function safeRun(repo,id,url){
 if(!okayRepo(repo)||!['number','string'].includes(typeof id)||!/^\d{1,20}$/.test(String(id))||String(id)==='0'||typeof url!=='string')return null;
 const exact='https://github.com/'+repo+'/actions/runs/'+String(id);
 return url===exact?exact:null;
}
function runLink(p,r,label){const good=safeRun(p.repo,r?.runId,r?.url);if(!good)return null;const a=el('a',label,'source');a.href=good;a.target='_blank';a.rel='noopener noreferrer';return a}
function status(s,msg,err=false){$(s).textContent=msg;$(s).dataset.error=String(err)}
const note=(msg,err=false)=>status('notice',msg,err);
const box={epoch:0,readSeq:0,auth:false,config:false,projects:[],validFeed:false,history:new Map(),busy:new Set(),loadBusy:false};
let channel=null;try{channel=new BroadcastChannel('friday-manager-owner');channel.onmessage=e=>{if(e.data==='lock')reset('Desk locked. No project data is displayed.')}}catch{}
function reset(message,configured=box.config){
 box.epoch++;box.readSeq++;box.auth=false;box.config=configured;box.projects=[];box.validFeed=false;box.history.clear();box.busy.clear();box.loadBusy=false;
 $('projects').replaceChildren();$('clock-status').textContent='';$('count').textContent='';$('add').reset();$('login').reset();$('workspace').hidden=true;$('lock').hidden=true;$('gate').hidden=false;$('login').hidden=!configured;$('retry-access').hidden=true;note(message);
}
class ApiError extends Error{constructor(n,code){super('Service unavailable');this.status=n;this.code=code}}
async function api(path,method='GET',body){
 const req={method,credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}};
 if(body!==undefined){req.headers['Content-Type']='application/json';req.body=JSON.stringify(body)}
 const r=await fetch(path,req);
 if(!r.ok){let code='';try{code=txt((await r.json()).error,80)}catch{}throw new ApiError(r.status,code)}
 if(r.status===204)return {};
 const v=await r.json();if(!isObj(v))throw new ApiError(502,'invalid_response');return v;
}
const errText=e=>({400:'Check the project ID, owner/repo, branch and workflow.',401:'The owner session is not valid.',403:'Friday declined this request. Use the manager’s own site.',404:'This item is unavailable.',409:'The change conflicts with current state. Refresh before trying again.',429:'The check is on hold. No automatic retry was requested.',503:'The manager is not configured or is unavailable.'})[e?.status]||'Could not verify this request. Refresh before making another change.';
function privateError(e,epoch){if(epoch!==box.epoch)return;if(e?.status===401)reset('Session ended. No project data is displayed.');else note(errText(e),true)}
async function boot(){const epoch=box.epoch;
 try{const s=await api('/api/status');if(epoch!==box.epoch)return;if(typeof s.authenticated!=='boolean'||typeof s.authConfigured!=='boolean')throw Error('invalid status');
 box.config=s.authConfigured;if(!s.authenticated||!s.authConfigured){reset(s.authConfigured?'Owner sign-in required.':'Owner access is not configured. No project data is available here.',s.authConfigured);return}
 box.auth=true;$('login').hidden=true;$('gate').hidden=true;$('lock').hidden=false;$('workspace').hidden=false;await load();
 }catch{if(epoch!==box.epoch)return;reset('Could not verify owner access. The desk stays locked.',false);$('retry-access').hidden=false;}
}
async function signin(ev){ev.preventDefault();const e=box.epoch, field=$('token'), token=field.value, button=$('login').querySelector('button');field.value='';if(!token||button.disabled)return;button.disabled=true;
 try{await api('/api/login','POST',{token});if(e===box.epoch)await boot();}catch(error){if(e===box.epoch)note(error?.status===401?'That token did not unlock this desk.':errText(error),true)}finally{button.disabled=false}}
async function logout(){const old=box.config;reset('Locking the owner session…',false);try{channel?.postMessage('lock')}catch{}const e=box.epoch;
 try{await api('/api/logout','POST',{});if(e===box.epoch)reset('Desk locked. No project data is displayed.',old)}
 catch{if(box.epoch===e){reset('This view has been cleared; server sign-out was not confirmed.',old);$('retry-access').hidden=false;}}}
function validProject(p){return isObj(p)&&typeof p.id==='string'&&ID.test(p.id)&&okayRepo(p.repo)&&okayBranch(p.branch)&&okayWorkflow(p.workflow)&&typeof p.enabled==='boolean'&&(p.latest==null||isObj(p.latest))&&(p.openIssue==null||isObj(p.openIssue))}
function rank(p){return p.openIssue?0:!p.enabled?4:!p.latest||['unknown','no_runs'].includes(state(p.latest.status))?1:state(p.latest.status)==='fail'?0:state(p.latest.status)==='running'?2:3}
function next(p){
 if(p.openIssue){return txt(p.openIssue.nextStep,350)||'Review the recorded failed run. No fix has been applied.'}
 if(p.enabled&&p.goal&&p.latest?.status==='pass')return ({
   matched:'File matched at the recorded commit. Deployment is unverified.',
   mismatch:'Compare the committed bytes with the approved file before accepting this run.',
   unavailable:'Check the public file path, size and GitHub access. Verification will retry.',
   pending:'Wait for the next check or check the source now.'
 })[p.goal.state]||'Awaiting file evidence.';
 if(!p.enabled)return 'Observation is paused. Resume only if this scope should be monitored.';
 if(!p.latest)return 'Wait for the first scheduled check, or check the public source explicitly.';
 return {pass:'No intervention suggested for this run.',fail:'Inspect the failing run receipt before deciding on a fix.',running:'Wait for a terminal run before deciding.',no_runs:'Confirm this workflow and branch have published an Actions run.',unknown:'Request fresh evidence before deciding whether to intervene.'}[state(p.latest.status)];
}
function field(dl,key,value){dl.append(el('dt',key));const d=el('dd');if(typeof value==='string')d.textContent=value;else d.append(value);dl.append(d)}
function srcLine(p,r){const node=el('span');const run=r?.runId!=null?String(r.runId):'';const label=/^\d{1,20}$/.test(run)?'Run #'+run:'Run';const a=runLink(p,r,label);if(a)node.append(a);else if(run&&/^\d{1,20}$/.test(run))node.textContent=label+' · no verified link';else node.textContent='No verified run link';const sha=txt(r?.headSha,64);if(/^[0-9a-f]{40,64}$/i.test(sha))node.append(document.createTextNode(' · '+sha.slice(0,10)));return node}
function ctl(label,fn,cls='outline'){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b}
function timeline(p,history){const panel=el('div',undefined,'history');panel.setAttribute('aria-label','Receipt history for '+p.id);panel.append(el('p','Recent observations','kicker'));if(!history.length){panel.append(el('p','No stored observations.','small'));return panel}const list=el('ol');
 for(const r of history.slice(0,50)){const li=el('li');li.append(document.createTextNode((r?.status==null?'Unknown':STATES[state(r.status)])+' · '+date(r?.checkedAt??r?.observedAt)+' · '),srcLine(p,r));if(r?.proof)li.append(el("p",r.proof.path+" · "+r.proof.state+" · expected "+r.proof.digest+" · observed "+(r.proof.actual||"unavailable"),"small"));list.append(li)}panel.append(list);return panel}
function render(){
 const host=$('projects');host.replaceChildren();if(!box.validFeed){$('count').textContent='—';host.append(el('p','No verified project list is available.','small margin'));return}$('count').textContent=String(box.projects.length).padStart(2,'0');
 if(!box.projects.length){host.append(el('p','No watched projects. Add a public repository and pin a branch and workflow to start.','small margin'));return}
 for(const p of [...box.projects].sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id))){
 const row=el('article',undefined,'project');row.dataset.id=p.id;const header=el('div',undefined,'project-head');const title=el('h3',p.id);
 const v=p.latest?state(p.latest.status):'unknown';const label=p.latest?STATES[v]:'Not checked';
 const flag=el('span',label,'flag');flag.dataset.state=v;header.append(title,flag);const meta=el('p',p.repo+' · '+p.branch+' · '+p.workflow+(p.enabled?' · watching':' · paused'),'meta');
 const dl=el('dl');if(p.latest){const ob=el('span');ob.append(document.createTextNode(label+' · '),srcLine(p,p.latest));field(dl,'Observed',ob);field(dl,'Checked',date(p.latest.checkedAt??p.latest.observedAt));if(p.latest.reason)field(dl,'Detail',txt(p.latest.reason,220));}else{field(dl,'Observed','No receipt. Project health is unknown.')}
 if(p.openIssue){const op=el('span');op.append(document.createTextNode('Open since '+date(p.openIssue.openedAt)+' · '),srcLine(p,p.openIssue));field(dl,'Review item',op);const g=p.openIssue.diagnostic;if(isObj(g)&&[g.failedJobs,g.sampledJobs,g.totalJobs].every(Number.isSafeInteger)&&g.failedJobs>=0&&g.sampledJobs>=g.failedJobs&&g.sampledJobs<=5&&g.totalJobs>=g.sampledJobs)field(dl,'Job evidence',g.failedJobs+' failed among '+g.sampledJobs+' inspected; '+g.totalJobs+' jobs reported in total. This is metadata, not a log diagnosis.')}
 if(p.goal)field(dl,'File check',p.goal.path+' · '+p.goal.state);
 field(dl,'Next step',next(p));const actions=el('div',undefined,'actions');const hist=box.history.get(p.id);const c=ctl('Check source',()=>mutate(p,'check'));c.disabled=!p.enabled||box.busy.has(p.id);const toggle=ctl(p.enabled?'Pause watch':'Resume watch',()=>mutate(p,'control'));toggle.disabled=box.busy.has(p.id);
 const historyButton=ctl(hist?'Hide receipts':'View receipts',()=>showHistory(p),'quiet');historyButton.disabled=box.busy.has(p.id);historyButton.setAttribute('aria-expanded',String(!!hist));actions.append(c,toggle,historyButton);row.append(header,meta,dl,actions,goalEditor(p));if(hist)row.append(timeline(p,hist));host.append(row);
 }}
function health(v){
 if(!isObj(v)||typeof v.periodicityMinutes!=='number'||!Number.isFinite(v.periodicityMinutes)||v.periodicityMinutes<=0){$('clock-status').textContent='Schedule state unavailable. No cadence is verified.';return}
 const t=timeValue(v.lastScheduledAt),minutes=v.periodicityMinutes;const cadence='Configured interval: '+minutes+' min.';
 if(!Number.isFinite(t)){$('clock-status').textContent=cadence+' No scheduler wake recorded yet. A manual check does not prove recurrence.';return}
 const lag=Date.now()-t,stale=lag>minutes*2*60000,future=lag< -60000;
 $('clock-status').textContent=cadence+' Last recorded scheduler wake: '+date(t)+'. '+(future?'Recorded time is in the future; verify the clock.':stale?'No recent wake: schedule may be delayed.':'This is a wake receipt, not proof every check finished.')+(typeof v.lastScheduledOutcome==='string'?' Recorded outcome: '+txt(v.lastScheduledOutcome,80)+'.':'');
}
async function load(){
 if(!box.auth)return;const e=box.epoch,n=++box.readSeq;box.loadBusy=true;$('refresh').disabled=true;
 try{const [pl,h]=await Promise.allSettled([api('/api/manager/projects'),api('/api/manager/health')]);if(box.epoch!==e||box.readSeq!==n)return;
 if([pl,h].some(r=>r.status==='rejected'&&r.reason?.status===401)){reset('Session ended. No project data is displayed.');return}
 if(pl.status==='rejected'||!Array.isArray(pl.value.projects)||pl.value.projects.some(p=>!validProject(p))){box.validFeed=false;box.projects=[];box.history.clear();render();$('clock-status').textContent='Schedule state unavailable.';throw pl.reason??new Error('Invalid projects')}
 box.projects=pl.value.projects;box.validFeed=true;box.history.clear();render();health(h.status==='fulfilled'?h.value:null);note(h.status==='fulfilled'?'Private register loaded.':'Register loaded; scheduler evidence could not be verified.',h.status!=='fulfilled');return true;
 }catch(ex){privateError(ex,e)}finally{if(e===box.epoch&&n===box.readSeq){box.loadBusy=false;$('refresh').disabled=false}}}
async function showHistory(p){if(!box.auth||box.busy.has(p.id))return;if(box.history.has(p.id)){box.history.delete(p.id);render();restoreFocus(p.id,'View receipts');return}
 const e=box.epoch,n=box.readSeq;box.busy.add(p.id);render();try{const r=await api('/api/manager/projects/'+encodeURIComponent(p.id)+'/history');if(e!==box.epoch||n!==box.readSeq)return;if(!Array.isArray(r.observations)||!r.observations.every(isObj))throw Error('Invalid history');box.history.set(p.id,r.observations);note('Receipt history opened. No source check was run.');}catch(error){privateError(error,e)}finally{if(e===box.epoch){box.busy.delete(p.id);render();restoreFocus(p.id,box.history.has(p.id)?'Hide receipts':'View receipts')}}}
function restoreFocus(id,label){for(const b of $('projects').querySelectorAll('article button'))if(b.closest('article').dataset.id===id&&b.textContent===label&&!b.disabled){b.focus({preventScroll:true});break}}
async function mutate(p,action){if(!box.auth||box.busy.has(p.id))return;const e=box.epoch;box.busy.add(p.id);render();try{
 const result=await api('/api/manager/projects/'+encodeURIComponent(p.id)+'/'+action,'POST',action==='check'?{}:{enabled:!p.enabled});if(e!==box.epoch)return;const refreshed=await load();if(!refreshed||e!==box.epoch||!box.auth)return;
 const outcome=txt(result.outcome,80);note(action==='control'?'Watch setting saved. This does not change the repository.':'Manual check response'+(outcome?': '+outcome:' received')+'. This is not a scheduled wake or a repository edit.');}catch(error){privateError(error,e)}finally{if(e===box.epoch){box.busy.delete(p.id);render();restoreFocus(p.id,action==='check'?'Check source':p.enabled?'Resume watch':'Pause watch')}}}
async function add(ev){ev.preventDefault();if(!box.auth)return;const id=$('project-key').value.trim(),repo=$('repo').value.trim(),branch=$('branch').value.trim(),workflow=$('workflow').value.trim();
 if(!ID.test(id)||!okayRepo(repo)||!okayBranch(branch)||!okayWorkflow(workflow)){note('Use a lowercase project ID, owner/repository, branch and a workflow filename (.yml or .yaml) or numeric ID.',true);return}
 const e=box.epoch, b=$('add').querySelector('button');if(b.disabled)return;b.disabled=true;try{await api('/api/manager/projects','POST',{id,repo,branch,workflow});if(e!==box.epoch)return;$('add').reset();const refreshed=await load();if(refreshed&&e===box.epoch&&box.auth)note('Project scope saved. Adding it does not prove a workflow has run.');}catch(error){privateError(error,e)}finally{b.disabled=false}}
$('login').onsubmit=signin;$('lock').onclick=logout;$('refresh').onclick=load;$('add').onsubmit=add;$('retry-access').onclick=boot;
window.addEventListener('pagehide',()=>reset('Desk cleared.',false));
window.addEventListener('pageshow',e=>{if(e.persisted)void boot()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&box.auth)void load()});
void boot();

function goalEditor(p){
 const panel=el('details',undefined,'goal');
 panel.append(el('summary',p.goal?'Edit file check':'Add a file check'));
 const form=el('form');
 form.append(el('p','Check a public file at the passing commit. Use an independently trusted SHA-256 hash. Files must be 1–393,216 bytes.','small'));
 function input(label,value,max){
   const wrap=el('label',label),control=el('input');
   control.value=value||'';control.maxLength=max;control.required=true;
   control.autocomplete='off';control.spellcheck=false;
   wrap.append(control);form.append(wrap);return control;
 }
 const path=input('Repository file path',p.goal?.path,180);
 const digest=input('Expected SHA-256',p.goal?.digest,64);
 digest.pattern='[a-fA-F0-9]{64}';
 const save=el('button','Save file check');form.append(save);
 const error=el('p','','small');error.setAttribute('role','alert');
 async function update(clear){
   if(box.busy.has(p.id))return;
   const epoch=box.epoch;
   box.busy.add(p.id);save.disabled=true;
   try{
     await api('/api/manager/projects/'+p.id+'/goal','POST',{
       version:p.revision,path:clear?null:path.value,digest:clear?null:digest.value.toLowerCase()
     });
     if(epoch===box.epoch){box.busy.delete(p.id);await load()}
   }catch(ex){
     if(epoch===box.epoch){
       privateError(ex,epoch);
       error.textContent=ex.status===400?'Check the path and hash. Use simple filenames without spaces.':errText(ex);
     }
   }finally{if(epoch===box.epoch){box.busy.delete(p.id);save.disabled=false}}
 }
 form.onsubmit=e=>{e.preventDefault();update(false)};
 if(p.goal)form.append(ctl('Remove file check',()=>update(true),'quiet'));
 form.append(error);panel.append(form);return panel;
}
