/**
 * 图片代理 API 路由
 *
 * 路由表（挂载前缀 /api/image）：
 *   GET /?key=images/2025-08/xxx.jpg   从 B2 私有 Bucket 读取图片并透传二进制
 *
 * 背景：
 *   B2 Bucket 为 Private，上传后的 B2 直连 URL 无法公开访问，
 *   因此通过本接口代理读取，前端统一使用 /api/image?key=xxx 地址。
 *
 * 约束：
 *   - 公开接口（帖子图片需游客可见），authMiddleware 为可选认证不影响匿名访问
 *   - key 仅允许 images/ 前缀，禁止 ".." 与反斜杠，防止路径穿越
 *   - 成功时直接返回二进制（不做 JSON 包装），并设置长期缓存
 */

import { getPostById } from "../db/post";
import { can } from "../utils/permission";
import { PERM_ACCESS_ADMIN_PANEL, PERM_DELETE_OTHERS_POST, PERM_VIEW_TICKET } from "../shared/permissions";
import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { NOT_FOUND, INTERNAL_ERROR } from "../utils/errors";
import { getImageFromB2 } from "../utils/b2";

// ============================================================
//  类型定义与常量
// ============================================================

type E = { Bindings: CloudflareEnv; Variables: AppContextVars };

/** 图片代理响应缓存策略：一年 + immutable（对象 key 含 UUID，内容永不变更） */
const IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** 校验对象 key 是否安全：必须 images/ 前缀，且不含路径穿越字符 */
function isSafeImageKey(key: string): boolean {
  return (
    key.startsWith("images/") &&
    !key.includes("..") &&
    !key.includes("\\")
  );
}

const imageRoutes = new Hono<E>();

// ------------------------------------------------------------
//  GET /  — 读取 B2 私有图片（公开，无需登录）
// ------------------------------------------------------------

imageRoutes.get("/", async (c) => {
  let key = c.req.query("key") ?? "";
  const cover=key.startsWith("covers/");
  if(cover){
    if(!await c.env.DB.prepare("SELECT 1 FROM user_profile WHERE coverKey=? AND isDeactivated=0").bind(key).first()) return c.notFound();
    const tag='"'+key+'"';
    c.header("Cache-Control","private, no-cache");
    c.header("ETag",tag);
    if(c.req.header("If-None-Match")===tag)return c.body(null,304);
  }
  const evidence = key.startsWith("evidence/");
  if (evidence) {
    c.header("Cache-Control","private, no-store");
    const user = c.get("user");
    if (!user) return c.notFound();
    const row = await c.env.DB.prepare(`SELECT 1 FROM ly_upload u WHERE objectKey=? AND category='evidence'
      AND (owner=? OR (?=1 AND EXISTS(SELECT 1 FROM ticket WHERE json_valid(extraData)
        AND json_extract(extraData,'$.screenshot')=u.objectKey AND submittedBy=u.owner))
        OR (?=1 AND EXISTS(SELECT 1 FROM ly_report WHERE screenshot=u.objectKey AND reporter=u.owner)))`)
      .bind(key,user.id,+can(user,PERM_VIEW_TICKET),+(can(user,PERM_ACCESS_ADMIN_PANEL) && can(user,PERM_DELETE_OTHERS_POST))).first();
    if (!row) return c.notFound();
  }
  const protectedPhoto = key.startsWith("photos/");
  if (protectedPhoto) {
    c.header("Cache-Control","private, no-store");
    const user = c.get("user");
    if (!user) return c.notFound();
    const row = await c.env.DB.prepare("SELECT owner,postId,thumb FROM ly_photo WHERE key=?")
      .bind(key).first<{owner:string;postId:string|null;thumb:string}>();
    if (!row) return c.notFound();
    if (row.postId) {
      const post = await getPostById(c.env.DB,row.postId,user);
      if (!post || !post.content.includes("/api/image?key="+encodeURIComponent(key))) return c.notFound();
    } else if (row.owner !== user.id && !await c.env.DB.prepare(
      "SELECT 1 FROM block WHERE icon=? AND isDeleted=0 AND isArchived=0"
    ).bind("/api/image?key="+encodeURIComponent(key)).first()) return c.notFound();
    if (c.req.query("size")==="small") key=row.thumb;
  }

  // key 安全校验：非空 + images/ 前缀 + 无穿越字符（不合法统一按 404 处理，避免探测）
  if (!cover && !evidence && !protectedPhoto && !isSafeImageKey(key)) {
    return c.json(
      { success: false, error: { code: NOT_FOUND.code, message: NOT_FOUND.message } },
      NOT_FOUND.statusCode as any
    );
  }

  let image: { body: ArrayBuffer; contentType: string } | null;
  try {
    image = await getImageFromB2(key, c.env);
  } catch (err) {
    console.error("[Image] B2 read failed:", err);
    return c.json(
      {
        success: false,
        error: { code: INTERNAL_ERROR.code, message: "图片加载失败，请稍后重试" },
      },
      INTERNAL_ERROR.statusCode as any
    );
  }

  // B2 中不存在该对象 → 统一 404 响应
  if (!image) {
    return c.json(
      { success: false, error: { code: NOT_FOUND.code, message: NOT_FOUND.message } },
      NOT_FOUND.statusCode as any
    );
  }

  // 直接返回二进制内容（不做 JSON 包装）
  return c.body(image.body, 200, {
    "Content-Type": image.contentType,
    "Cache-Control": cover?"private, no-cache":evidence || protectedPhoto ? "private, no-store" : IMAGE_CACHE_CONTROL,
    "X-Content-Type-Options":"nosniff",
  });
});

export default imageRoutes;
