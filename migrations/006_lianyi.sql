-- Additive tables, no updates to existing rows.
CREATE TABLE ly_case (
 id TEXT PRIMARY KEY, postId TEXT NOT NULL REFERENCES post(id), version TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','second','kept','removed','appeal','restored','upheld','expired')),
 firstBy TEXT, decidedBy TEXT, reason TEXT, appeal TEXT, reply TEXT,
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, changed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(state <> 'second' OR firstBy IS NOT NULL),
 CHECK(state <> 'removed' OR (firstBy IS NOT NULL AND decidedBy IS NOT NULL AND firstBy <> decidedBy))
);
CREATE UNIQUE INDEX ly_active ON ly_case(postId) WHERE state IN ('open','second','appeal');
CREATE INDEX ly_queue ON ly_case(state,created);
CREATE TABLE ly_report (
 caseId TEXT NOT NULL REFERENCES ly_case(id), reporter TEXT NOT NULL, detail TEXT NOT NULL,
 PRIMARY KEY(caseId,reporter)
);
CREATE INDEX ly_reporter ON ly_report(reporter);
CREATE TABLE ly_saved (userId TEXT, postId TEXT REFERENCES post(id), created TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(userId,postId));
CREATE TABLE ly_note (postId TEXT PRIMARY KEY REFERENCES post(id), writer TEXT NOT NULL, note TEXT NOT NULL, source TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE ly_photo (key TEXT PRIMARY KEY, owner TEXT NOT NULL, postId TEXT REFERENCES post(id), thumb TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX ly_photo_post ON ly_photo(postId);
CREATE TABLE ly_request (author TEXT, token TEXT, postId TEXT NOT NULL UNIQUE REFERENCES post(id), PRIMARY KEY(author,token));
CREATE TRIGGER ly_stale AFTER UPDATE OF content,title,isDeleted ON post
BEGIN
 UPDATE ly_case SET state='expired',changed=CURRENT_TIMESTAMP WHERE postId=NEW.id AND state IN ('open','second');
END;
CREATE TRIGGER ly_decision AFTER UPDATE OF state ON ly_case
WHEN (OLD.state='second' AND NEW.state='removed') OR (OLD.state='appeal' AND NEW.state='restored')
BEGIN
 UPDATE post SET isDeleted=(NEW.state='removed') WHERE id=NEW.postId AND updatedAt=NEW.version
 AND isArchived=0 AND isDeleted=(NEW.state='restored');
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'stale post') END;
END;
-- A block owner alone is not proof of a school appointment.
CREATE TABLE ly_club (
 blockId TEXT PRIMARY KEY REFERENCES block(id), leader TEXT NOT NULL REFERENCES user(id),
 expires TEXT NOT NULL, grantedBy TEXT NOT NULL, CHECK(leader<>grantedBy)
);
CREATE VIEW ly_leader AS SELECT b.id,b.name,b.ownerId FROM block b
 JOIN ly_club g ON g.blockId=b.id AND g.leader=b.ownerId
 JOIN user_profile u ON u.userId=g.leader AND u.isDeactivated=0 AND u.permissions<>0
 WHERE b.isDeleted=0 AND b.isArchived=0 AND datetime(g.expires)>datetime('now');
CREATE TABLE ly_week (week TEXT NOT NULL, metric TEXT NOT NULL, total INTEGER NOT NULL, PRIMARY KEY(week,metric));
CREATE TRIGGER ly_week_open AFTER INSERT ON ly_case BEGIN
 INSERT INTO ly_week VALUES(date('now','+8 hours','-6 days','weekday 1'),'open',1)
 ON CONFLICT(week,metric) DO UPDATE SET total=total+1;
END;
CREATE TRIGGER ly_week_change AFTER UPDATE OF state ON ly_case WHEN NEW.state<>OLD.state BEGIN
 INSERT INTO ly_week VALUES(date('now','+8 hours','-6 days','weekday 1'),NEW.state,1)
 ON CONFLICT(week,metric) DO UPDATE SET total=total+1;
END;
CREATE TABLE ly_topic_follow (userId TEXT, topic TEXT, PRIMARY KEY(userId,topic));
