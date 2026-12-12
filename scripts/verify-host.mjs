import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const url=new URL(process.argv[2]);
assert.equal(url.protocol,'https:');
assert.equal(url.origin+'/',url.href);
assert.ok(!url.username&&!url.password);
const at=p=>new URL(p,url);
const sha=x=>createHash('sha256').update(x).digest('hex');
for(const [p,file] of Object.entries({'/':'index.html','/chat':'index.html','/suggestions':'index.html','/projects':'index.html','/app.mjs':'app.mjs','/context-import.mjs':'context-import.mjs','/style.css':'style.css','/mark.svg':'mark.svg'})){
  const res=await fetch(at(p),{redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,200,p);
  assert.equal(res.headers.get('cache-control'),'no-store',p);
  assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const check=sha(Buffer.from(await res.arrayBuffer()));
  assert.equal(check,sha(await fs.readFile(new URL('../public/'+file,import.meta.url))),p);
  console.log('EXACT '+p+' '+check);
}
const status=await fetch(at('/api/status'));
assert.equal(status.status,200);
const config=await status.json();
assert.equal(config.authenticated,false);
const denied=config.authConfigured?401:503;
for(const p of ['/api/projects','/api/export']){
  const response=await fetch(at(p));
  assert.equal(response.status,denied,p);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await response.json(),{error:config.authConfigured?'unauthorized':'workspace_not_configured'});
}
const search=await fetch(at('/api/search'),{method:'POST',headers:{'Content-Type':'application/json',Origin:url.origin},body:JSON.stringify({q:'fictional'})});
assert.equal(search.status,denied);
const cross=await fetch(at('/api/chat'),{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://separate.example'},body:'{}'});
assert.equal(cross.status,403);
assert.equal((await fetch(at('/server/core.mjs'))).status,404);
const stylesHead=await fetch(at('/style.css'),{method:'HEAD'});
assert.equal(stylesHead.status,200);assert.equal(await stylesHead.text(),'');
const out={status:'PASS',origin:url.origin,config,loggedOut:denied,contentCompared:8};
console.log(JSON.stringify(out));
