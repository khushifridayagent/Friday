// Node-only developer adapter. The production Worker uses Cloudflare's D1 binding.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function sqliteDb(path=':memory:'){
 const raw=new DatabaseSync(path);
 for(const p of ['schema.sql','runtime-schema.sql'])raw.exec(readFileSync(new URL('../manager/'+p,import.meta.url),'utf8'));
 return {raw,db:{prepare(s){const query=raw.prepare(s);
 const bind=(...args)=>({bind,first:async()=>query.get(...args)??null,all:async()=>({results:query.all(...args)}),run:async()=>({meta:query.run(...args)})});return bind();}}};
}
