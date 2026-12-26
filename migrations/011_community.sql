ALTER TABLE notification ADD COLUMN isRead INTEGER NOT NULL DEFAULT 0;
CREATE INDEX notification_inbox ON notification(userId,isRead,createdAt DESC);
ALTER TABLE block ADD COLUMN icon TEXT;
CREATE UNIQUE INDEX block_icon ON block(icon) WHERE icon IS NOT NULL;
UPDATE block SET isLocked=0 WHERE isLocked<>0;
-- Non-owners may never acquire destructive governance or role delegation.
UPDATE block_member SET permissions=permissions & 6143 WHERE role<>'owner';
-- Effective owner rights follow the appointment, including expiry and revocation.
CREATE VIEW ly_membership AS
 SELECT m.blockId,m.userId,
 CASE WHEN m.role='owner' AND b.ownerId=m.userId AND (d.id IS NULL OR l.id IS NOT NULL)
      THEN 'owner' ELSE 'member' END role,
 CASE WHEN m.role<>'owner' THEN m.permissions & 6143
      WHEN b.ownerId<>m.userId THEN 4159
      WHEN d.id IS NULL THEN m.permissions & 32767
      WHEN l.id IS NOT NULL THEN 7743 ELSE 4159 END permissions
 FROM block_member m JOIN block b ON m.blockId=b.id
 LEFT JOIN ly_directory d ON d.blockId=b.id LEFT JOIN ly_leader l ON l.id=b.id AND l.ownerId=m.userId
 WHERE b.isDeleted=0 AND b.isArchived=0;
