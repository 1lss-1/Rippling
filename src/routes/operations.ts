import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { can } from "../utils/permission";
import { PERM_EDIT_DATABASE, PERM_CREATE_POST } from "../shared/permissions";

const ops = new Hono<{ Bindings: CloudflareEnv; Variables: AppContextVars }>();
const denied = {
  success: false,
  error: { code: "DENIED", message: "当前账号无此权限" },
};
const conflict = {
  success: false,
  error: {
    code: "CONFLICT",
    message: "申请状态已改变或名称已使用，请刷新核对",
  },
};
const valid = (s: unknown, max = 80): s is string =>
  typeof s === "string" && !!s.trim() && s.length <= max;

ops.get("/privacy", async (c) => {
  const peer = c.req.query("peer") || "";
  const rule = await c.env.DB.prepare(
    "SELECT 1 FROM ly_dm_rule WHERE account=? AND peer=?",
  )
    .bind(c.get("user")!.id, peer)
    .first();
  return c.json({ success: true, data: { blocked: !!rule } });
});
ops.post("/privacy", async (c) => {
  const { peer, blocked } = (await c.req.json().catch(() => null)) || {};
  const u = c.get("user")!;
  if (
    typeof peer !== "string" ||
    peer.length > 128 ||
    peer === u.id ||
    typeof blocked !== "boolean"
  )
    return c.json(conflict, 400);
  await c.env.DB.prepare(
    blocked
      ? "INSERT OR IGNORE INTO ly_dm_rule VALUES(?,?)"
      : "DELETE FROM ly_dm_rule WHERE account=? AND peer=?",
  )
    .bind(u.id, peer)
    .run();
  return c.json({ success: true, data: { blocked } });
});

