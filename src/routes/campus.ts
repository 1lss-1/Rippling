import agent from "./agent";
import operations from "./operations";
import { ownsEvidence } from "../db/uploadLimit";
import { Hono } from "hono";
import type { CloudflareEnv } from "../auth";
import type { AppContextVars } from "../middleware/auth";
import { getPostById } from "../db/post";
import { can, type CurrentUser } from "../utils/permission";
import {
  PERM_ACCESS_ADMIN_PANEL, PERM_VIEW_TICKET,
  PERM_DELETE_OTHERS_POST,
  PERM_EDIT_DATABASE,
  PERM_SUBMIT_REPORT,
  PERM_SUBMIT_APPEAL,
} from "../shared/permissions";
import { checkRateLimit } from "../utils/rate-limit";

const api = new Hono<{ Bindings: CloudflareEnv; Variables: AppContextVars }>();
const reviewer = (u: CurrentUser) =>
  can(u, PERM_ACCESS_ADMIN_PANEL) && can(u, PERM_DELETE_OTHERS_POST);
const denied = {
  success: false,
  error: { code: "UNAVAILABLE", message: "内容不可用或权限已变更" },
};
const stale = {
  success: false,
  error: { code: "CONFLICT", message: "状态已变化，请刷新后再试" },
};

api.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  if (!c.get("user")) return c.json(denied, 403);
  await next();
});

api.route("/agent", agent);
api.route("/", operations);

