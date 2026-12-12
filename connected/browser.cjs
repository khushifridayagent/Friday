// Run after building assets. Requests use the actual Worker, a local D1 adapter and a synthetic AI binding.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),{randomBytes}=require('node:crypto'),fs=require('node:fs');
(async()=>{
 const {default:worker}=await import('../dist/connected.mjs');
 const {sqliteDb}=await import('../manager-sidecar/scripts/sqlite-d1.mjs');
 const {db,raw}=sqliteDb();
 raw.exec(fs.readFileSync('server/schema.sql','utf8'));
 const key=()=>randomBytes(32).toString('base64url');
 const calls=[],errors=[],env={FRIDAY_DB:db,FRIDAY_OWNER_TOKEN:key(),FRIDAY_DATA_KEY:key(),FRIDAY_SESSION_SECRET:key(),AI:{run:async(model,q)=>{calls.push(q);return {response:'Synthetic response'}}}};
 const browser=await chromium.launch({executablePath:process.env.FRIDAY_CHROMIUM});
 try{
 const ctx=await browser.newContext({viewport:{width:375,height:850}});
 const host='https://worker.test';
 ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 await ctx.route('**/*',async route=>{
  const r=route.request();if(new URL(r.url()).origin!==host)return route.abort();
  const req=new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),body:r.postDataBuffer()});
  const resp=await worker.fetch(req,env);
  await route.fulfill({status:resp.status,headers:Object.fromEntries(resp.headers),body:Buffer.from(await resp.arrayBuffer())});
 });
 const p=await ctx.newPage();p.setDefaultTimeout(4000);
 await p.goto(host+'/manager');
 await p.fill('#token',env.FRIDAY_OWNER_TOKEN);await p.click('#login button');
 await p.fill('#project-key','demo');await p.fill('#repo','demo/example');await p.fill('#workflow','ci.yml');await p.click('#add button');
 await p.waitForSelector('article[data-id=demo]');
 const c=await ctx.newPage();c.setDefaultTimeout(4000);
 await c.goto(host+'/chat');await c.click('#read-brief');await c.click('#brief-items summary');
 await c.click('#brief-items button');assert.ok((await c.inputValue('#prompt')).includes('demo'));
 await c.click('#review');assert.ok((await c.innerText('#route-name')).includes('Cloudflare'));assert.equal(calls.length,0);
 await c.click('#confirm-send');await c.getByText('Synthetic response',{exact:true}).waitFor();assert.equal(calls.length,1);
 assert.ok(await c.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile overflow');
 await p.click('#lock');await c.waitForSelector('#briefing',{state:'hidden'});
 assert.equal(await c.innerText('#brief-items'),'');assert.equal(await c.inputValue('#prompt'),'');
 assert.deepEqual(errors,[]);console.log('Connected browser journey passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
