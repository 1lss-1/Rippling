ALTER TABLE user_profile ADD COLUMN coverKey TEXT;
CREATE UNIQUE INDEX ly_cover ON user_profile(coverKey) WHERE coverKey IS NOT NULL;
CREATE INDEX ly_pending_ticket ON ticket(type,submittedBy) WHERE status='open';
