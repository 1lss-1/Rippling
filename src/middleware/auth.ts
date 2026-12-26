/**
 * 认证中间件
 *
 * 职责：
 *   1. 调用 Better Auth 的 getSession 验证请求 Cookie
 *   2. 验证成功后从 user_profile 表读取权限掩码
 *   3. 将 user 信息（id, permissions）设置到 context
 *   4. 验证失败或未登录，设置 user = null
 */

import { agentOwner,READ,POST,REPLY,publicItem,digest } from "../utils/agent";
import { checkRateLimit } from "../utils/rate-limit";
import { createMiddleware } from "hono/factory";
import type { CloudflareEnv } from "../auth";
import { createAuth } from "../auth";

/** 认证用户信息（挂载到 context 上） */
export interface AuthUser {
  isAgent?: boolean;
  /** 用户 ID（Better Auth user.id） */
  id: string;
  /** 权限掩码（从 user_profile.permissions 读取） */
  permissions: bigint;
}

/** Better Auth 的 getSession 返回体（形状由库决定，这里只用到 user/session 两个字段） */
export type BetterAuthSession = {
  user?: { id?: string; name?: string; email?: string; image?: string | null };
  session?: { id?: string; token?: string; expiresAt?: string };
} | null;

/** Hono context 变量类型 */
export interface AppContextVars {
  user: AuthUser | null;
  /** 原始会话（bootstrap 一次性返回给前端，省掉一次 /api/auth/get-session） */
  authSession: BetterAuthSession;
  deviceId: string | null;
}

/**
 * 认证中间件
 *
 * 调用 Better Auth getSession 验证 Cookie，
 * 然后从 D1 读取 user_profile.permissions。
 */
export const authMiddleware = createMiddleware<{
  Variables: AppContextVars;
  Bindings: CloudflareEnv;
}>(async (c, next) => {
  const header=c.req.header("Authorization")||"";
  if(/^Bearer ly_/i.test(header)){
    c.header("Cache-Control","private, no-store");
    const path=c.req.path;
    const scope=c.req.method==="GET" && ["/api/campus/agent/item","/api/campus/agent/replies","/api/campus/agent/inbox"].includes(path)
      ? READ : c.req.method!=="POST" ? 0 : path==="/api/post" ? POST : path==="/api/post/comment" ? REPLY : 0;
    const forbidden={success:false,error:{code:"SCOPE",message:"未授权此操作"}};
    if(!scope)return c.json(forbidden,403);
    const key=header.slice(7);
    const owner=await agentOwner(c.env.DB,key);
    if(!owner)return c.json({success:false,error:{code:"TOKEN",message:"授权无效或已到期"}},401);
    if(!(owner.scopes & scope))return c.json(forbidden,403);
    if(checkRateLimit(owner.owner,"agent",60,30).limited)
      return c.json({success:false,error:{code:"LIMIT",message:"请求过于频繁"}},429);
    const db=c.env.DB;
    const hash=await digest(key);
    const counted=await db.prepare("UPDATE ly_agent SET calls=calls+1,lastCall=unixepoch() WHERE digest=? AND disabled=0").bind(hash).run();
    if(!counted.meta.changes)return c.json(forbidden,403);
    if(scope!==READ){
      const body=await c.req.json().catch(()=>null);
      const allowed=scope===POST?["title","content"]:["parentId","content"];
      if(!body || typeof body.content!=="string" || !body.content.trim() || body.content.length>(scope===POST?1000:300)
        || (scope===REPLY && (typeof body.parentId!=="string" || !body.parentId || body.parentId.length>128))
        || (body.title!==undefined && (typeof body.title!=="string" || body.title.length>100))
        || Object.keys(body).some(k=>!allowed.includes(k)) || /!\[|<img/i.test(body.content))
        return c.json({success:false,error:{code:"INVALID",message:"请检查实名文字内容和长度"}},400);
      if(scope===REPLY && !await publicItem(db,body.parentId,{id:owner.owner,permissions:BigInt(owner.permissions)}))
        return c.json(forbidden,403);
      if(owner.approval){
        const id=crypto.randomUUID();
        const result=await db.prepare(`INSERT INTO ly_agent_draft(id,owner,parentId,title,content)
          SELECT ?,owner,?,?,? FROM ly_agent WHERE digest=? AND disabled=0 AND approval=1
          AND (SELECT count(*) FROM ly_agent_draft WHERE owner=?)<20`)
          .bind(id,body.parentId??null,body.title??null,body.content,hash,owner.owner).run();
        if(!result.meta.changes)return c.json({success:false,error:{code:"FULL",message:"请先处理待确认草稿"}},409);
        return c.json({success:true,data:{draftId:id,pending:true}},202);
      }
    }
    c.set("authSession",null);
    c.set("user",{id:owner.owner,permissions:BigInt(owner.permissions),isAgent:true});
    return next();
  }
  const auth = createAuth(c.env);

  // 调用 Better Auth 验证 session（自动从 Cookie 读取 token）
  const sessionData = (await auth.api.getSession({
    headers: c.req.raw.headers,
  })) as BetterAuthSession;

  c.set("authSession", sessionData ?? null);

  if (!sessionData?.user?.id) {
    c.set("user", null);
    await next();
    return;
  }

  // 从 user_profile 表读取权限掩码 + 注销状态
  const profile = await c.env.DB
    .prepare("SELECT permissions, suspendUntil, isDeactivated FROM user_profile WHERE userId = ?")
    .bind(sessionData.user.id)
    .first<{ permissions: number; suspendUntil:number; isDeactivated: number | null }>();

  if (!profile) {
    // 理论上不应发生（注册时已创建 profile），安全降级
    console.warn(
      `[Auth] user_profile not found for userId=${sessionData.user.id}, falling back to null`
    );
    c.set("user", null);
    await next();
    return;
  }

  // 已注销账号无法登录（账号注销工单批准后 isDeactivated = 1）
  if (profile.isDeactivated) {
    c.set("user", null);
    await next();
    return;
  }

  const suspended = profile.suspendUntil > Date.now()/1000 && !(profile.permissions & 65536);
  if (suspended && !["GET","HEAD","OPTIONS"].includes(c.req.method)) {
    const appeal = c.req.path === "/api/ticket" && c.req.method === "POST" &&
      (await c.req.json().catch(() => null))?.type === "appeal";
    const receipt=(c.req.path==="/api/notification/read-all" && c.req.method==="POST") ||
      (c.req.path==="/api/notification" && c.req.method==="DELETE");
    const revoke=c.req.path==="/api/campus/agent" && c.req.method==="POST" && (await c.req.json().catch(()=>null))?.action==="revoke";
    if (!appeal && !receipt && !revoke) return c.json({ success:false, error:{ code:"SUSPENDED",
      message:"账号已限时封禁，至北京时间 " + new Date(profile.suspendUntil*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"}) + "。可在反馈中心申诉。" } },403);
  }
  c.set("user", {
    id: sessionData.user.id,
    permissions: suspended ? 1n : BigInt(profile.permissions),
  });

  await next();
});