// Only public identifiers and the time limit. Never return account records.
const studentScope = "isDeactivated=0 AND (permissions & 65536)=0 AND permissions>1 AND userId<>?";
api.get("/students", async c => {
  const u=c.get("user")!;
  if(!reviewer(u)) return c.json(denied,403);
  const term=(c.req.query("search")||"").trim().slice(0,80);
  const rows=await c.env.DB.prepare(`SELECT userId,username,suspendUntil FROM user_profile
    WHERE ${studentScope} AND (instr(username,?)>0 OR userId=?)
    ORDER BY suspendUntil DESC,username LIMIT 40`).bind(u.id,term,term).all();
  return c.json({success:true,data:rows.results});
});
api.post("/suspension", async c=>{
  const u=c.get("user")!, db=c.env.DB;
  if(!reviewer(u)) return c.json(denied,403);
  const {userId,hours,reason}=await c.req.json().catch(()=>null)||{};
  if(typeof userId!=="string" || ![0,1,24,72,168,720].includes(hours) ||
     typeof reason!=="string" || !reason.trim() || reason.length>200) return c.json(denied,400);
  const until=hours ? Math.floor(Date.now()/1000)+hours*3600 : 0;
  const [result]=await db.batch([
    db.prepare(`UPDATE user_profile SET suspendUntil=? WHERE userId=? AND ${studentScope}
      AND (? > 0 OR suspendUntil>unixepoch())`).bind(until,userId,u.id,hours),
    db.prepare(`INSERT INTO admin_log(id,adminId,action,targetType,targetId,detail,createdAt)
      SELECT ?,?,?,'user',?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),u.id,
       hours?"限时封禁":"解除封禁",userId,JSON.stringify({hours,until,reason:reason.trim()}),new Date().toISOString())
  ]);
  if(!result.meta.changes) return c.json(stale,409);
  return c.json({success:true,data:true});
});
const livePost = "visibility='public' AND parentId IS NULL AND isDeleted=0 AND isArchived=0";
api.get("/announcement",async c=>{
  if (!reviewer(c.get("user")!)) return c.json(denied,403);
  const data=await c.env.DB.prepare(`SELECT id,title,content FROM post
    WHERE id=(SELECT postId FROM ly_announcement) AND blockId IS NULL AND ${livePost}`).first();
  return c.json({success:true,data});
});

api.post("/announcement", async c=>{
  const u=c.get("user")!,db=c.env.DB;
  if (!reviewer(u)) return c.json(denied,403);
  const {title,content,remove,images=[]}=await c.req.json().catch(()=>null)||{};
  const now=new Date().toISOString();
  const audit=db.prepare(`INSERT INTO admin_log(id,adminId,action,targetType,targetId,detail,createdAt)
    SELECT ?,?,?,'post',?,NULL,? WHERE changes()=1`);
  if(typeof remove==='string'){
    const [r]=await db.batch([
      db.prepare("DELETE FROM ly_announcement WHERE postId=?").bind(remove),
      audit.bind(crypto.randomUUID(),u.id,"取消首页公告",remove,now)
    ]);
    if(!r.meta.changes) return c.json(stale,409);
    return c.json({success:true,data:true});
  }
  if(typeof title!=="string" || !title.trim() || title.length>60 || typeof content!=="string" ||
     !content.trim() || content.length>500 || /!\[|<|\/api\/image/i.test(content)) return c.json(denied,400);
  if(!Array.isArray(images)||images.length>6||new Set(images).size!==images.length||
    !images.every(url=>typeof url==="string"&&/^\/api\/image\?key=photos%2F[\w%.-]+$/.test(url)))return c.json(denied,400);
  const keys=images.map(url=>new URL(url,"https://local").searchParams.get("key")!);
  const body=[content.trim(),...images.map(url=>"![公告配图]("+url+")")].join("\n");
  const id=crypto.randomUUID();
  try{await db.batch([
    db.prepare(`INSERT INTO post(id,authorId,title,content,createdAt,updatedAt)
      SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM ly_photo WHERE owner=? AND postId IS NULL
      AND key IN (SELECT value FROM json_each(?)))=?`)
      .bind(id,u.id,title.trim(),body,now,now,u.id,JSON.stringify(keys),keys.length),
    db.prepare("UPDATE ly_photo SET postId=? WHERE owner=? AND postId IS NULL AND key IN (SELECT value FROM json_each(?))")
      .bind(id,u.id,JSON.stringify(keys)),
    db.prepare("INSERT OR REPLACE INTO ly_announcement(slot,postId) VALUES(1,?)").bind(id),
    audit.bind(crypto.randomUUID(),u.id,"发布首页公告",id,now)
  ]);}catch(e){
    if(String(e).includes("FOREIGN KEY"))return c.json(stale,409);
    throw e;
  }
  return c.json({success:true,data:{id}});
});

api.post("/distribution",async c=>{
  const u=c.get("user")!,db=c.env.DB;
  if(!can(u,PERM_EDIT_DATABASE)) return c.json(denied,403);
  const {id,direction,hours}=await c.req.json().catch(()=>null)||{};
  if(typeof id!=="string" || ![-1,0,1].includes(direction) || ![6,24,72].includes(hours)) return c.json(denied,400);
  if(!await getPostById(db,id,u))return c.json(denied,404);
  const [r]=await db.batch([
    direction ? db.prepare(`INSERT OR REPLACE INTO ly_distribution(postId,direction,expires)
      SELECT id,?,unixepoch()+? FROM post WHERE id=? AND ${livePost}
        AND id NOT IN (SELECT postId FROM ly_announcement)`).bind(direction,hours*3600,id)
      : db.prepare("DELETE FROM ly_distribution WHERE postId=?").bind(id),
  ]);
  if(!r.meta.changes)return c.json(stale,409);
  await db.prepare("DELETE FROM ly_distribution WHERE expires<=unixepoch()").run();
  return c.json({success:true,data:true});
});

api.get("/me", async (c) => {
  const u = c.get("user")!;
  const clubs = await c.env.DB.prepare(
    "SELECT id,name FROM ly_leader WHERE ownerId=?",
  )
    .bind(u.id)
    .all();
  return c.json({
    success: true,
    data: {
      clubs: clubs.results,
      review: reviewer(u),
      admin: can(u, PERM_ACCESS_ADMIN_PANEL),
      maintenance: can(u, PERM_EDIT_DATABASE),
    },
  });
});

api.get("/post", async (c) => {
  const db = c.env.DB,
    u = c.get("user")!,
    id = c.req.query("id") || "";
  if (!(await getPostById(db, id, u))) return c.json(denied, 404);
  const saved = !!(await db
    .prepare("SELECT 1 FROM ly_saved WHERE postId=? AND userId=?")
    .bind(id, u.id)
    .first());
  const note = await db
    .prepare("SELECT note,source FROM ly_note WHERE postId=?")
    .bind(id)
    .first();
  const annotate =
    reviewer(u) ||
    !!(await db
      .prepare(
        "SELECT 1 FROM post p JOIN ly_leader b ON p.blockId=b.id WHERE p.id=? AND b.ownerId=?",
      )
      .bind(id, u.id)
      .first());
  const dispute = await db
    .prepare("SELECT detail FROM ly_dispute WHERE postId=?")
    .bind(id)
    .first();
  const distribution=can(u,PERM_EDIT_DATABASE) ? await db.prepare(`SELECT
    COALESCE(d.direction,0) direction,d.expires FROM post LEFT JOIN ly_distribution d
    ON d.postId=post.id AND d.expires>unixepoch()
    WHERE post.id=? AND ${livePost} AND post.id NOT IN (SELECT postId FROM ly_announcement)`).bind(id).first() : null;
  return c.json({ success: true, data: { saved, note, annotate, dispute, distribution } });
});

api.get("/saved", async (c) => {
  const u = c.get("user")!,
    db = c.env.DB;
  const offset = Math.max(
    0,
    Number.parseInt(c.req.query("offset") || "0") || 0,
  );
  const rows = await db
    .prepare(
      "SELECT postId FROM ly_saved WHERE userId=? ORDER BY created DESC,rowid DESC LIMIT 11 OFFSET ?",
    )
    .bind(u.id, offset)
    .all<{ postId: string }>();
  const items = [];
  for (const { postId } of rows.results.slice(0, 10)) {
    const p = await getPostById(db, postId, u);
    if (p) items.push({ id: postId, title: p.title || p.content.slice(0, 60) });
  }
  return c.json({
    success: true,
    data: { items, more: rows.results.length > 10 },
  });
});

api.post("/post", async (c) => {
  const u = c.get("user")!,
    db = c.env.DB;
  const body = await c.req.json().catch(() => null);
  const { id, action, detail, source } = body || {};
  if (typeof id !== "string" || !(await getPostById(db, id, u)))
    return c.json(denied, 404);
  const ok = () => c.json({ success: true, data: true });
  if (action === "save" || action === "unsave") {
    await db
      .prepare(
        action === "save"
          ? "INSERT OR IGNORE INTO ly_saved(userId,postId) VALUES(?,?)"
          : "DELETE FROM ly_saved WHERE userId=? AND postId=?",
      )
      .bind(u.id, id)
      .run();
    return ok();
  }
  if (typeof detail !== "string" || !detail.trim() || detail.length > 500)
    return c.json(
      {
        success: false,
        error: { code: "DETAIL", message: "请填写 1–500 字说明" },
      },
      400,
    );
  if (checkRateLimit(u.id, "campus_write", 3600, 30).limited)
    return c.json(stale, 429);
  if (action === "dispute" || action === "clear") {
    const statement =
      action === "clear"
        ? "DELETE FROM ly_dispute WHERE postId=? AND (?=1 OR EXISTS(SELECT 1 FROM post p JOIN ly_leader b ON p.blockId=b.id WHERE p.id=ly_dispute.postId AND b.ownerId=?))"
        : `INSERT INTO ly_dispute(postId,writer,detail) SELECT p.id,?,? FROM post p LEFT JOIN ly_leader b ON b.id=p.blockId WHERE p.id=? AND p.isDeleted=0 AND (?=1 OR b.ownerId=?)
     ON CONFLICT(postId) DO UPDATE SET writer=excluded.writer,detail=excluded.detail`;
    const result = await db
      .prepare(statement)
      .bind(
        ...(action === "clear" ? [] : [u.id, detail]),
        id,
        +reviewer(u),
        u.id,
      )
      .run();
    return result.meta.changes ? ok() : c.json(denied, 403);
  }
  if (
    action === "note" &&
    typeof source === "string" &&
    source.trim() &&
    source.length <= 200
  ) {
    const res = await db
      .prepare(
        `INSERT INTO ly_note(postId,writer,note,source)
      SELECT p.id,?,?,? FROM post p LEFT JOIN ly_leader b ON b.id=p.blockId
      WHERE p.id=? AND p.isDeleted=0 AND (?=1 OR (b.ownerId=?))
      ON CONFLICT(postId) DO UPDATE SET writer=excluded.writer,note=excluded.note,source=excluded.source,created=CURRENT_TIMESTAMP`,
      )
      .bind(u.id, detail, source, id, +reviewer(u), u.id)
      .run();
    return res.meta.changes ? ok() : c.json(denied, 403);
  }
  if (action !== "report" || !can(u, PERM_SUBMIT_REPORT))
    return c.json(denied, 403);
  if (body.screenshot !== undefined && !(await ownsEvidence(db,u.id,body.screenshot))) return c.json(denied,403);
  const [, report] = await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO ly_case(id,postId,version) SELECT ?,id,updatedAt FROM post WHERE id=? AND isDeleted=0 AND isArchived=0",
      )
      .bind(crypto.randomUUID(), id),
    db
      .prepare(
        "INSERT OR IGNORE INTO ly_report(caseId,reporter,detail,screenshot) SELECT id,?,?,? FROM ly_case WHERE postId=? AND state IN ('open','second')",
      )
      .bind(u.id, detail, body.screenshot ?? null, id),
    db
      .prepare(
        "UPDATE ly_case SET risk=1 WHERE postId=? AND state IN ('open','second') AND ?=1",
      )
      .bind(id, +(body.privacy === true)),
  ]);
  return report.meta.changes ? ok() : c.json(stale, 409);
});

api.get("/workload", async c=>{
  const u=c.get("user")!;
  if(!can(u,PERM_ACCESS_ADMIN_PANEL))return c.json(denied,403);
  const review=+reviewer(u), tickets=+can(u,PERM_VIEW_TICKET);
  const data=await c.env.DB.prepare(`
    WITH pending AS (
      SELECT 'post' AS kind,k.risk AS risk,unixepoch(k.created) AS started
      FROM ly_case k JOIN post p ON p.id=k.postId
      WHERE ?=1 AND p.authorId<>? AND k.state IN ('open','second','appeal')
        AND (k.state<>'second' OR k.firstBy<>?)
      UNION ALL
      SELECT CASE WHEN type='report' THEN 'other' ELSE 'ticket' END,0,unixepoch(createdAt)
      FROM ticket WHERE ?=1 AND status='open' AND submittedBy<>?
    ), completed AS (
      SELECT unixepoch(changed)-unixepoch(created) AS elapsed FROM ly_case
      WHERE ?=1 AND state IN ('kept','removed','restored','upheld') AND changed>=datetime('now','-7 days')
      UNION ALL
      SELECT unixepoch(updatedAt)-unixepoch(createdAt) FROM ticket
      WHERE ?=1 AND status='closed' AND updatedAt>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')
    )
    SELECT count(*) FILTER (WHERE kind='post') AS posts,
      count(*) FILTER (WHERE kind='other') AS other,
      count(*) FILTER (WHERE kind='ticket') AS tickets,
      count(*) FILTER (WHERE risk=1) AS privacy,
      count(*) FILTER (WHERE started<=unixepoch()-86400) AS overdue,
      (SELECT count(*) FROM completed) AS resolved,
      (SELECT count(*) FROM completed WHERE elapsed BETWEEN 0 AND 86400) AS withinDay
    FROM pending`).bind(review,u.id,u.id,tickets,u.id,review,tickets).first();
  c.header("Cache-Control","private, no-store");
  return c.json({success:true,data});
});

api.get("/cases", async (c) => {
  const db = c.env.DB,
    u = c.get("user")!;
  const scope=c.req.query("scope");
  const queue = c.req.query("queue") === "1";
  if (queue && !reviewer(u)) return c.json(denied, 403);
  const offset = Math.max(0, parseInt(c.req.query("offset") || "0") || 0);
  const filter = c.req.query("filter") || "";
  const result = queue
    ? await db
        .prepare(
          `SELECT k.id,k.postId,k.risk,k.state,k.created,k.appeal,CASE WHEN k.state='appeal' THEN k.reason END AS reason,p.title,p.content,
    (SELECT group_concat(screenshot,',') FROM (SELECT screenshot FROM ly_report WHERE caseId=k.id AND screenshot IS NOT NULL LIMIT 10)) AS screenshots,
    (SELECT group_concat(detail,char(10)) FROM (SELECT detail FROM ly_report WHERE caseId=k.id LIMIT 10)) AS detail
    FROM ly_case k JOIN post p ON p.id=k.postId
    WHERE p.authorId<>? AND k.state IN ('open','second','appeal') AND (k.state<>'second' OR k.firstBy<>?)
    AND (?='' OR k.state=? OR (?='privacy' AND k.risk=1))
    ORDER BY k.risk DESC,k.created,k.rowid LIMIT 30 OFFSET ?`,
        )
        .bind(u.id,u.id, filter, filter, filter, offset)
        .all()
    : await db
        .prepare(
          `SELECT k.id,k.state,k.changed AS created,p.authorId=? AS mine,
      CASE WHEN ?='reports' THEN (SELECT detail FROM ly_report WHERE caseId=k.id AND reporter=? LIMIT 1) END AS detail,
      CASE WHEN p.authorId=? THEN p.title END AS title,
      CASE WHEN p.authorId=? AND k.state IN ('removed','appeal','restored','upheld') THEN k.reason END AS reason,
      CASE WHEN p.authorId=? THEN k.reply END AS reply
      FROM ly_case k JOIN post p ON p.id=k.postId
      WHERE (?<>'reports' AND p.authorId=? AND k.state IN ('removed','appeal','restored','upheld'))
      OR (?<>'appeals' AND EXISTS(SELECT 1 FROM ly_report WHERE caseId=k.id AND reporter=?))
      ORDER BY k.changed DESC,k.rowid DESC LIMIT 30 OFFSET ?`,
        )
        .bind(u.id,scope||"",...Array(4).fill(u.id),scope||"",u.id,scope||"",u.id,offset)
        .all();
  return c.json({ success: true, data: result.results });
});

api.post("/decision", async (c) => {
  const db = c.env.DB,
    u = c.get("user")!;
  const { id, state, action, detail } =
    (await c.req.json().catch(() => null)) || {};
  if (
    typeof id !== "string" ||
    typeof detail !== "string" ||
    !detail.trim() ||
    detail.length > 500
  )
    return c.json(stale, 400);
  let stmt;
  if (action === "appeal") {
    if (!can(u, PERM_SUBMIT_APPEAL)) return c.json(denied, 403);
    stmt = db
      .prepare(
        `UPDATE ly_case SET state='appeal',appeal=?,changed=CURRENT_TIMESTAMP WHERE id=? AND state='removed'
      AND EXISTS(SELECT 1 FROM post WHERE id=ly_case.postId AND authorId=? AND isDeleted=1 AND updatedAt=ly_case.version)`,
      )
      .bind(detail, id, u.id);
  } else {
    if (!reviewer(u)) return c.json(denied, 403);
    if (state === "appeal" && (action === "restore" || action === "uphold")) {
      stmt = db
        .prepare(
          "UPDATE ly_case SET state=?,reply=?,changed=CURRENT_TIMESTAMP WHERE id=? AND state='appeal' AND EXISTS(SELECT 1 FROM post WHERE id=ly_case.postId AND authorId<>?)",
        )
        .bind(action === "restore" ? "restored" : "upheld", detail, id,u.id);
    } else if (
      (state === "open" || state === "second") &&
      (action === "keep" || action === "remove")
    ) {
      const next =
        action === "keep" ? "kept" : state === "open" ? "second" : "removed";
      stmt = db
        .prepare(
          `UPDATE ly_case SET state=?,reason=?,firstBy=coalesce(firstBy,?),decidedBy=?,changed=CURRENT_TIMESTAMP
        WHERE id=? AND state=? AND (firstBy IS NULL OR firstBy<>?)
          AND EXISTS(SELECT 1 FROM post WHERE id=ly_case.postId AND authorId<>?)`,
        )
        .bind(next, detail, u.id, u.id, id, state, u.id,u.id);
    } else return c.json(stale, 400);
  }
  const outcome=action==="keep"?"保留内容":action==="restore"?"恢复内容":action==="uphold"?"维持撤下":state==="open"?"提交复审":"撤下内容";
  const result = action==="appeal" ? await stmt.run() : (await db.batch([stmt,
    db.prepare(`INSERT INTO admin_log(id,adminId,action,targetType,targetId,createdAt)
      SELECT ?,?,?,'case',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(),u.id,outcome,id,new Date().toISOString())
  ]))[0];
  return result.meta.changes
    ? c.json({ success: true, data: true })
    : c.json(stale, 409);
});
api.get("/weekly", async (c) => {
  if (!reviewer(c.get("user")!)) return c.json(denied, 403);
  const result = await c.env.DB.prepare(
    `WITH RECURSIVE weeks(week,n) AS (
    SELECT date('now','+8 hours','-6 days','weekday 1'),0 UNION ALL
    SELECT date(week,'-7 days'),n+1 FROM weeks WHERE n<5
  ) SELECT weeks.week,metric,coalesce(total,0) AS total FROM weeks LEFT JOIN ly_week USING(week) ORDER BY weeks.week`,
  ).all();
  return c.json({ success: true, data: result.results });
});

