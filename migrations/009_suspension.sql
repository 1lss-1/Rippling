-- Expiry is evaluated on each request. Never overwrite the account's role.
ALTER TABLE user_profile ADD COLUMN suspendUntil INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_student_expiry ON user_profile(suspendUntil DESC, username);
