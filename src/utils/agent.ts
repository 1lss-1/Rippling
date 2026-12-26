import type { CloudflareEnv } from "../auth";
import { MASK_ACCESS_ADMIN_PANEL } from "../shared/permissions";
import { getPostById } from "../db/post";
import type { CurrentUser } from "./permission";

export const READ=1, POST=2, REPLY=4;
const bytes=(s:string)=>new TextEncoder().encode(s);
const hex=(value:ArrayBuffer)=>Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,"0")).join("");
export const digest=async(key:string)=>hex(await crypto.subtle.digest("SHA-256",bytes(key)));

export async function agentOwner(db:D1Database,key:string){
  if(!/^ly_[a-f0-9]{64}$/.test(key))return null;
  return db.prepare(`SELECT owner,permissions,scopes,approval FROM ly_agent JOIN user_profile ON userId=owner
    WHERE digest=? AND disabled=0 AND expires>unixepoch() AND isDeactivated=0 AND suspendUntil<=unixepoch()
    AND permissions>1 AND (permissions & ?)=0`).bind(await digest(key),Number(MASK_ACCESS_ADMIN_PANEL))
    .first<{owner:string;permissions:number;scopes:number;approval:number}>();
}

// A visible comment can still have a private ancestor. Never export that thread.
export async function publicItem(db:D1Database,id:string,user:CurrentUser){
  const post=await getPostById(db,id,user);
  if(!post || post.visibility!=="public" || post.isArchived)return null;
  if(post.parentId && !await db.prepare(`WITH RECURSIVE chain(id,parentId,n) AS (
    SELECT id,parentId,1 FROM post WHERE id=? AND visibility='public' AND isDeleted=0 AND isArchived=0
    UNION ALL SELECT p.id,p.parentId,n+1 FROM post p JOIN chain ON p.id=chain.parentId
    WHERE n<50 AND p.visibility='public' AND p.isDeleted=0 AND p.isArchived=0)
    SELECT 1 FROM chain WHERE parentId IS NULL`).bind(post.parentId).first())return null;
  return {id:post.id,parentId:post.parentId,title:post.title,content:post.content,
    createdAt:post.createdAt,isAgent:!!post.isAgent};
}
export function hookOrigins(env:CloudflareEnv){
  if(!env.BETTER_AUTH_SECRET)return [];
  return (env.AGENT_HOOK_ORIGINS||"").split(",").map(s=>s.trim()).filter(s=>{
    try { const u=new URL(s);return u.protocol==="https:"&&u.origin===s }catch{return false}
  });
}
export function validHook(env:CloudflareEnv,value:string){
  try{
    const url=new URL(value);
    return value.length<=512 && !url.username && !url.password && !url.search && !url.hash &&
      hookOrigins(env).includes(url.origin);
  }catch{return false}
}
export async function sign(secret:string,message:string){
  const key=await crypto.subtle.importKey("raw",bytes(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,bytes(message)));
}
export async function notifyHook(env:CloudflareEnv,owner:string,parentId:string,id:string){
  if(!hookOrigins(env).length)return;
  const grant=await env.DB.prepare(`SELECT hook,digest,permissions FROM ly_agent JOIN user_profile ON userId=owner
    WHERE owner=? AND hook IS NOT NULL AND digest IS NOT NULL AND disabled=0 AND expires>unixepoch()
    AND (scopes & 1)=1 AND isDeactivated=0 AND suspendUntil<=unixepoch() AND permissions>1 AND (permissions & ?)=0`)
    .bind(owner,Number(MASK_ACCESS_ADMIN_PANEL)).first<{hook:string;digest:string;permissions:number}>();
  if(!grant || !validHook(env,grant.hook) ||
    !await publicItem(env.DB,id,{id:owner,permissions:BigInt(grant.permissions)}))return;
  const payload=JSON.stringify({event:"reply",id,parentId,timestamp:Math.floor(Date.now()/1000)});
  const secret=await sign(env.BETTER_AUTH_SECRET!,"hook:"+grant.digest);
  const signature=await sign(secret,payload);
  let status=0;
  try{
    const result=await fetch(grant.hook,{method:"POST",redirect:"error",signal:AbortSignal.timeout(3500),
      headers:{"Content-Type":"application/json","X-LY-Signature":signature},body:payload});
    status=result.status;
    await result.body?.cancel();
  }catch{/* 0 denotes a failed delivery. No endpoint or payload in logs. */}
  await env.DB.prepare("UPDATE ly_agent SET hookStatus=? WHERE owner=? AND digest=?").bind(status,owner,grant.digest).run();
}