api.get("/topics", async (c) => {
  const result = await c.env.DB.prepare(
    "SELECT topic FROM ly_topic_follow WHERE userId=? ORDER BY topic",
  )
    .bind(c.get("user")!.id)
    .all();
  return c.json({ success: true, data: result.results });
});
api.post("/topics", async (c) => {
  const { topic, follow } = (await c.req.json().catch(() => null)) || {};
  if (
    typeof topic !== "string" ||
    !/^#[\p{L}\p{N}_]{1,20}$/u.test(topic) ||
    typeof follow !== "boolean"
  )
    return c.json(stale, 400);
  await c.env.DB.prepare(
    follow
      ? "INSERT OR IGNORE INTO ly_topic_follow VALUES(?,?)"
      : "DELETE FROM ly_topic_follow WHERE userId=? AND topic=?",
  )
    .bind(c.get("user")!.id, topic)
    .run();
  return c.json({ success: true, data: true });
});

api.post("/club", async (c) => {
  const u = c.get("user")!;
  if (!can(u, PERM_EDIT_DATABASE)) return c.json(denied, 403);
  const { blockId, leader, expires, revoke } =
    (await c.req.json().catch(() => null)) || {};
  if (typeof blockId !== "string" || typeof leader !== "string")
    return c.json(stale, 400);
  if (revoke === true) {
    await c.env.DB.prepare("DELETE FROM ly_club WHERE blockId=? AND leader=?")
      .bind(blockId, leader)
      .run();
  } else {
    if (
      leader === u.id ||
      typeof expires !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expires)
    )
      return c.json(stale, 400);
    const granted = await c.env.DB.prepare(
      `INSERT INTO ly_club(blockId,leader,expires,grantedBy)
      SELECT id,ownerId,datetime(?,'+16 hours'),? FROM block WHERE id=? AND ownerId=? AND isDeleted=0 AND isArchived=0 AND NOT EXISTS(SELECT 1 FROM ly_directory WHERE blockId=block.id)
      AND datetime(?,'+16 hours')>datetime('now')
      ON CONFLICT(blockId) DO UPDATE SET leader=excluded.leader,expires=excluded.expires,grantedBy=excluded.grantedBy`,
    )
      .bind(expires, u.id, blockId, leader, expires)
      .run();
    if (!granted.meta.changes) return c.json(stale, 409);
  }
  return c.json({ success: true, data: true });
});
export default api;
