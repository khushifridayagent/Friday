import {evidenceGet,normalizeTarget} from './github.mjs';
import {err,q} from './auth.mjs';

function valid(path,digest){
 return typeof path==='string' && path.length<=180 &&
   path.split('/').every(s=>/^[A-Za-z0-9_.-]{1,80}$/.test(s)&&s!=='.'&&s!=='..') &&
   typeof digest==='string' && /^[0-9a-f]{64}$/.test(digest);
}

export async function setGoal(db,id,{path,digest,version},at){
 if(!Number.isSafeInteger(version)||version<0||
    !(valid(path,digest)||(path===null&&digest===null&&version>0)))err(400,'invalid_goal');
 const row=await q(db,`INSERT INTO manager_goals(target,version,path,digest,changed_ms)
 SELECT id,?,?,?,? FROM manager_projects WHERE id=? AND rev=?
 ON CONFLICT(target) DO UPDATE SET version=excluded.version,path=excluded.path,
 digest=excluded.digest,changed_ms=excluded.changed_ms RETURNING version`,
 version+1,path,digest,at,id,version).first();
 if(!row)err(409,'stale_goal');
 return row;
}

export async function verifyFile(project,obs,goal,options){
 const target=normalizeTarget({id:project.id,repo:project.repo,branch:project.branch,workflow:project.workflow});
 if(!target || !valid(goal.path,goal.digest) || obs.status!=='pass' ||
    typeof obs.headSha!=='string'|| !/^[a-f0-9]{40}$/.test(obs.headSha))return null;
 const {path,digest,version}=goal;
 const result=(state,actual=null)=>({version,path,digest,state,actual,revision:project.revision});
 const file=await evidenceGet('https://api.github.com/repos/'+target.repo+'/contents/'+path+'?ref='+obs.headSha,options);
 if(file?.type!=='file'||file.path!==path||file.submodule_git_url||file.target||
    file.encoding!=='base64'||typeof file.content!=='string'||
    !Number.isSafeInteger(file.size)||file.size<1||file.size>393216)return result('unavailable');
 try{
   const content=file.content.replace(/[\r\n]/g,'');
   const binary=atob(content);
   if(binary.length!==file.size||btoa(binary)!==content)return result('unavailable');
   const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
   const hash=await crypto.subtle.digest('SHA-256',bytes);
   const actual=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
   return result(actual===digest?'matched':'mismatch',actual);
 }catch{return result('unavailable');}
}
