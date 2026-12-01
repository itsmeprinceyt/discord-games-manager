-- Login cooldown
--
-- Tracks consecutive wrong-password attempts per user. The credentials
-- provider locks the account for 24 hours after 5 failures and clears the
-- counters on the next successful sign-in.
--
-- Timestamps are ISO-8601 UTC strings in VARCHAR(30), matching every other
-- date column in this schema, so no client/server timezone conversion is
-- involved (see README_KEEP_IN_MIND_TIDB_DB.md, section 5.2).

ALTER TABLE users ADD COLUMN failed_login_attempts INT NOT NULL DEFAULT 0;

ALTER TABLE users ADD COLUMN login_locked_until VARCHAR(30) DEFAULT NULL;

ALTER TABLE users ADD COLUMN last_failed_login_at VARCHAR(30) DEFAULT NULL;
