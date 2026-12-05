-- One row per successful sign-in. Multiple rows per user = multi-device support.
-- Ids are random hex (CHAR(12)) to match every other table in this schema.
CREATE TABLE IF NOT EXISTS user_sessions (
    id CHAR(12) PRIMARY KEY,
    user_id CHAR(12) NOT NULL,
    user_agent VARCHAR(255) DEFAULT NULL,
    ip_address VARCHAR(45) DEFAULT NULL,
    created_at VARCHAR(30) NOT NULL,
    last_seen_at VARCHAR(30) NOT NULL,
    expires_at VARCHAR(30) NOT NULL,
    revoked_at VARCHAR(30) DEFAULT NULL,
    revoked_reason VARCHAR(40) DEFAULT NULL,
    INDEX idx_user_sessions_expires_at (expires_at),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);