import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTarget,observeGitHub,corroborateSuccess,diagnoseFailure,holdUncorroborated} from '../manager/github.mjs';
const p={id:'pilot',repo:'test-org/demo',branch:'main',workflow:'ci.yml'};
const now=()=>Date.parse('2026-12-12T05:30:00Z');
const run=(extra={})=>({id:140,workflow_id:67,run_attempt:1,head_sha:'a'.repeat(40),head_branch:'main',path:'.github/workflows/ci.yml',created_at:'2026-12-12T05:28:00Z',status:'completed',conclusion:'success',head_repository:{full_name:'Test-Org/Demo'},...extra});
const response=(items,total=items.length)=>Response.json({total_count:total,workflow_runs:items});
const probe=(data,scope=p)=>observeGitHub(scope,{now,fetchImpl:async()=>data});
test('owner, repo, branch and workflow are sanitized and normalized',()=>{assert.deepEqual(normalizeTarget({...p,repo:'Test-Org/Demo'}),p);for(const o of [{repo:'evil%2fhost/project'},{repo:'https://example.org/a'},{branch:'refs/../main'},{branch:'a//main'},{branch:'feature/.git'},{workflow:'../pipeline.yaml'},{workflow:'api/data'},{id:'too_long_underscore'}])assert.equal(normalizeTarget({...p,...o}),null);});
test('requests only fixed public GitHub endpoint with pinned scope, no credentials or redirects',async()=>{const obs=await observeGitHub({...p,branch:'release/v1'},{now,fetchImpl:async(u,i)=>{const actual=new URL(u);assert.equal(actual.origin,'https://api.github.com');assert.equal(actual.pathname,'/repos/test-org/demo/actions/workflows/ci.yml/runs');assert.equal(actual.searchParams.get('branch'),'release/v1');assert.equal(i.method,'GET');assert.equal(i.redirect,'error');assert.ok(!i.headers.Authorization&&!i.headers.authorization);return response([run({head_branch:'release/v1',html_url:'https://some-other.example/fake'})]);}});assert.equal(obs.url,'https://github.com/test-org/demo/actions/runs/140');});
test('exact success provides run id, workflow id, attempt, SHA and creation time',async()=>{const x=await probe(response([run()]));assert.equal(x.status,'pass');assert.equal(x.workflowId,'67');assert.equal(x.runAttempt,1);assert.equal(x.headSha,'a'.repeat(40));assert.equal(x.observedAt,'2026-12-12T05:28:00.000Z');});
test('latest chronological candidate is used even if upstream order differs',async()=>assert.equal((await probe(response([run(),run({id:141,created_at:'2026-12-12T05:29:00Z',conclusion:'failure'})]))).status,'fail'));
test('same timestamp sorted deterministically by run id then attempt',async()=>assert.equal((await probe(response([run({id:150,run_attempt:1}),run({id:150,run_attempt:2,conclusion:'failure'}),run({id:149,run_attempt:3})]))).runAttempt,2));
test('red results limited to explicit GitHub failures',async()=>{for(const conclusion of ['failure','timed_out','startup_failure'])assert.equal((await probe(response([run({conclusion})]))).status,'fail');});
test('queued and in-progress are not completed',async()=>{for(const status of ['queued','in_progress','pending'])assert.equal((await probe(response([run({status,conclusion:null})]))).status,'running');});
test('cancelled/skipped/neutral/action-required are unknown, not green or red',async()=>{for(const conclusion of ['cancelled','skipped','neutral','action_required'])assert.equal((await probe(response([run({conclusion})]))).status,'unknown');});
test('scope mismatch for branch, fork, workflow ID and URL path never promotes an older green',async()=>{for(const alt of [{head_branch:'other'},{head_repository:{full_name:'fork/demo'}},{workflow_id:900},{path:'.github/workflows/unrelated.yml'}])assert.equal((await probe(response([run(),run({id:141,...alt})]),{...p,workflow:alt.workflow_id?'67':'ci.yml'})).status,'unknown');});
test('mixed workflow IDs are never assumed equivalent',async()=>assert.equal((await probe(response([run(),run({id:141,workflow_id:900})]))).reason,'multiple_workflow_ids'));
test('future and incomplete timestamps, malformed hashes and unsafe identifiers fail closed',async()=>{for(const alt of [{created_at:'2027-02-01T00:00:00Z'},{created_at:''},{id:Number.MAX_SAFE_INTEGER+42},{head_sha:'x'},{run_attempt:0}])assert.equal((await probe(response([run(alt)]))).status,'unknown');});
test('a verified empty listing is no_runs; inaccessible workflow is unknown',async()=>{const x=await probe(response([]));assert.equal(x.status,'no_runs');assert.equal((await probe(response([],2))).status,'unknown');assert.equal((await probe(new Response(null,{status:404}))).reason,'repo_or_workflow_not_visible');});
test('quota, permission and upstream outages do not masquerade as empty or healthy',async()=>{for(const s of [403,429,503])assert.equal((await probe(new Response(null,{status:s}))).status,'unknown');});
test('bad content types, excessive lists, streamed overflow and parse failures are rejected',async()=>{for(const x of [new Response('text'),response(Array.from({length:6},()=>run())),new Response('"'+('a'.repeat(600001))+'"',{headers:{'Content-Type':'application/json'}}),new Response('{',{headers:{'Content-Type':'application/json'}})])assert.equal((await probe(x)).status,'unknown');});
test('timeout aborts transport; no rerouting',async()=>{let seen=0;const x=await observeGitHub(p,{timeoutMs:3,now,fetchImpl:(_u,o)=>new Promise((_a,rej)=>{seen++;o.signal.addEventListener('abort',()=>rej(new Error('abort')),{once:true});})});assert.equal(seen,1); assert.equal(x.reason,'github_timeout');});
test('success uses a separate exact attempt endpoint and agrees on full evidence',async()=>{const e=await probe(response([run()]));assert.equal(await corroborateSuccess(p,e,{fetchImpl:async(u,i)=>{assert.match(u,/runs\/140\/attempts\/1$/);assert.equal(i.method,'GET');return Response.json(run());}}),true);});
test('green detail disagreement is held rather than accepted',async()=>{const e=await probe(response([run()]));for(const r of [run({head_sha:'b'.repeat(40)}),run({head_branch:'other'}),run({conclusion:'failure'}),run({run_attempt:2})])assert.equal(await corroborateSuccess(p,e,{fetchImpl:async()=>Response.json(r)}),false);assert.equal(holdUncorroborated(e).status,'unknown');});
test('failure diagnosis reads only bounded job metadata and discards names and logs',async()=>{const e=await probe(response([run({conclusion:'failure'})]));const result=await diagnoseFailure(p,e,{fetchImpl:async(u,i)=>{assert.match(u,/attempts\/1\/jobs\?per_page=5$/);assert.equal(i.method,'GET');return Response.json({total_count:12,jobs:[{run_id:140,head_sha:e.headSha,status:'completed',conclusion:'failure',name:'arbitrary provider text'}]});}});assert.deepEqual(result,{code:'sampled_job_metadata',failedJobs:1,totalJobs:12,sampledJobs:1});});
test('job with different run or SHA never appears as evidence',async()=>{const e=await probe(response([run({conclusion:'failure'})]));const x=await diagnoseFailure(p,e,{fetchImpl:async()=>Response.json({total_count:1,jobs:[{run_id:141,head_sha:e.headSha,status:'completed',conclusion:'failure'}]})});assert.equal(x.code,'job_scope_mismatch');});
test('explicit fork pull-request runs cannot displace the pinned repository run',async()=>{const foreign=run({id:999,event:'pull_request',head_repository:{full_name:'another/fork'}});assert.equal((await probe(response([foreign,run()]))).runId,'140');assert.equal((await probe(response([foreign]))).reason,'no_same_repository_run_in_sample');});


