-- Preserve old write-only grants. New grants choose scopes explicitly.
ALTER TABLE ly_agent ADD COLUMN scopes INTEGER NOT NULL DEFAULT 6;
ALTER TABLE ly_agent ADD COLUMN approval INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ly_agent ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ly_agent ADD COLUMN reason TEXT;
ALTER TABLE ly_agent ADD COLUMN calls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ly_agent ADD COLUMN lastCall INTEGER;
ALTER TABLE ly_agent ADD COLUMN hook TEXT;
ALTER TABLE ly_agent ADD COLUMN hookStatus INTEGER;
CREATE TABLE ly_agent_draft (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES ly_agent(owner) ON DELETE CASCADE,
  parentId TEXT, title TEXT, content TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()),
  claimed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX agent_pending ON ly_agent_draft(owner,created);
CREATE INDEX agent_inbox ON notification(userId,type,isRead,createdAt);
