import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { MASK_ACCESS_ADMIN_PANEL } from "../shared/permissions";

async function digest(key:string) {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,"0")).join("");
}
export async function agentOwner(db:D1Database,key:string) {
  if(!/^ly_[a-f0-9]{64}$/.test(key)) return null;
  return db.prepare(`SELECT owner,permissions FROM ly_agent JOIN user_profile ON userId=owner
    WHERE digest=? AND expires>unixepoch() AND isDeactivated=0 AND suspendUntil<=unixepoch()
    AND permissions>1 AND (permissions & ?)=0`).bind(await digest(key),Number(MASK_ACCESS_ADMIN_PANEL))
    .first<{owner:string;permissions:number}>();
}
const api=new Hono<{Bindings:CloudflareEnv; Variables:AppContextVars}>();
api.get("/",async c=>{
  const user=c.get("user")!;
  const row=await c.env.DB.prepare("SELECT expires,hideReplies FROM ly_agent WHERE owner=?")
    .bind(user.id).first<{expires:number;hideReplies:number}>();
  return c.json({success:true,data:{eligible:user.permissions>1n && !(user.permissions & MASK_ACCESS_ADMIN_PANEL),
    expires:row?.expires||0,hideReplies:!!row?.hideReplies}});
});
api.post("/",async c=>{
  const user=c.get("user")!;
  const body=await c.req.json().catch(()=>null);
  const db=c.env.DB;
  if(body?.action==="issue" && user.permissions>1n && !(user.permissions & MASK_ACCESS_ADMIN_PANEL)){
    const key="ly_"+Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
    const expires=Math.floor(Date.now()/1000)+30*86400;
    await db.prepare(`INSERT INTO ly_agent(owner,digest,expires) VALUES(?,?,?)
      ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest,expires=excluded.expires`)
      .bind(user.id,await digest(key),expires).run();
    return c.json({success:true,data:{key,expires}});
  }
  if(body?.action==="revoke"){
    await db.prepare("UPDATE ly_agent SET digest=NULL,expires=0 WHERE owner=?").bind(user.id).run();
  }else if(body?.action==="filter" && typeof body.hideReplies==="boolean"){
    await db.prepare(`INSERT INTO ly_agent(owner,hideReplies) VALUES(?,?)
      ON CONFLICT(owner) DO UPDATE SET hideReplies=excluded.hideReplies`).bind(user.id,+body.hideReplies).run();
  }else return c.json({success:false,error:{code:"INVALID",message:"无法执行此操作"}},403);
  return c.json({success:true,data:true});
});
export default api;