const privateToken='github_pat_'+'x'.repeat(40);
test('private repository reads send the optional fine-grained token only to the fixed GitHub API',async()=>{
 const x=await observeGitHub(p,{now,token:privateToken,fetchImpl:async(u,i)=>{
  assert.equal(new URL(u).origin,'https://api.github.com');
  assert.equal(i.headers.authorization,'Bearer '+privateToken);
  assert.equal(i.redirect,'error');
  return response([run()]);
 }});
 assert.equal(x.status,'pass');
 assert.equal(JSON.stringify(x).includes(privateToken),false);
});
test('invalid configured private token fails closed without a provider request',async()=>{
 let calls=0;
 const x=await observeGitHub(p,{now,token:'short',fetchImpl:async()=>{calls++;return response([run()]);}});
 assert.equal(calls,0);
 assert.equal(x.status,'unknown');
 assert.equal(x.reason,'github_auth_invalid');
});
test('private token is also used for exact attempt corroboration and bounded job diagnosis',async()=>{
 const e=await probe(response([run()]));
 assert.equal(await corroborateSuccess(p,e,{token:privateToken,fetchImpl:async(u,i)=>{
  assert.equal(i.headers.authorization,'Bearer '+privateToken);
  assert.match(u,/runs\/140\/attempts\/1$/);
  return Response.json(run());
 }}),true);
 const failed=await probe(response([run({conclusion:'failure'})]));
 const result=await diagnoseFailure(p,failed,{token:privateToken,fetchImpl:async(u,i)=>{
  assert.equal(i.headers.authorization,'Bearer '+privateToken);
  assert.match(u,/attempts\/1\/jobs\?per_page=5$/);
  return Response.json({total_count:1,jobs:[{run_id:140,head_sha:failed.headSha,status:'completed',conclusion:'failure'}]});
 }});
 assert.equal(result.code,'job_metadata');
});
