// Loopback only. For repeatable offline validation, not an internet server.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../server/worker.mjs';

export function sqliteBinding(sqlite) {
  return {prepare(sql) {
    const stmt=sqlite.prepare(sql);
    const withArgs=(args)=>({
      first:async(column)=>{const x=stmt.get(...args)??null;return column===undefined?x:x?.[column]??null;},
      all:async()=>({success:true,results:stmt.all(...args)}),
      run:async()=>{const result=stmt.run(...args);return {success:true,meta:{changes:result.changes}};},
    });
    return Object.assign(withArgs([]),{bind:(...args)=>withArgs(args)});
  }};
}
const db=new DatabaseSync(process.env.FRIDAY_LOCAL_DB || ':memory:');
db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
const app=http.createServer(async (incoming,res)=>{
  const headers=new Headers();
  for (const [k,v] of Object.entries(incoming.headers)) if(v!==undefined) headers.set(k,Array.isArray(v)?v.join(', '):v);
  try{
    const port=app.address().port;
    const origin='http://127.0.0.1:'+port;
    const url=new URL(incoming.url,origin);
    if (url.origin!==origin) {res.writeHead(421).end();return;}
    const m=incoming.method;
    const init={method:m,headers};
    if (!['GET','HEAD'].includes(m)) Object.assign(init,{body:incoming,duplex:'half'});
    const out=await worker.fetch(new Request(url,init),{...process.env,FRIDAY_DB:sqliteBinding(db)});
    for (const [k,v] of out.headers) if(k!=='set-cookie') res.setHeader(k,v);
    if (out.headers.getSetCookie().length) res.setHeader('Set-Cookie',out.headers.getSetCookie());
    res.writeHead(out.status).end(Buffer.from(await out.arrayBuffer()));
  }catch {if(!res.headersSent)res.writeHead(503);res.end();}
});
app.listen(Number(process.env.PORT??8787),'127.0.0.1',()=>console.log('Friday http://127.0.0.1:'+app.address().port));
