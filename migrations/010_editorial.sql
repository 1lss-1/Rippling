CREATE TABLE ly_distribution (
  postId TEXT PRIMARY KEY REFERENCES post(id) ON DELETE CASCADE,
  direction INTEGER NOT NULL CHECK(direction IN (-1,1)),
  expires INTEGER NOT NULL
);
CREATE INDEX ly_boosted ON ly_distribution(direction,expires);
CREATE TABLE ly_announcement (
  slot INTEGER PRIMARY KEY CHECK(slot=1),
  postId TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE
);
CREATE INDEX ly_hot_likes ON likes(targetType,targetId);
CREATE INDEX ly_recent_posts ON post(createdAt DESC)
  WHERE parentId IS NULL AND isDeleted=0 AND isArchived=0;