ops.get("/clubs", async (c) => {
  const db = c.env.DB,
    u = c.get("user")!,
    admin = can(u, PERM_EDIT_DATABASE);
  const directory = await db
    .prepare(
      `SELECT d.id,d.name,d.blockId,
 CASE WHEN t.applicant=? AND t.state='approved' AND datetime(t.expires)>datetime('now') THEN t.expires END AS expires,
 EXISTS(SELECT 1 FROM ly_leader l WHERE l.id=d.blockId AND l.ownerId=?) AS active
 FROM ly_directory d LEFT JOIN ly_application t ON d.currentTerm=t.id ORDER BY d.name`,
    )
    .bind(u.id, u.id)
    .all();
  const records = await db
    .prepare(
      `SELECT a.id,d.name,a.step,a.state,a.reason,a.created,a.description FROM ly_application a JOIN ly_directory d ON d.id=a.club WHERE a.applicant=? ORDER BY a.rowid DESC LIMIT 50`,
    )
    .bind(u.id)
    .all();
  const pending = admin
    ? (
        await db
          .prepare(
            `SELECT a.id,d.name,a.step,a.description,p.username,a.applicant,d.blockId FROM ly_application a JOIN ly_directory d ON d.id=a.club JOIN user_profile p ON a.applicant=p.userId WHERE a.state='pending' AND a.applicant<>? AND p.isDeactivated=0 ORDER BY a.rowid LIMIT 50`,
          )
          .bind(u.id)
          .all()
      ).results
    : [];
  return c.json({
    success: true,
    data: {
      admin,
      directory: directory.results,
      records: records.results,
      pending,
    },
  });
});
ops.post("/clubs", async (c) => {
  const db = c.env.DB,
    u = c.get("user")!;
  const { action, id, description, expires } =
    (await c.req.json().catch(() => null)) || {};
  const ok = () => c.json({ success: true, data: true });
  if (action === "verify" || action === "create") {
    if (!can(u, PERM_CREATE_POST)) return c.json(denied, 403);
    if (!valid(id) || !valid(description, 300)) return c.json(conflict, 400);
    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO ly_application(id,club,applicant,step,term,description)
    SELECT ?,d.id,?,?,d.currentTerm,? FROM ly_directory d LEFT JOIN ly_application t ON t.id=d.currentTerm
    WHERE d.id=? AND (?='verify' OR (t.applicant=? AND t.state='approved' AND datetime(t.expires)>datetime('now')
    AND NOT EXISTS(SELECT 1 FROM ly_leader l WHERE l.id=d.blockId AND l.ownerId=?)))`,
      )
      .bind(
        crypto.randomUUID(),
        u.id,
        action,
        description.trim(),
        id,
        action,
        u.id,
        u.id,
      )
      .run();
    return result.meta.changes ? ok() : c.json(conflict, 409);
  }
  if (!can(u, PERM_EDIT_DATABASE)) return c.json(denied, 403);
  if (action === "register" && valid(description, 40)) {
    const res = await db
      .prepare("INSERT OR IGNORE INTO ly_directory(id,name) VALUES(?,?)")
      .bind(crypto.randomUUID(), description.trim())
      .run();
    return res.meta.changes ? ok() : c.json(conflict, 409);
  }
  if (!valid(id)) return c.json(conflict, 400);
  if (action === "revoke") {
    await db.batch([
      db
        .prepare(
          "DELETE FROM ly_club WHERE blockId=(SELECT blockId FROM ly_directory WHERE id=?)",
        )
        .bind(id),
      db
        .prepare(
          "UPDATE ly_application SET state='expired' WHERE club=? AND (state='pending' OR id=(SELECT currentTerm FROM ly_directory WHERE id=?))",
        )
        .bind(id, id),
      db
        .prepare(
          "UPDATE block_member SET role='member',permissions=4159 WHERE role='owner' AND blockId=(SELECT blockId FROM ly_directory WHERE id=?)",
        )
        .bind(id),
      db
        .prepare("UPDATE ly_directory SET currentTerm=NULL WHERE id=?")
        .bind(id),
    ]);
    return ok();
  }
  if (action === "decline" && valid(description, 300)) {
    const done = await db
      .prepare(
        "UPDATE ly_application SET state='declined',reason=?,reviewer=? WHERE id=? AND state='pending' AND applicant<>?",
      )
      .bind(description.trim(), u.id, id, u.id)
      .run();
    return done.meta.changes ? ok() : c.json(conflict, 409);
  }
  if (action !== "approve") return c.json(conflict, 400);
  const date =
    typeof expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expires)
      ? expires
      : null;
  try {
    const result = await db
      .prepare(
        `UPDATE ly_application SET state='approved',reviewer=?,expires=CASE WHEN step='verify' THEN datetime(?,'+16 hours') ELSE NULL END
   WHERE id=? AND applicant<>? AND state='pending' AND EXISTS(SELECT 1 FROM user_profile WHERE userId=applicant AND isDeactivated=0 AND permissions>1)
   AND ((step='verify' AND datetime(?,'+16 hours')>datetime('now') AND date(?,'+0 days')=?)
   OR (step='create' AND EXISTS(SELECT 1 FROM ly_application t JOIN ly_directory d ON t.id=d.currentTerm
    WHERE d.id=ly_application.club AND t.id=ly_application.term AND t.applicant=ly_application.applicant AND t.state='approved' AND datetime(t.expires)>datetime('now'))))`,
      )
      .bind(u.id, date, id, u.id, date, date, date)
      .run();
    return result.meta.changes ? ok() : c.json(conflict, 409);
  } catch (e) {
    if (String(e).match(/constraint|expired term|inactive block/i))
      return c.json(conflict, 409);
    throw e;
  }
});
ops.get("/maintenance", async (c) => {
  if (!can(c.get("user")!, PERM_EDIT_DATABASE)) return c.json(denied, 403);
  const db = c.env.DB;
  const stats = await db
    .prepare(
      `SELECT (SELECT count(*) FROM ly_leader) AS leaders,
 (SELECT count(*) FROM ly_application WHERE state='pending') AS requests,
 (SELECT count(*) FROM ly_case WHERE state IN ('open','second','appeal')) AS waiting,
 count(*) AS photos,coalesce(sum(bytes),0) AS bytes,count(*)-count(bytes) AS unknown,
 count(CASE WHEN postId IS NULL AND NOT EXISTS(SELECT 1 FROM block WHERE icon='/api/image?key='||replace(ly_photo.key,'/','%2F')) AND created<datetime('now','-1 day') THEN 1 END) AS unattached FROM ly_photo`,
    )
    .first();
  const weeks = await db
    .prepare(
      `WITH RECURSIVE w(week,n) AS (SELECT date('now','+8 hours','-6 days','weekday 1'),0 UNION ALL SELECT date(week,'-7 days'),n+1 FROM w WHERE n<5)
 SELECT week,coalesce(photos,0) photos,coalesce(bytes,0) bytes FROM w LEFT JOIN ly_usage USING(week) ORDER BY week`,
    )
    .all();
  return c.json({ success: true, data: { stats, weeks: weeks.results } });
});
export default ops;
