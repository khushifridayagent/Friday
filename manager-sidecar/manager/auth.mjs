const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const TAG='__Host-friday-manager';
const hour=3600000, period=300000;
export class Fault extends Error {constructor(status,code){super(code);this.status=status;this.code=code;}}
export const err=(s,c)=>{throw new Fault(s,c)};
export const q=(db,s,...a)=>a.length?db.prepare(s).bind(...a):db.prepare(s);
const good=s=>typeof s==='string'&&/^[!-~]{32,128}$/.test(s)&&new Set(s).size>=8;
export const ownerConfigured=(env)=>!!env.MANAGER_DB?.prepare&&good(env.FRIDAY_OWNER_TOKEN)&&good(env.FRIDAY_SESSION_SECRET)&&env.FRIDAY_OWNER_TOKEN!==env.FRIDAY_SESSION_SECRET;
export const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Cookie, Origin',...extra}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const hmac=(s)=>crypto.subtle.importKey('raw',enc.encode(s),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const sign=(k,v)=>crypto.subtle.sign('HMAC',k,enc.encode(JSON.stringify(v)));
const cookie=(value,max)=>TAG+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+max;
async function digest(env,tag,value){return b64(await sign(await hmac(env.FRIDAY_SESSION_SECRET),[tag,env.FRIDAY_OWNER_TOKEN,value]));}
export function guard(req,url){
 if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))err(400,'https_required');
 if(url.search)err(400,'unexpected_query');
 if(req.method!=='GET'&&(req.headers.get('Origin')!==url.origin||req.headers.get('Sec-Fetch-Site')==='cross-site'))err(403,'origin_rejected');
}
export async function body(req,fields){
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')err(415,'json_required');
 if(!req.body||+(req.headers.get('content-length')||0)>8192)err(413,'input_too_large');
 const rd=req.body.getReader(), parts=[];let len=0;
 try{for(;;){const {done,value}=await rd.read();if(done)break;len+=value.length;if(len>8192){await rd.cancel().catch(()=>{});err(413,'input_too_large')}parts.push(value)}}finally{rd.releaseLock()}
 const b=new Uint8Array(len);let off=0;for(const part of parts){b.set(part,off);off+=part.length}
 let v;try{v=JSON.parse(dec.decode(b));}catch{err(400,'invalid_json')}
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!fields.includes(k)))err(400,'invalid_input');return v;
}
export async function reserve(db,bucket,expires,max){
 return !!await q(db,'INSERT INTO manager_budget (bucket,value,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET value=value+1 WHERE value<? RETURNING value',bucket,expires,max).first();
}
export async function session(req,env,at){
 if(!ownerConfigured(env))return null;
 const matches=(req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(TAG+'='));
 if(matches.length!==1)return null;
 const val=matches[0].slice(TAG.length+1);if(!/^[A-Za-z0-9_-]{43}$/.test(val))return null;
 const s=await digest(env,'session',val);
 return await q(env.MANAGER_DB,'SELECT digest FROM manager_sessions WHERE digest=? AND expires>?',s,at).first()?s:null;
}
export async function login(req,env,at){
 if(!ownerConfigured(env))err(503,'workspace_not_configured');
 const b=await body(req,['token']);if(typeof b.token!=='string'||b.token.length>128)err(401,'unauthorized');
 const db=env.MANAGER_DB, win=Math.floor(at/period), ip=req.headers.get('cf-connecting-ip')||'unknown';
 await q(db,'DELETE FROM manager_sessions WHERE expires<=?',at).run();
 await q(db,'DELETE FROM manager_budget WHERE expires<=?',at).run();
 if(!await reserve(db,'login:'+await digest(env,'ip',ip)+':'+win,(win+1)*period,12))err(429,'login_rate_limited');
 const k=await hmac(env.FRIDAY_SESSION_SECRET);
 if(!await crypto.subtle.verify('HMAC',k,await sign(k,['owner',env.FRIDAY_OWNER_TOKEN]),enc.encode(JSON.stringify(['owner',b.token]))))err(401,'unauthorized');
 const t=b64(crypto.getRandomValues(new Uint8Array(32))), d=await digest(env,'session',t);
 const row=await q(db,'INSERT INTO manager_sessions (digest,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM manager_sessions)<16 RETURNING digest',d,at+8*hour).first();
 if(!row)err(429,'session_cap');
 return json({authenticated:true},200,{'Set-Cookie':cookie(t,8*3600)});
}
export async function logout(db,s){await q(db,'DELETE FROM manager_sessions WHERE digest=?',s).run();return json({authenticated:false},200,{'Set-Cookie':cookie('',0)});}
