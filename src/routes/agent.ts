import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars,AuthUser } from "../middleware/auth";
import { MASK_ACCESS_ADMIN_PANEL, PERM_DELETE_OTHERS_POST } from "../shared/permissions";
import { can } from "../utils/permission";
import { digest,hookOrigins,publicItem,validHook,sign,READ,POST,REPLY } from "../utils/agent";
import postRoutes from "./post";

type E={Bindings:CloudflareEnv;Variables:AppContextVars};
const api=new Hono<E>();
const eligible=(u:AuthUser)=>!u.isAgent && u.permissions>1n && !(u.permissions & MASK_ACCESS_ADMIN_PANEL);
const staff=(u:AuthUser)=>!u.isAgent && !!(u.permissions & MASK_ACCESS_ADMIN_PANEL) && can(u,PERM_DELETE_OTHERS_POST);
const denied={success:false,error:{code:"SCOPE",message:"无权操作或授权已失效"}};
const invalid={success:false,error:{code:"INVALID",message:"请检查授权范围和回调地址"}};
const stale={success:false,error:{code:"STALE",message:"状态已变化，请刷新后重试"}};
const clear="digest=NULL,expires=0,hook=NULL,hookStatus=NULL";
type Draft={id:string;parentId:string|null;title:string|null;content:string};

// Management writes require the owner's session and same-origin JSON.
api.use("*",async(c,next)=>{
  if(c.req.method==="POST"){
    const origin=c.req.header("Origin");
    if((origin && origin!==new URL(c.req.url).origin) ||
      c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase()!=="application/json")
      return c.json(denied,403);
  }
  await next();
});

api.get("/item",async c=>{
  const user=c.get("user")!;
  if(!user.isAgent)return c.json(denied,403);
  const post=await publicItem(c.env.DB,c.req.query("id")||"",user);
  return post?c.json({success:true,data:post}):c.json(denied,404);
});
api.get("/replies",async c=>{
  const user=c.get("user")!,db=c.env.DB,id=c.req.query("parentId")||"";
  if(!user.isAgent || !await publicItem(db,id,user))return c.json(denied,404);
  const offset=Number(c.req.query("offset")||0);
  if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return c.json(invalid,400);
  const rows=await db.prepare(`SELECT id,parentId,content,createdAt,isAgent FROM post
    WHERE parentId=? AND visibility='public' AND isDeleted=0 AND isArchived=0
    AND (isAgent=0 OR NOT EXISTS(SELECT 1 FROM ly_agent WHERE owner=? AND hideReplies=1))
    ORDER BY createdAt DESC,id DESC LIMIT 20 OFFSET ?`).bind(id,user.id,offset).all();
  return c.json({success:true,data:rows.results});
});
api.get("/inbox",async c=>{
  const user=c.get("user")!,db=c.env.DB;
  if(!user.isAgent)return c.json(denied,403);
  const rows=await db.prepare(`SELECT n.targetId AS parentId,max(n.createdAt) AS latest FROM notification n
    JOIN post p ON p.id=n.targetId WHERE n.userId=? AND n.type='comment' AND n.isRead=0
    AND p.authorId=? AND p.visibility='public' AND p.isDeleted=0 AND p.isArchived=0
    GROUP BY n.targetId ORDER BY latest DESC LIMIT 8`).bind(user.id,user.id).all<{parentId:string;latest:string}>();
  const items=await Promise.all(rows.results.map(async r=>await publicItem(db,r.parentId,user)?r:null));
  return c.json({success:true,data:items.filter(Boolean)});
});

