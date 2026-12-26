/**
 * 图片上传 API 路由
 *
 * 路由表（挂载前缀 /api/upload）：
 *   POST /image   上传图片到 Backblaze B2（需 upload_image 权限）
 *
 * 约束：
 *   - multipart/form-data，字段名 file
 *   - 仅允许 jpeg / png / webp / gif
 *   - 大小上限 2MB（超过提示前端压缩后再传）
 *   - 内存频率限制：每用户每小时 50 次
 *
 * 返回地址说明：
 *   B2 Bucket 为 Private，上传成功后返回代理地址 /api/image?key=对象key，
 *   而非 B2 直连 URL（见 src/routes/image.ts）。
 */

import { reserveUpload } from "../db/uploadLimit";
import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { ROLE_SUPER_ADMIN, PERM_UPLOAD_IMAGE } from "../shared/permissions";
import { VALIDATION_ERROR, RATE_LIMITED, INTERNAL_ERROR } from "../utils/errors";
import { checkRateLimit } from "../utils/rate-limit";
import { uploadImageToB2, ALLOWED_IMAGE_TYPES } from "../utils/b2";
import { generateUUID } from "../utils/uuid";
import { nowISO } from "../utils/time";

// ============================================================
//  类型定义与常量
// ============================================================

type E = { Bindings: CloudflareEnv; Variables: AppContextVars };

/** 图片大小上限：2MB */
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

const uploadRoutes = new Hono<E>();

// ------------------------------------------------------------
//  POST /image  — 上传图片（multipart/form-data）
// ------------------------------------------------------------

