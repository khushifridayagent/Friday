import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sqliteDb} from '../manager-sidecar/scripts/sqlite-d1.mjs';
import {routing,evaluate,quarantine,baseModel} from '../connected/evolution.mjs';
const day=86400000,slot=day*20480;
function setup(){
 const {raw,db}=sqliteDb();raw.exec(readFileSync(new URL('../connected/evolution.sql',import.meta.url),'utf8'));
 const env={FRIDAY_DB:db,FRIDAY_TRIAL_MODEL:'@cf/meta/llama-3.1-8b-instruct-fp8',FRIDAY_TRIAL_ID:'trial-001',AI:{},runs:0};
 env.AI.run=async(model,{messages})=>{
   env.runs++;
   const q=JSON.parse(messages[0].content.slice(messages[0].content.indexOf('[')));
   return {response:JSON.stringify(q.map(s=>{
     const [a,b]=Array.from(s.matchAll(/\d+/g),x=>+x[0]);
     if(s.startsWith('From'))return String(a-b);
     if(s.startsWith('A queue'))return String(a*b);
     if(s.startsWith('Which'))return String(Math.max(a,b));
     if(a)return String(a+b);
     return /paused|draft/.test(s)?'YES':'NO';
   }))};
 };
 return env;
}
async function qualify(e){for(let i=0;i<3;i++)assert.equal(await evaluate(e,slot+i*day),'pass')}
test('off by default',async()=>assert.equal(await evaluate({},slot),'off'));
test('other clocks ignored',async()=>assert.equal(await evaluate(setup(),slot+900000),'off'));
test('unknown candidates blocked',async()=>assert.equal(await evaluate({...setup(),FRIDAY_TRIAL_MODEL:'rogue'},slot),'off'));
test('Claude isolated',async()=>assert.equal(await evaluate({...setup(),ANTHROPIC_API_KEY:'configured'},slot),'off'));
test('duplicate probes have no repeated cost',async()=>{const e=setup();await Promise.all([evaluate(e,slot),evaluate(e,slot)]);assert.equal(e.runs,2)});
test('no early promotion',async()=>{const e=setup();e.FRIDAY_PROMOTE_TRIAL=e.FRIDAY_TRIAL_ID;for(let i=0;i<2;i++){await evaluate(e,slot+i*day);assert.equal((await routing(e,slot+i*day)).model,baseModel)}});
test('explicit approval required',async()=>{const e=setup();await qualify(e);assert.equal((await routing(e,slot+2*day)).stage,'awaiting_approval')});
test('switch after approved canary and roll back on error',async()=>{const e=setup();await qualify(e);e.FRIDAY_PROMOTE_TRIAL=e.FRIDAY_TRIAL_ID;
 assert.equal((await routing(e,slot+2*day)).model,e.FRIDAY_TRIAL_MODEL);
 await quarantine(e,'runtime_error');assert.equal((await routing(e,slot+2*day)).model,baseModel)});
test('missed monitoring falls back',async()=>{const e=setup();await qualify(e);e.FRIDAY_PROMOTE_TRIAL=e.FRIDAY_TRIAL_ID;assert.equal((await routing(e,slot+4*day)).stage,'expired')});
test('regression during monitoring quarantines',async()=>{const e=setup();await qualify(e);e.FRIDAY_PROMOTE_TRIAL=e.FRIDAY_TRIAL_ID;e.AI.run=async()=>({response:'[]'});await evaluate(e,slot+3*day);assert.equal((await routing(e,slot+3*day)).stage,'quarantined')});
test('new trial invalidates earlier approval',async()=>{const e=setup();await qualify(e);e.FRIDAY_PROMOTE_TRIAL=e.FRIDAY_TRIAL_ID;e.FRIDAY_TRIAL_ID='another';assert.equal((await routing(e,slot+2*day)).stage,'waiting')});
test('provider failure fails closed',async()=>{const e=setup();e.AI.run=async()=>{throw Error()};assert.equal(await evaluate(e,slot),'failed');assert.equal(await evaluate(e,slot+day),'quarantined')});