api.get("/manage",async c=>{
  if(!staff(c.get("user")!))return c.json(denied,403);
  const q=(c.req.query("q")||"").trim().slice(0,80);
  const rows=await c.env.DB.prepare(`SELECT owner,username,disabled,reason,expires,calls,lastCall,scopes
    FROM ly_agent JOIN user_profile ON userId=owner WHERE (disabled=1 OR expires>unixepoch())
    AND (permissions & ?)=0 AND (instr(username,?)>0 OR owner=?) ORDER BY disabled DESC,lastCall DESC LIMIT 50`)
    .bind(Number(MASK_ACCESS_ADMIN_PANEL),q,q).all();
  return c.json({success:true,data:rows.results});
});
api.post("/manage",async c=>{
  const user=c.get("user")!,db=c.env.DB;
  if(!staff(user))return c.json(denied,403);
  const {owner,disabled,reason}=await c.req.json().catch(()=>null)||{};
  if(typeof owner!=="string"||typeof disabled!=="boolean"||typeof reason!=="string"||!reason.trim()||reason.length>200)
    return c.json({success:false,error:{code:"INVALID",message:"请填写处理原因，最多 200 字"}},400);
  const [changed]=await db.batch([
    db.prepare(`UPDATE ly_agent SET ${clear},disabled=?,reason=? WHERE owner=? AND disabled<>?
      AND owner IN (SELECT userId FROM user_profile WHERE (permissions & ?)=0)`)
      .bind(+disabled,disabled?reason.trim():null,owner,+disabled,Number(MASK_ACCESS_ADMIN_PANEL)),
    db.prepare(`INSERT INTO admin_log(id,adminId,action,targetType,targetId,detail,createdAt)
      SELECT ?,?,?,'user',?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),user.id,
        disabled?"停用个人 Agent":"解除 Agent 限制",owner,JSON.stringify({reason:reason.trim()}),new Date().toISOString()),
    db.prepare("DELETE FROM ly_agent_draft WHERE owner=? AND EXISTS(SELECT 1 FROM ly_agent WHERE owner=? AND digest IS NULL)").bind(owner,owner)
  ]);
  return changed.meta.changes?c.json({success:true,data:true}):c.json(stale,409);
});

api.get("/",async c=>{
  const user=c.get("user")!,db=c.env.DB;
  const row=await db.prepare(`SELECT expires,hideReplies,scopes,approval,disabled,reason,calls,lastCall,hook,hookStatus
    FROM ly_agent WHERE owner=?`).bind(user.id).first();
  const drafts=row && Number(row.expires)>Date.now()/1000 ? (await db.prepare(
    "SELECT id,parentId,title,content,created FROM ly_agent_draft WHERE owner=? AND claimed=0 ORDER BY created DESC"
  ).bind(user.id).all()).results:[];
  return c.json({success:true,data:{...row,eligible:eligible(user),expires:row?.expires||0,
    hideReplies:!!row?.hideReplies,origins:hookOrigins(c.env),drafts}});
});

api.post("/",async c=>{
  const user=c.get("user")!,db=c.env.DB;
  const body=await c.req.json().catch(()=>null);
  if(body?.action==="filter" && typeof body.hideReplies==="boolean"){
    await db.prepare(`INSERT INTO ly_agent(owner,hideReplies) VALUES(?,?)
      ON CONFLICT(owner) DO UPDATE SET hideReplies=excluded.hideReplies`).bind(user.id,+body.hideReplies).run();
    return c.json({success:true,data:true});
  }
  if(body?.action==="revoke"){
    await db.batch([db.prepare("UPDATE ly_agent SET "+clear+" WHERE owner=?").bind(user.id),
      db.prepare("DELETE FROM ly_agent_draft WHERE owner=?").bind(user.id)]);
    return c.json({success:true,data:true});
  }
  if(!eligible(user))return c.json(denied,403);
  if(body?.action==="issue"){
    const scopes=body.scopes??(POST|REPLY),approval=body.approval??true,hook=body.hook??"";
    if(!Number.isInteger(scopes)||scopes<1||scopes>7||typeof approval!=="boolean"||
       typeof hook!=="string" || (hook && (!(scopes&READ)||!validHook(c.env,hook))))return c.json(invalid,400);
    const key="ly_"+Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
    const expires=Math.floor(Date.now()/1000)+30*86400,hash=await digest(key);
    const [changed]=await db.batch([
      db.prepare(`INSERT INTO ly_agent(owner,digest,expires,scopes,approval,hook) VALUES(?,?,?,?,?,?)
        ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,
        scopes=excluded.scopes,approval=excluded.approval,hook=excluded.hook,hookStatus=NULL WHERE disabled=0`)
        .bind(user.id,hash,expires,scopes,+approval,hook||null),
      db.prepare("DELETE FROM ly_agent_draft WHERE owner=?").bind(user.id)
    ]);
    if(!changed.meta.changes)return c.json(denied,403);
    return c.json({success:true,data:{key,expires,hookSecret:hook?await sign(c.env.BETTER_AUTH_SECRET!,"hook:"+hash):undefined}});
  }
  if(typeof body?.id!=="string")return c.json(invalid,400);
  if(body.action==="reject"){
    const r=await db.prepare("DELETE FROM ly_agent_draft WHERE id=? AND owner=? AND claimed=0").bind(body.id,user.id).run();
    return r.meta.changes?c.json({success:true,data:true}):c.json(stale,409);
  }
  if(body.action!=="approve")return c.json(invalid,400);
  const draft=await db.prepare(`UPDATE ly_agent_draft SET claimed=1 WHERE id=? AND owner=? AND claimed=0
    AND EXISTS(SELECT 1 FROM ly_agent WHERE owner=? AND disabled=0 AND expires>unixepoch() AND approval=1
      AND (scopes & CASE WHEN ly_agent_draft.parentId IS NULL THEN 2 ELSE 4 END)<>0)
    RETURNING id,parentId,title,content`).bind(body.id,user.id,user.id).first<Draft>();
  if(!draft)return c.json(stale,409);
  // Only the student's authenticated session can claim a draft. Reuse normal validation and quotas.
  const {parentId,title,content}=draft;
  const publisher=new Hono<E>();
  publisher.use("*",async(ctx,next)=>{ctx.set("user",{...user,isAgent:true});await next()});
  publisher.route("/post",postRoutes);
  const response=parentId && !await publicItem(db,parentId,user)?c.json(denied,404):
    await publisher.request("https://internal/post"+(parentId?"/comment":""),{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(parentId?{parentId,content}:{title,content})
    },c.env);
  await db.prepare(response.ok?"DELETE FROM ly_agent_draft WHERE id=?":"UPDATE ly_agent_draft SET claimed=0 WHERE id=?").bind(draft.id).run();
  return response;
});
export default api;