uploadRoutes.post("/:kind{image|evidence}", requirePermission(PERM_UPLOAD_IMAGE), async (c) => {
  const user = c.get("user")!;

  // 频率限制：每小时 50 次
  const rate = checkRateLimit(user.id, "upload_image", 3600, 50);
  if (rate.limited) {
    return c.json(
      { success: false, error: { code: RATE_LIMITED.code, message: "上传过于频繁，请稍后再试" } },
      RATE_LIMITED.statusCode as any
    );
  }

  // 解析 multipart 表单
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json(
      { success: false, error: { code: VALIDATION_ERROR.code, message: "请求格式错误，需为 multipart/form-data" } },
      VALIDATION_ERROR.statusCode as any
    );
  }

  const entry = formData.get("file");
  // 稳定版 @cloudflare/workers-types 将 FormData.get 类型收窄为 string | null，
  // 但运行时 multipart 文件字段实际为 File，需下方断言还原
  if (!entry || typeof entry === "string") {
    return c.json(
      { success: false, error: { code: VALIDATION_ERROR.code, message: "缺少文件字段 file" } },
      VALIDATION_ERROR.statusCode as any
    );
  }
  const file = entry as unknown as File;

  // 类型校验（白名单）
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return c.json(
      { success: false, error: { code: VALIDATION_ERROR.code, message: "仅支持 JPEG / PNG / WebP / GIF 图片" } },
      VALIDATION_ERROR.statusCode as any
    );
  }

  // 大小校验：超过 2MB 提示前端压缩
  if (file.size > MAX_IMAGE_SIZE) {
    return c.json(
      { success: false, error: { code: VALIDATION_ERROR.code, message: "图片超过 2MB，请压缩后再上传" } },
      VALIDATION_ERROR.statusCode as any
    );
  }

  // B2 图床未配置：提前返回友好提示（避免签名报错堆栈）
  if (
    !c.env.B2_BUCKET_NAME ||
    !c.env.B2_ACCESS_KEY_ID ||
    !c.env.B2_SECRET_ACCESS_KEY ||
    !c.env.B2_ENDPOINT
  ) {
    return c.json(
      {
        success: false,
        error: {
          code: "IMAGE_HOST_NOT_CONFIGURED",
          message: "图床未配置，暂无法上传图片",
        },
      },
      400
    );
  }

  const cover=c.req.param("kind")==="image" && c.req.query("scope")==="cover";
  if(cover && file.size>512*1024)return c.json({success:false,error:{code:"SIZE",message:"封面不能超过 512 KiB"}},400);
  const postPhoto = c.req.param("kind") === "image" && c.req.query("scope") === "post";
  const thumbnail = formData.get("thumbnail") as unknown as File | null;
  const evidence = c.req.param("kind") === "evidence";
  if ((evidence && file.size > 512 * 1024) || (postPhoto && (file.size > 1536 * 1024 || (thumbnail && thumbnail.size > 256 * 1024)))) {
    return c.json({success:false,error:{code:"TOO_LARGE",message:evidence ? "反馈截图不能超过 512 KiB" : "照片不能超过 1.5 MiB，预览图不能超过 256 KiB"}},400);
  }
  if (cover || postPhoto || evidence) {
    for (const part of postPhoto ? [file, thumbnail] : [file]) {
      if (!part || part.type !== "image/jpeg" || !part.size || part.size > MAX_IMAGE_SIZE) {
        return c.json({success:false,error:{code:"INVALID_IMAGE",message:"需要有效的照片和缩略图"}},400);
      }
      const bytes = new Uint8Array(await part.arrayBuffer());
      if (bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 || bytes.at(-2)!==255 || bytes.at(-1)!==217 ||
          bytes.some((b,i)=>b===255 && bytes[i+1]===225)) {
        return c.json({success:false,error:{code:"INVALID_IMAGE",message:"图片格式或元数据不符合要求"}},400);
      }
    }
  }

  const reservation = await reserveUpload(c.env.DB, user.id, evidence, user.permissions===ROLE_SUPER_ADMIN);
  if (!reservation) return c.json({success:false,error:{code:"WEEKLY_LIMIT",
    message: evidence ? "本周已上传 3 张反馈截图，周一零点恢复额度" : "本周已上传 6 张图片，周一零点恢复额度"}},429);
  // 上传到 B2
  let result: { url: string; key: string };
  try {
    result = await uploadImageToB2(file, c.env, cover?"covers":evidence ? "evidence" : postPhoto ? "photos" : "images");
    if(cover) await c.env.DB.prepare("UPDATE user_profile SET coverKey=?,updatedAt=? WHERE userId=?")
      .bind(result.key,nowISO(),user.id).run();
    if (evidence) await c.env.DB.prepare("UPDATE ly_upload SET objectKey=? WHERE id=?")
      .bind(result.key,reservation).run();
    if (postPhoto && thumbnail) {
      const thumb = await uploadImageToB2(thumbnail,c.env,"thumbs");
      await c.env.DB.prepare("INSERT INTO ly_photo(key,owner,thumb,bytes) VALUES(?,?,?,?)")
        .bind(result.key,user.id,thumb.key,file.size+thumbnail.size).run();
    }
  } catch (err) {
    await c.env.DB.prepare("DELETE FROM ly_upload WHERE id=?").bind(reservation).run();
    console.error("[Upload] B2 upload failed:", err);
    return c.json({success:false,error:{code:INTERNAL_ERROR.code,message:"图片上传失败，请稍后再试"}},500);
  }

  // B2 Bucket 私有，直连 URL 无法公开访问，统一返回同域代理地址
  const url = `/api/image?key=${encodeURIComponent(result.key)}`;

  // 记录到 user_log（可选审计项，不阻塞主流程）
  await c.env.DB.prepare(
    "INSERT INTO user_log (id, userId, action, detail, createdAt) VALUES (?, ?, 'upload_image', ?, ?)"
  )
    .bind(generateUUID(), user.id, JSON.stringify({ url }), nowISO())
    .run()
    .catch((err) => console.error("[Upload] user_log write failed:", err));

  return c.json({ success: true, data: { url } });
});

uploadRoutes.delete("/cover",async c=>{
  const user=c.get("user");
  if(!user)return c.notFound();
  await c.env.DB.prepare("UPDATE user_profile SET coverKey=NULL,updatedAt=? WHERE userId=?").bind(nowISO(),user.id).run();
  return c.json({success:true,data:true});
});
export default uploadRoutes;
