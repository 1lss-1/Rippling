/**
 * 认证中间件
 *
 * 职责：
 *   1. 调用 Better Auth 的 getSession 验证请求 Cookie
 *   2. 验证成功后从 user_profile 表读取权限掩码
 *   3. 将 user 信息（id, permissions）设置到 context
 *   4. 验证失败或未登录，设置 user = null
 */

import { agentOwner } from "../routes/agent";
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
    if(c.req.method!=="POST" || !["/api/post","/api/post/comment"].includes(c.req.path))
      return c.json({success:false,error:{code:"SCOPE",message:"个人 Agent 只能发帖和回复"}},403);
    const owner=await agentOwner(c.env.DB,header.slice(7));
    if(!owner) return c.json({success:false,error:{code:"TOKEN",message:"授权无效或已到期"}},401);
    const body=await c.req.json().catch(()=>null);
    const allowed=c.req.path==="/api/post"?["title","content"]:["parentId","content"];
    if(!body || typeof body.content!=="string" || !body.content.trim() ||
      (allowed.includes("parentId") && typeof body.parentId!=="string") ||
      Object.keys(body).some(k=>!allowed.includes(k)) || /!\[|<img/i.test(body.content))
      return c.json({success:false,error:{code:"INVALID",message:"请使用实名文字发帖或回复"}},400);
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
    if (!appeal && !receipt) return c.json({ success:false, error:{ code:"SUSPENDED",
      message:"账号已限时封禁，至北京时间 " + new Date(profile.suspendUntil*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"}) + "。可在反馈中心申诉。" } },403);
  }
  c.set("user", {
    id: sessionData.user.id,
    permissions: suspended ? 1n : BigInt(profile.permissions),
  });

  await next();
});
