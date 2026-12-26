// SQLite 在同一条写语句内完成计数和预留。周日按北京时间归入上一周。
export async function reserveUpload(db: D1Database, owner: string, evidence: boolean, exempt=false) {
  const category = evidence ? "evidence" : "image";
  const limit = evidence ? 3 : 6;
  const id = crypto.randomUUID();
  const result = await db.prepare(`
    INSERT INTO ly_upload(id,owner,category,week)
    SELECT ?,?,?,date('now','+8 hours','weekday 0','-6 days')
    WHERE ?=1 OR (SELECT count(*) FROM ly_upload WHERE owner=? AND category=?
      AND week=date('now','+8 hours','weekday 0','-6 days')) < ?`)
    .bind(id, owner, category, +exempt, owner, category, limit).run();
  return result.meta.changes === 1 ? id : null;
}

export async function ownsEvidence(db: D1Database, owner: string, key: unknown) {
  return typeof key === "string" && key.startsWith("evidence/") &&
    !!(await db.prepare("SELECT 1 FROM ly_upload WHERE objectKey=? AND owner=? AND category='evidence'")
      .bind(key, owner).first());
}
