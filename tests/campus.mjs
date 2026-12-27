import { getUserPublicProfile } from "../src/db/user";
import { getPostAuthorBrief } from "../src/db/enrichment";
import {transferBlockOwnership} from "../src/db/block";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { searchPosts } from "../src/db/search";
import { listRecommendations } from "../src/db/recommend";
import { reserveUpload } from "../src/db/uploadLimit";
import adminRoutes from "../src/routes/admin";
import logs from "../src/routes/adminLog";
import {createVote, closeVote} from "../src/db/vote";
import tickets from "../src/routes/ticket";
import recommendations from "../src/routes/recommend";
import blockRouter from "../src/routes/block";
import notificationRouter from "../src/routes/notification";
import campus from "../src/routes/campus";
import uploads from "../src/routes/upload";
import images from "../src/routes/image";
import { createPost, getPostById, softDeletePost } from "../src/db/post";
import {
  ROLE_ADMIN,
  ROLE_USER,
  ROLE_SUPER_ADMIN,
} from "../src/shared/permissions";

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=ON");
for (const file of readdirSync("migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort())
  db.exec(readFileSync("migrations/" + file, "utf8"));
const DB = {
  prepare(sql) {
    const stmt = db.prepare(sql);
    let params = [];
    return {
      bind(...args) {
        params = args;
        return this;
      },
      first() {
        return stmt.get(...params) ?? null;
      },
      all() {
        return { results: stmt.all(...params) };
      },
      run() {
        return { meta: stmt.run(...params) };
      },
    };
  },
  batch(list) {
    db.exec("BEGIN");
    try {
      const rows = list.map((s) => s.run());
      db.exec("COMMIT");
      return rows;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  },
};
const actors = {};
for (const id of ["author", "reader", "a", "b", "owner"]) {
  actors[id] = {
    id,
    permissions: ["a", "b"].includes(id) ? ROLE_ADMIN : ROLE_USER,
  };
  db.prepare("INSERT INTO user(id,name) VALUES(?,?)").run(id, id);
}
const app = new Hono();
app.use("*", async (c, next) => {
  c.set("user", actors[c.req.header("actor")] ?? null);
  await next();
});
app.route("/campus/recommend",recommendations);
app.route("/campus/block",blockRouter);
app.route("/campus/notifications",notificationRouter);
app.route("/campus", campus);
app.route("/campus/ticket", tickets);
app.route("/campus/log",logs);
app.route("/admin",adminRoutes);
app.route("/image", images);
app.route("/upload",uploads);
app.route("/campus/dm", dm);
actors.legacy = {id:"legacy",permissions: ROLE_ADMIN | (1n<<17n)};
actors.super = {id:"super",permissions: ROLE_SUPER_ADMIN};
for(const actor of ["reader","a","legacy","super"]){
  for(const resource of ["database/tables","database/table?name=post","archive/files","users","config"]){
    const r=await app.request("http://localhost/admin/"+resource,{headers:{actor}},{DB});
    if(actor!=="super" || resource==="config") assert.equal(r.status,404,actor+resource);
    else if(resource==="database/tables") assert.equal(r.status,200);
  }
}
async function call(actor, path, body, status = 200) {
  const response = await app.request(
    "http://localhost/campus/" + path,
    {
      method: body ? "POST" : "GET",
      headers: { actor, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    },
    { DB },
  );
  const result = await response.text();
  assert.equal(response.status, status, path + " " + result);
  return JSON.parse(result).data;
}
const post = (input = {}) =>
  createPost(
    DB,
    { authorId: "author", content: "校园随笔", ...input },
    actors.author,
  );
const one = await post({ requestId: "token" });
assert.equal(one, await post({ requestId: "token" }));
assert.equal(db.prepare("SELECT count(*) n FROM post").get().n, 1);
assert.equal(await softDeletePost(DB, one, actors.a), false);
const hidden = await post({ visibility: "private" });
assert.equal(await getPostById(DB, hidden, actors.reader), null);
assert.ok(await getPostById(DB, hidden, actors.author));
const selected = await post({
  visibility: "selected",
  visibleUserIds: ["reader"],
});
assert.ok(await getPostById(DB, selected, actors.reader));
assert.equal(await getPostById(DB, selected, actors.b), null);
const search = await searchPosts(DB, "校园", actors.reader, 20, 0);
assert.deepEqual(new Set(search.map((p) => p.id)), new Set([one, selected]));
const feed = await listRecommendations(DB, actors.reader);
assert.deepEqual(
  new Set(feed.items.map((p) => p.id)),
  new Set([one, selected]),
);
await call("reader", "post", { id: selected, action: "save" });
assert.equal((await call("reader", "saved")).items.length, 1);
const stream = channel => listRecommendations(DB, actors.reader, undefined, undefined, 20, undefined, channel);
assert.equal((await stream("following")).items.length, 0);
db.exec("INSERT INTO follow VALUES('f', 'reader','author', CURRENT_TIMESTAMP)");
assert.deepEqual(new Set((await stream("following")).items.map(p=>p.id)), new Set([one, selected]));
db.prepare("UPDATE post SET authorVisible=0 WHERE id=?").run(one);
assert.deepEqual((await stream("following")).items.map(p=>p.id), [selected]);
db.prepare("UPDATE post SET authorVisible=1 WHERE id=?").run(one);
assert.equal((await stream("posts")).items.find(p=>p.id===selected).data.saved, true);
db.exec("DELETE FROM post_visibility");
assert.equal((await call("reader", "saved")).items.length, 0);
await call("reader", "cases?queue=1", null, 403);
await call("guest", "me", null, 403);
assert.equal((await call("reader", "me")).review, false);
assert.equal((await call("a", "me")).review, true);
const report = (id) =>
  call("reader", "post", { id, action: "report", detail: "仅内部材料" });
const cases = () => call("a", "cases?queue=1");
const decide = (actor, id, state, action, status) =>
  call(actor, "decision", { id, state, action, detail: "公开理由" }, status);
await report(one);
const [{ id }] = await cases();
await decide("reader", id, "open", "remove", 403);
actors.author.permissions=ROLE_ADMIN;
await decide("author",id,"open","remove",409);
assert.equal((await call("author","cases?queue=1")).length,0);
actors.author.permissions=ROLE_USER;
await decide("a", id, "open", "remove");
assert.ok(await getPostById(DB, one, actors.reader));
assert.equal((await cases()).length, 0);
await decide("a", id, "second", "remove", 409);
await decide("b", id, "open", "remove", 409);
await decide("b", id, "second", "remove");
assert.equal(await getPostById(DB, one, actors.author), null);
assert.ok(
  !JSON.stringify(await call("reader", "cases")).includes("仅内部材料"),
);
assert.equal((await call("reader","cases?scope=reports"))[0].detail,"仅内部材料");
assert.equal((await call("author","cases?scope=reports")).length,0);
assert.equal((await call("author","cases?scope=appeals"))[0].mine,1);
assert.equal((await call("reader","cases?scope=appeals")).length,0);
await decide("reader", id, "removed", "appeal", 409);
await decide("author", id, "removed", "appeal");
await decide("a", id, "appeal", "restore");
assert.ok(await getPostById(DB, one, actors.author));
await report(one);
const second = (await cases())[0].id;
await decide("a", second, "open", "keep");
assert.ok(await getPostById(DB, one, actors.reader));
await report(one);
const third = (await cases())[0].id;
await decide("a", third, "open", "remove");
db.prepare("UPDATE post SET content='修订' WHERE id=?").run(one);
await decide("b", third, "second", "remove", 409);
db.exec(
  "INSERT INTO block(id,name,ownerId,createdAt) VALUES('club','测试社','owner','now')",
);
db.exec(
  "INSERT INTO block_member(id,blockId,userId,joinedAt) VALUES('m','club','owner','now')",
);
const note = { id: one, action: "note", detail: "补充说明", source: "公告" };
await call("owner", "post", note, 403);
db.prepare("UPDATE post SET blockId='club' WHERE id=?").run(one);
await call("owner", "post", note, 403);
db.exec(
  "INSERT INTO user_profile(id,userId,username,permissions,createdAt,updatedAt) VALUES('owner','owner','测试',3,'now','now')",
);
actors.b.permissions = ROLE_SUPER_ADMIN;
await call("b", "club", {
  blockId: "club",
  leader: "owner",
  expires: "2099-01-01",
});
await call("owner", "post", note);
assert.equal((await call("owner", "me")).clubs.length, 1);
const mark = async (id) => (await getPostAuthorBrief(DB, id, true, null))?.verifiedRole;
assert.equal(await mark("owner"), "leader");
assert.equal(await getPostAuthorBrief(DB, "owner", false, null), null);
db.exec("UPDATE ly_club SET expires='2000-01-01' WHERE leader='owner'");
assert.equal(await mark("owner"), null);
db.exec("UPDATE ly_club SET expires='2099-01-01' WHERE leader='owner'");
assert.equal(new Set((await call("a", "weekly")).map((w) => w.week)).size, 6);
await call("reader", "weekly", null, 403);
await call("reader", "topics", { topic: "#摄影", follow: true });
assert.equal((await call("reader", "topics"))[0].topic, "#摄影");
db.exec("UPDATE block SET ownerId='reader'");
await call("owner", "post", note, 403);
db.exec(
  "INSERT INTO ly_photo(key,thumb,owner) VALUES('photos/test.jpg','thumbs/test.jpg','author')",
);
const photo = await post({
  content: "![图](/api/image?key=photos%2Ftest.jpg)",
  visibility: "private",
});
assert.equal(db.prepare("SELECT postId FROM ly_photo").get().postId, photo);
for (const size of ["", "&size=small"]) {
  const denied = await app.request(
    "http://localhost/image?key=photos%2Ftest.jpg" + size,
    { headers: { actor: "reader" } },
    { DB },
  );
  assert.equal(denied.status, 404);
}
assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
console.log(
  "PASS migrations, privacy, retry, bookmarks, review, appeal, stale votes, club transfer, image access",
);

import dm from "../src/routes/privateMessage";
for (const uid of ["author", "reader", "a", "b"])
  db.prepare(
    "INSERT INTO user_profile(id,userId,username,permissions,createdAt,updatedAt) VALUES(?,?,?,?,'t','t')",
  ).run(uid, uid, uid, Number(actors[uid].permissions));
assert.equal(await mark("owner"), null);
assert.equal(await mark("a"), "admin");
assert.equal(await mark("b"), "super");
db.exec("UPDATE user_profile SET badge='管理员' WHERE userId='reader'");
assert.equal(await mark("reader"), null);
const send = (from, to, status = 200) =>
  call(from, "dm", { receiverId: to, content: "仅限对话测试" }, status);
await send("author", "reader");
assert.equal(
  (await call("reader", "dm/conversation?peerId=author")).messages.length,
  1,
);
assert.equal(
  (await call("a", "dm/conversation?peerId=author")).messages.length,
  0,
);
assert.equal(db.prepare("SELECT isRead FROM private_message").get().isRead, 1);
await call("reader", "privacy", { peer: "author", blocked: true });
await send("author", "reader", 400);
await send("reader", "author", 400);
await call("reader", "privacy", { peer: "author", blocked: false });
await call("reader", "privacy", { peer: "", blocked: true });
await send("author", "reader", 400);
await call("reader", "privacy", { peer: "", blocked: false });
await send("author", "reader");
assert.equal(db.prepare("SELECT count(*) n FROM private_message").get().n, 2);
const conversation = "dm/conversation?peerId=author";
const history = await call("reader", conversation+"&compact=1&limit=1&offset=1");
assert.equal(history.messages.length,1);
assert.equal(history.hasMore,false);
assert.equal(db.prepare("SELECT count(*) n FROM private_message WHERE isRead=0").get().n,1);
const latest = await call("reader", conversation+"&compact=1&limit=1");
assert.equal(latest.hasMore,true);
assert.equal("total" in latest,false);
const legacy = await call("reader", conversation);
assert.equal(legacy.total,2);
assert.deepEqual([...history.messages,...latest.messages],legacy.messages);
console.log("PASS conversation pagination, unread isolation and compatibility");
await call("reader", "maintenance", null, 403);
assert.equal((await call("b", "maintenance")).weeks.length, 6);
await call(
  "reader",
  "clubs",
  { action: "register", description: "摄影社" },
  403,
);
await call("b", "clubs", { action: "register", description: "摄影社" });
const directory = (await call("reader", "clubs")).directory[0];
const apply = (actor, action, status = 200) =>
  call(
    actor,
    "clubs",
    { id: directory.id, description: "测试申请", action },
    status,
  );
const approve = (id, status = 200) =>
  call("b", "clubs", { id, action: "approve", expires: "2099-03-01" }, status);
const pending = async () => (await call("b", "clubs")).pending[0].id;
await apply("reader", "create", 409);
await apply("reader", "verify");
await apply("reader", "verify", 409);
const firstApplication = await pending();
await approve(firstApplication);
await approve(firstApplication, 409);
await apply("reader", "create");
await approve(await pending());
const created = (await call("reader", "me")).clubs[0].id;
assert.ok(created);
const clubInfo=await call("reader","block?id="+created);
assert.equal(clubInfo.myPermissions,"7743");
const profileEdit={blockId:created,description:"活动介绍"};
await call("author","block/profile",profileEdit,404);
await call("reader","block/profile",profileEdit);
await call("reader","block/profile",{...profileEdit,icon:"https://invalid"},400);
db.prepare("INSERT INTO ly_photo(key,owner,thumb) VALUES('photos/demo','author','small')").run();
const withIcon={...profileEdit,icon:"/api/image?key=photos%2Fdemo"};
await call("reader","block/profile",withIcon,404);
db.exec("UPDATE ly_photo SET owner='reader' WHERE key='photos/demo'");
await call("reader","block/profile",withIcon);
assert.equal((await call("reader","block?id="+created)).icon,withIcon.icon);
db.prepare("INSERT INTO block_join_request(id,blockId,userId,createdAt) VALUES('join1',?,'author',CURRENT_TIMESTAMP)").run(created);
const batchRequest={blockId:created,ids:["join1","stale"]};
await call("author","block/approve-selected",batchRequest,400);
assert.equal((await call("reader","block/approve-selected",batchRequest)).count,1);
await call("reader","block/approve-selected",batchRequest,400);
db.prepare("UPDATE block SET isArchived=1 WHERE id=?").run(created);
assert.equal(await createPost(DB,{authorId:"author",blockId:created,content:"归档后不可发布"},actors.author),null);
db.prepare("UPDATE block SET isArchived=0 WHERE id=?").run(created);
const grant=(permissions,status=404,actor="reader",userId="author")=>call(actor,"block/member/permissions",{blockId:created,userId,permissions},status);
for(const invalid of ["-1","2048","8192","16384","32767","99999999999999999","128","256"])await grant(invalid);
await grant("4159",404,"reader","reader");
await grant("4671",200);
await grant("1",404,"author","reader");
await grant("4159",404);
await grant("512",404);
assert.ok(await getPostById(DB,one,actors.reader));
assert.equal(await createPost(DB,{authorId:"reader",blockId:"club",content:"非成员测试"},actors.reader),null);
assert.equal((await app.request("http://localhost/campus/block/lock",{method:"POST",headers:{actor:"a"}},{DB})).status,404);
console.log("PASS club authority, icon ownership, batch approval, no escalation");
assert.equal(await transferBlockOwnership(DB,created,"author",actors.reader),false);
assert.equal((await call("reader","me")).clubs.length,1);
db.exec("UPDATE user_profile SET permissions=1 WHERE userId='reader'");
assert.equal((await call("reader","me")).clubs.length,0);
db.prepare("UPDATE user_profile SET permissions=? WHERE userId='reader'").run(Number(ROLE_USER));
await apply("author", "verify");
await approve(await pending());
assert.equal((await call("reader", "me")).clubs.length, 0);
await grant("1");
await call("reader","block/profile",profileEdit,404);
await apply("author", "create");
await approve(await pending());
assert.equal((await call("author", "me")).clubs[0].id, created);
assert.equal(
  db
    .prepare(
      "SELECT count(*) n FROM block_member WHERE blockId=? AND role='owner'",
    )
    .get(created).n,
  1,
);
await call("b", "clubs", { action: "revoke", id: directory.id });
assert.equal((await call("author", "me")).clubs.length, 0);
const publicId = await post();
await call(
  "reader",
  "post",
  { id: publicId, action: "dispute", detail: "测试" },
  403,
);
await call("a", "post", { id: publicId, action: "dispute", detail: "核实中" });
assert.equal(
  (await call("reader", "post?id=" + publicId)).dispute.detail,
  "核实中",
);
await call("a", "post", { id: publicId, action: "clear", detail: "撤销" });
await call("reader", "post", {
  id: publicId,
  action: "report",
  detail: "隐私测试",
  privacy: true,
});
assert.equal(
  (await call("a", "cases?queue=1&filter=privacy"))[0].postId,
  publicId,
);
assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
console.log(
  "PASS DM privacy, access, read receipt, directory, appointment, transfer, revocation, dispute, queue and maintenance",
);

const feedback = await call("reader", "ticket", {type:"feedback", title:"意见反馈", content:"字体建议"});
const reportedTicket=await call("reader","ticket",{type:"report",targetType:"confession",targetId:"example",title:"举报",content:"test"});
for(const [actor,url] of [["reader","ticket/my"],["a","ticket/list"]]){
 const reports=await call(actor,url+"?section=reports");
 const feedbackItems=await call(actor,url+"?section=feedback");
 assert.ok(reports.some(t=>t.id===reportedTicket.id)&&reports.every(t=>t.type==="report"));
 assert.ok(feedbackItems.some(t=>t.id===feedback.id)&&feedbackItems.every(t=>t.type!=="report"));
}
assert.equal((await call("author","ticket/my?section=reports")).length,0);
const reply = {id: feedback.id, action:"reply", reason:"收到，已调整字号"};
await call("a", "ticket/handle", {...reply, reason:"  "}, 400);
await call("a", "ticket/handle", {...reply, action:"approve"}, 400);
await call("a", "ticket/handle", reply);
await call("b", "ticket/handle", reply, 400);
const own = await call("reader", "ticket?id="+feedback.id);
assert.equal(own.status, "closed");
assert.equal(own.result, reply.reason);
assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_log WHERE targetId=? AND detail LIKE '%字号%'").get(feedback.id).n,0);
console.log("PASS feedback, reply, closed-state guard, log privacy, feed channels");

await call("reader","workload",null,403);
const counters=await call("a","workload");
assert.equal(counters.privacy,(await call("a","cases?queue=1&filter=privacy")).length);
assert.ok(counters.withinDay<=counters.resolved);
db.exec("INSERT INTO ticket(id,type,title,submittedBy,status,createdAt,updatedAt) VALUES('slow23','feedback','test','reader','open',datetime('now','-3 days'),CURRENT_TIMESTAMP)");
assert.equal((await call("a","workload")).overdue,counters.overdue+1);
db.exec("UPDATE ticket SET status='closed',updatedAt=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id='slow23'");
const resolved=await call("a","workload");
assert.equal(resolved.resolved,counters.resolved+1);
assert.equal(resolved.withinDay,counters.withinDay);
db.exec("DELETE FROM ticket WHERE id='slow23'");
assert.equal(counters.posts,(await call("a","cases?queue=1")).length);
assert.equal(counters.other,(await call("a","ticket/list?section=reports&status=open")).length);
assert.equal(counters.tickets,(await call("a","ticket/list?section=feedback&status=open")).length);
await call("reader","log/list",null,403);
await call("a","log/list");
for(let i=0;i<6;i++) assert.ok(await reserveUpload(DB,"reader",false));
assert.equal(await reserveUpload(DB,"reader",false),null);
const upload = await reserveUpload(DB,"reader",true);
assert.ok(upload);
db.prepare("UPDATE ly_upload SET objectKey=? WHERE id=?").run("evidence/example.jpg",upload);
for(let i=0;i<2;i++) assert.ok(await reserveUpload(DB,"reader",true));
assert.equal(await reserveUpload(DB,"reader",true),null);
const attachment = {type:"feedback", title:"截图", content:"提交截图", extraData:{screenshot:"evidence/example.jpg"}};
await call("author","ticket",attachment,400);
const savedTicket = await call("reader","ticket",attachment);
assert.equal(JSON.parse((await call("a","ticket?id="+savedTicket.id)).extraData).screenshot,attachment.extraData.screenshot);
assert.equal((await app.request("http://localhost/image?key=evidence%2Fexample.jpg",{headers:{actor:"author"}},{DB})).status,404);
const creator = {id:"reader",permissions:2n};
const pollId=await createVote(DB,{title:"测试",options:["1","2"],endAt:"2099-01-01T00:00:00Z"},creator);
assert.ok(pollId);
assert.equal(await closeVote(DB,pollId,actors.author),false);
assert.equal(await closeVote(DB,pollId,creator),true);
console.log("PASS weekly limits, private attachments, log access, poll creation and ownership");
const simulatedStorage = {DB:{...DB,prepare(sql){const stmt=DB.prepare(sql);const execute=stmt.run;stmt.run=async()=>execute();return stmt;}}, B2_BUCKET_NAME:"test",B2_ACCESS_KEY_ID:"test",B2_SECRET_ACCESS_KEY:"test",B2_ENDPOINT:"https://s3.us-west-004.backblazeb2.com"};
const realFetch=globalThis.fetch;
try {
  globalThis.fetch=async()=>new Response("test image",{headers:{"content-type":"image/jpeg"}});
  const form=new FormData();
  form.append("file",new File([Uint8Array.of(255,216,255,224,255,217)],"test.jpg",{type:"image/jpeg"}));
  const result=await app.request("http://localhost/upload/evidence",{method:"POST",headers:{actor:"author"},body:form},simulatedStorage);
  assert.equal(result.status,200);
  const url=(await result.json()).data.url;
  const key=new URL(url,"http://localhost").searchParams.get("key");
  assert.ok(key.startsWith("evidence/"));
  const access=actor=>app.request("http://localhost"+url.slice(4),{headers:{actor}},simulatedStorage);
  assert.equal((await access("a")).status,404);
  await call("author","ticket",{...attachment,extraData:{screenshot:key}});
  assert.equal((await access("reader")).status,404);
  assert.equal((await access("author")).status,200);
  assert.equal((await access("a")).headers.get("cache-control"),"private, no-store");
  const cover=await app.request("http://localhost/upload/image?scope=cover",{method:"POST",headers:{actor:"author"},body:form},simulatedStorage);
  assert.equal(cover.status,200);
  const coverUrl=(await cover.json()).data.url;
  assert.equal((await getUserPublicProfile(DB,"author",actors.reader)).coverUrl,coverUrl);
  await app.request("http://localhost/upload/cover",{method:"DELETE",headers:{actor:"reader"}},{DB});
  const readCover=()=>app.request("http://localhost"+coverUrl.slice(4),{headers:{actor:"reader"}},simulatedStorage);
  assert.equal((await readCover()).status,200);
  await app.request("http://localhost/upload/cover",{method:"DELETE",headers:{actor:"author"}},{DB});
  assert.equal((await readCover()).status,404);
  const summary=await app.request("http://localhost/admin/summary",{headers:{actor:"a"}},{DB});
  assert.equal((await summary.json()).data.totalUsers,db.prepare("SELECT count(*) n FROM user_profile").get().n);
  console.log("PASS cover ownership, reset, staff totals");
  console.log("PASS attachment upload, ownership, authorization after submission, cache policy");
} finally { globalThis.fetch=realFetch; }

db.exec("INSERT INTO user(id,name) VALUES('super','super')");
const suspension={userId:"reader",hours:24,reason:"测试"};
await call("reader","students",null,403);
await call("reader","suspension",suspension,403);
await call("a","suspension",{...suspension,userId:"b"},409);
await call("a","suspension",{...suspension,hours:-1},400);
await call("a","suspension",suspension);
assert.ok((await call("a","students?search=reader"))[0].suspendUntil>Date.now()/1000);
await call("a","suspension",{...suspension,hours:0});
assert.equal(db.prepare("SELECT suspendUntil FROM user_profile WHERE userId='reader'").get().suspendUntil,0);
const candidate=await post({title:"热点测试"});
const boost={id:candidate,direction:1,hours:24,reason:"测试推荐"};
await call("a","distribution",boost,403);
await call("super","distribution",{...boost,id:hidden},404);
const priorLogs=db.prepare("SELECT count(*) n FROM admin_log").get().n;
await call("super","distribution",boost);
assert.equal(db.prepare("SELECT count(*) n FROM admin_log").get().n,priorLogs);
assert.equal((await stream("posts")).items[0].id,candidate);
db.prepare("INSERT INTO likes(id,userId,targetId,targetType,createdAt) VALUES('hot','reader',?,'post',CURRENT_TIMESTAMP)").run(candidate);
assert.ok((await call("reader","recommend/trending")).some(p=>p.id===candidate));
await call("super","distribution",{...boost,direction:-1});
assert.ok(!(await call("reader","recommend/trending")).some(p=>p.id===candidate));
assert.ok((await stream("posts")).items.find(p=>p.id===candidate).score<0);
await call("super","distribution",{...boost,direction:0});
const notice={title:"校园公告",content:"请准时到场"};
await call("reader","announcement",notice,403);
db.exec("INSERT INTO ly_photo(key,owner,thumb) VALUES('photos/board','a','small')");
const illustrated={...notice,images:["/api/image?key=photos%2Fboard"]};
await call("b","announcement",illustrated,409);
const published=await call("a","announcement",illustrated);
assert.equal(db.prepare("SELECT postId FROM ly_photo WHERE key='photos/board'").get().postId,published.id);
assert.equal((await call("reader","recommend?channel=posts")).items[0].id,published.id);
await call("super","distribution",{...boost,id:published.id},409);
await call("a","announcement",{remove:published.id});
assert.equal(await call("a","announcement"),null);
console.log("PASS timed suspension, announcement, trending and distribution");

const noticeHistory=await call("reader","notifications/list");
assert.ok(noticeHistory.length>0);
await call("reader","notifications/read-all",{});
assert.equal((await call("reader","notifications/unread-count")).count,0);
assert.equal((await call("reader","notifications/list")).length,noticeHistory.length);
assert.ok((await call("reader","notifications/list")).every(x=>x.isRead));
console.log("PASS notification read status and history");

import { authMiddleware } from "../src/middleware/auth";
import postRoutes from "../src/routes/post";
import { listPostsByParent } from "../src/db/post";
import { verifiedRegistration } from "../src/auth/human";
const scoped=new Hono();
scoped.use("*",authMiddleware);
scoped.route("/api/post",postRoutes);
scoped.route("/api/campus",campus);
const grantAgent=await call("reader","agent",{action:"issue",approval:false});
await call("a","agent",{action:"issue"},403);
assert.equal((await call("reader","agent")).key,undefined);
assert.equal((await call("author","agent")).hideReplies,false);
async function publishAgent(path,body,status=200){
 const r=await scoped.request("http://localhost/api/"+path,{method:"POST",headers:{
   Authorization:"Bearer "+grantAgent.key,"Content-Type":"application/json"
 },body:JSON.stringify(body)},{DB});
 assert.equal(r.status,status,path);
 return (await r.json()).data;
}
await publishAgent("campus/agent",{action:"issue"},403);
await publishAgent("post",{content:"test",authorId:"author"},400);
const rootAgent=await publishAgent("post",{content:"test"});
const rootData=await getPostById(DB,rootAgent.id,actors.author);
assert.equal(rootData.authorId,"reader");
assert.equal(rootData.isAgent,true);
const replyAgent=await publishAgent("post/comment",{content:"reply",parentId:rootAgent.id});
assert.equal((await listPostsByParent(DB,rootAgent.id,actors.author,10,0))[0].isAgent,true);
await call("author","agent",{action:"filter",hideReplies:true});
assert.equal((await listPostsByParent(DB,rootAgent.id,actors.author,10,0)).length,0);
assert.equal(await getPostById(DB,replyAgent.id,actors.author),null);
assert.ok(await getPostById(DB,rootAgent.id,actors.author));
db.exec("UPDATE user_profile SET suspendUntil=unixepoch()+90 WHERE userId='reader'");
await publishAgent("post",{content:"test"},401);
db.exec("UPDATE user_profile SET suspendUntil=0 WHERE userId='reader'");
await call("reader","agent",{action:"revoke"});
await publishAgent("post",{content:"test"},401);
async function agentRequest(key,path,body,status=200,extra={}){
 const res=await scoped.request("https://localhost/api/"+path,{method:body?"POST":"GET",
 headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined},{DB,...extra});
 const parsed=await res.json();
 assert.equal(res.status,status,path+" "+JSON.stringify(parsed.error));
 return parsed.data;
}
const readGrant=await call("reader","agent",{action:"issue",scopes:1});
await agentRequest(readGrant.key,"post",{content:"blocked"},403);
const readItem=await agentRequest(readGrant.key,"campus/agent/item?id="+rootAgent.id);
assert.equal(readItem.authorId,undefined);
assert.equal(readItem.content,"test");
assert.equal((await agentRequest(readGrant.key,"campus/agent/replies?parentId="+rootAgent.id)).length,1);
await agentRequest(readGrant.key,"campus/agent/inbox");
await agentRequest(readGrant.key,"campus/agent/manage",null,403);
await agentRequest(readGrant.key,"campus/agent/replies?parentId="+rootAgent.id+"&offset=-1",null,400);
const ownPrivate=await createPost(DB,{authorId:"reader",content:"private",visibility:"private"},actors.reader);
await agentRequest(readGrant.key,"campus/agent/item?id="+ownPrivate,null,404);
await call("reader","agent",{action:"issue",scopes:7,hook:"https://example.org/callback"},400);
const draftKey=(await call("reader","agent",{action:"issue",scopes:6})).key;
await agentRequest(readGrant.key,"campus/agent/item?id="+rootAgent.id,null,401);
await agentRequest(draftKey,"campus/agent/item?id="+rootAgent.id,null,403);
const draftPending=await agentRequest(draftKey,"post",{content:"draft only"},202);
assert.equal(db.prepare("SELECT count(*) AS n FROM post WHERE content='draft only'").get().n,0);
assert.equal((await call("reader","agent")).drafts[0].id,draftPending.draftId);
const approval={action:"approve",id:draftPending.draftId};
await call("author","agent",approval,409);
await agentRequest(draftKey,"campus/agent",approval,403);
const approved=await call("reader","agent",approval);
assert.equal((await getPostById(DB,approved.id,actors.reader)).isAgent,true);
await call("reader","agent",approval,409);
const pendingReply=await agentRequest(draftKey,"post/comment",{parentId:approved.id,content:"draft reply"},202);
await call("reader","agent",{action:"reject",id:pendingReply.draftId});
assert.equal((await call("reader","agent")).drafts.length,0);
await call("reader","agent/manage",undefined,403);
const suspendBot={disabled:true,owner:"reader",reason:"test"};
await call("reader","agent/manage",suspendBot,403);
await call("a","agent/manage",suspendBot);
assert.equal((await call("a","agent/manage")).find(x=>x.owner==="reader").digest,undefined);
await agentRequest(draftKey,"post",{content:"test"},401);
await call("reader","agent",{action:"issue"},403);
await call("a","agent/manage",{...suspendBot,disabled:false});
await agentRequest(draftKey,"post",{content:"test"},401);
const hookEnv={DB,AGENT_HOOK_ORIGINS:"https://hook.example",BETTER_AUTH_SECRET:"local-test-secret"};
const hookResponse=await app.request("https://localhost/campus/agent",{method:"POST",headers:{actor:"reader","Content-Type":"application/json"},
 body:JSON.stringify({action:"issue",scopes:1,hook:"https://hook.example/receive"})},hookEnv);
const hookGrant=(await hookResponse.json()).data;
const prior=globalThis.fetch;
let delivered=0;
import {createHmac} from "node:crypto";
globalThis.fetch=async(url,init)=>{
 assert.equal(url,"https://hook.example/receive");
 assert.equal(init.redirect,"error");
 assert.equal(init.headers["X-LY-Signature"],createHmac("sha256",hookGrant.hookSecret).update(init.body).digest("hex"));
 assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(),["event","id","parentId","timestamp"]);
 delivered++;
 return new Response(null,{status:204});
};
const writer=(await call("author","agent",{action:"issue",scopes:4,approval:false})).key;
await agentRequest(writer,"post/comment",{parentId:approved.id,content:"new reply"},200,hookEnv);
assert.equal(delivered,1);
assert.equal((await call("reader","agent")).hookStatus,204);
assert.ok((await agentRequest(hookGrant.key,"campus/agent/inbox")).some(x=>x.parentId===approved.id));
await call("reader","agent",{action:"revoke"});
globalThis.fetch=prior;
console.log("PASS agent public reads, scope, inbox, approval, replay, moderation and signed webhook");
const oldFetch=globalThis.fetch;
assert.equal(await verifiedRegistration({},"campus.test","x"),false);
const envHuman={TURNSTILE_SECRET_KEY:"test",TURNSTILE_SITE_KEY:"test"};
globalThis.fetch=async()=>Response.json({success:true,hostname:"campus.test",action:"register"});
assert.ok(await verifiedRegistration(envHuman,"campus.test","x"));
assert.equal(await verifiedRegistration(envHuman,"wrong.test","x"),false);
globalThis.fetch=oldFetch;
console.log("PASS personal agent identity, scope, reply filter, suspension, revocation, human verification");
