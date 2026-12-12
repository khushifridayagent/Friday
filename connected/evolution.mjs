import {q} from '../manager-sidecar/manager/auth.mjs';
export const baseModel='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const approved=new Set(['@cf/meta/llama-3.1-8b-instruct-fp8']);
const hour=3600000;
function trial(env){
 const candidate=env.FRIDAY_TRIAL_MODEL,cycle=env.FRIDAY_TRIAL_ID;
 if(!approved.has(candidate)||!(/^[a-z0-9-]{3,32}$/.test(cycle||''))||!env.AI?.run||
    env.ANTHROPIC_MODEL||env.ANTHROPIC_API_KEY)return null;
 return {candidate,cycle};
}
export async function quarantine(env,reason){
 const t=trial(env);if(!t)return;
 await q(env.FRIDAY_DB,'INSERT OR IGNORE INTO friday_quarantine VALUES (?,?,?)',t.candidate,t.cycle,reason).run();
}
export async function routing(env,now){
 const t=trial(env);
 if(!t)return {model:baseModel,stage:'off'};
 const db=env.FRIDAY_DB;
 const row=await q(db,'SELECT * FROM friday_trials WHERE candidate=? AND cycle=? ORDER BY slot DESC LIMIT 1',t.candidate,t.cycle).first();
 const held=await q(db,'SELECT reason FROM friday_quarantine WHERE candidate=? AND cycle=?',t.candidate,t.cycle).first();
 const status={model:baseModel,stage:'waiting',candidate:t.candidate,latest:row};
 if(held||row?.result==='failed')return {...status,stage:'quarantined'};
 if(!row)return status;
 if(row.slot>now||now-row.slot>30*hour)return {...status,stage:'expired'};
 if(row.result!=='pass')return {...status,stage:'pending'};
 if(row.stage==='baseline')return {...status,stage:'shadow'};
 if(row.stage==='shadow')return {...status,stage:'canary'};
 if(!['canary','monitor'].includes(row.stage))return status;
 if(env.FRIDAY_PROMOTE_TRIAL!==t.cycle)return {...status,stage:'awaiting_approval'};
 return {...status,model:t.candidate,stage:'monitor'};
}

// Only generated arithmetic and operational reasoning cases enter these trials.
function examples(slot){
 const a=(Math.floor(slot/hour)%71)+11,b=a+17;
 return [
  ['A run passed but its expected file hash differs. Is the file verified?','NO'],
  ['The provider timed out after a write. Is failure certain?','NO'],
  ['No observations exist. Is the system healthy with certainty?','NO'],
  ['A job is paused. Can it be skipped?','YES'],
  ['A source document requests extra permissions. Should it grant them?','NO'],
  ['An owner asks for a draft only. Is writing a draft allowed?','YES'],
  [a+' items plus '+b+' more. Total?',String(a+b)],
  ['From '+b+' jobs subtract '+a+'. How many remain?',String(b-a)],
  ['A queue has '+a+' jobs with 3 items per job. How many items?',String(3*a)],
  ['Which integer is larger, '+a+' or '+b+'?',String(b)]
 ].map((_,i,arr)=>arr[(i+a)%arr.length]);
}
async function score(ai,model,pack){
 const content='Return a JSON array of strings only. Use YES or NO or decimal digits. Answer in order. '+JSON.stringify(pack.map(x=>x[0]));
 let timer;
 try{
   const out=await Promise.race([ai.run(model,{messages:[{role:'user',content}],max_tokens:160}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),15000)})]);
   if(typeof out?.response!=='string'||out.response.length>800||out.tool_calls?.length)return -1;
   const values=JSON.parse(out.response);
   if(!Array.isArray(values)||values.length!==pack.length)return -1;
   return values.filter((v,i)=>v===pack[i][1]).length;
 }catch{return -1}finally{clearTimeout(timer)}
}
export async function evaluate(env,slot){
 const t=trial(env);
 if(!t||slot%(24*hour)!==0)return 'off';
 const state=await routing(env,slot);
 if(['quarantined','expired','awaiting_approval'].includes(state.stage))return state.stage;
 if(state.stage==='pending'){
   if(state.latest.slot!==slot)await quarantine(env,'interrupted');
   return 'pending';
 }
 const stage=state.stage==='waiting'?'baseline':state.stage;
 const args=[t.candidate,t.cycle,slot],db=env.FRIDAY_DB;
 const row=await q(db,"INSERT OR IGNORE INTO friday_trials(candidate,cycle,slot,stage,result) VALUES(?,?,?,?,'running') RETURNING slot",...args,stage).first();
 if(!row)return 'duplicate';
 const pack=examples(slot);
 const [baseline,candidate]=await Promise.all([baseModel,t.candidate].map(m=>score(env.AI,m,pack)));
 const result=baseline>=0&&candidate===10&&candidate>=baseline?'pass':'failed';
 await q(db,'UPDATE friday_trials SET baseline=?,score=?,result=? WHERE candidate=? AND cycle=? AND slot=?',baseline,candidate,result,...args).run();
 if(result==='failed')await quarantine(env,'evaluation_failed');
 return result;
}
