CREATE TABLE ly_dm_rule (
 account TEXT NOT NULL REFERENCES user(id), peer TEXT NOT NULL,
 PRIMARY KEY(account,peer)
);
-- Empty peer disables incoming messages for this account. Existing messages remain reportable.
CREATE TABLE ly_directory(
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, blockId TEXT UNIQUE REFERENCES block(id),
 currentTerm TEXT
);
CREATE TABLE ly_application(
 id TEXT PRIMARY KEY, club TEXT NOT NULL REFERENCES ly_directory(id), applicant TEXT NOT NULL REFERENCES user(id),
 step TEXT NOT NULL CHECK(step IN ('verify','create')), term TEXT, description TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined','expired')),
 reason TEXT, expires TEXT, reviewer TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP,
 CHECK(reviewer IS NULL OR reviewer<>applicant)
);
CREATE UNIQUE INDEX ly_application_open ON ly_application(club,applicant,step) WHERE state='pending';
CREATE INDEX ly_apply_by_user ON ly_application(applicant,created);
CREATE TRIGGER ly_term_approved AFTER UPDATE OF state ON ly_application
WHEN OLD.state='pending' AND NEW.state='approved' AND NEW.step='verify'
BEGIN
 UPDATE ly_application SET state='expired' WHERE club=NEW.club AND step='create' AND state='pending';
 UPDATE ly_directory SET currentTerm=NEW.id WHERE id=NEW.club;
 DELETE FROM ly_club WHERE blockId=(SELECT blockId FROM ly_directory WHERE id=NEW.club);
 UPDATE block_member SET role='member',permissions=4159 WHERE blockId=(SELECT blockId FROM ly_directory WHERE id=NEW.club) AND role='owner';
END;
CREATE TRIGGER ly_create_approved AFTER UPDATE OF state ON ly_application
WHEN OLD.state='pending' AND NEW.state='approved' AND NEW.step='create'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ly_directory d JOIN ly_application t ON d.currentTerm=t.id
  WHERE d.id=NEW.club AND t.id=NEW.term AND t.applicant=NEW.applicant AND t.state='approved'
  AND datetime(t.expires)>datetime('now')) THEN RAISE(ABORT,'expired term') END;
 INSERT INTO block(id,name,description,ownerId,createdAt)
 SELECT NEW.id,name,NEW.description,NEW.applicant,CURRENT_TIMESTAMP FROM ly_directory WHERE id=NEW.club AND blockId IS NULL;
 UPDATE ly_directory SET blockId=coalesce(blockId,NEW.id) WHERE id=NEW.club;
 UPDATE block SET ownerId=NEW.applicant WHERE id=(SELECT blockId FROM ly_directory WHERE id=NEW.club) AND isDeleted=0 AND isArchived=0;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'inactive block') END;
 INSERT INTO block_member(id,blockId,userId,role,permissions,joinedAt)
 SELECT lower(hex(randomblob(16))),blockId,NEW.applicant,'owner',4159,CURRENT_TIMESTAMP FROM ly_directory WHERE id=NEW.club
 ON CONFLICT(blockId,userId) DO UPDATE SET role='owner',permissions=4159;
 INSERT INTO ly_club(blockId,leader,expires,grantedBy)
 SELECT d.blockId,NEW.applicant,t.expires,NEW.reviewer FROM ly_directory d JOIN ly_application t ON t.id=d.currentTerm WHERE d.id=NEW.club
 ON CONFLICT(blockId) DO UPDATE SET leader=excluded.leader,expires=excluded.expires,grantedBy=excluded.grantedBy;
END;
CREATE TABLE ly_dispute(postId TEXT PRIMARY KEY REFERENCES post(id), writer TEXT NOT NULL, detail TEXT NOT NULL);
ALTER TABLE ly_case ADD COLUMN risk INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ly_photo ADD COLUMN bytes INTEGER;
CREATE TABLE ly_usage (week TEXT PRIMARY KEY, photos INTEGER DEFAULT 0, bytes INTEGER DEFAULT 0);
CREATE TRIGGER ly_photo_meter AFTER INSERT ON ly_photo BEGIN
 INSERT INTO ly_usage VALUES(date('now','+8 hours','-6 days','weekday 1'),1,coalesce(NEW.bytes,0))
 ON CONFLICT(week) DO UPDATE SET photos=photos+1,bytes=bytes+coalesce(NEW.bytes,0);
END;
-- Accounts with only the site-view permission cannot act as club leaders.
DROP VIEW ly_leader;
CREATE VIEW ly_leader AS SELECT b.id,b.name,b.ownerId FROM block b
 JOIN ly_club g ON g.blockId=b.id AND g.leader=b.ownerId
 JOIN user_profile u ON u.userId=g.leader AND u.isDeactivated=0 AND u.permissions>1
 WHERE b.isDeleted=0 AND b.isArchived=0 AND datetime(g.expires)>datetime('now');
