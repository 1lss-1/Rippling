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
assert.equal(await mark("b"), "admin");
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
assert.equal(await transferBlockOwnership(DB,created,"author",actors.reader),false);
assert.equal((await call("reader","me")).clubs.length,1);
db.exec("UPDATE user_profile SET permissions=1 WHERE userId='reader'");
assert.equal((await call("reader","me")).clubs.length,0);
db.prepare("UPDATE user_profile SET permissions=? WHERE userId='reader'").run(Number(ROLE_USER));
await apply("author", "verify");
await approve(await pending());
assert.equal((await call("reader", "me")).clubs.length, 0);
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
  console.log("PASS attachment upload, ownership, authorization after submission, cache policy");
} finally { globalThis.fetch=realFetch; }
