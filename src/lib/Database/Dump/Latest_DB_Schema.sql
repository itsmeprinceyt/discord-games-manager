-- Database User
CREATE TABLE IF NOT EXISTS users (
    id CHAR(12) PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_banned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NULL,
    failed_login_attempts INT NOT NULL DEFAULT 0,
    login_locked_until VARCHAR(30) DEFAULT NULL,
    last_failed_login_at VARCHAR(30) DEFAULT NULL
);
-- Per-user notes
CREATE TABLE IF NOT EXISTS user_notes (
    id CHAR(12) PRIMARY KEY,
    user_id CHAR(12) NOT NULL,
    title VARCHAR(100) NULL,
    note TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
-- Login sessions (one row per successful sign-in / device)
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
-- All the bots ( Sofi, Karuta )
CREATE TABLE IF NOT EXISTS bots (
    id CHAR(12) PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE,
    currency_name VARCHAR(30) NOT NULL UNIQUE,
    vote_link VARCHAR(100) DEFAULT NULL,
    vote_link_alternate VARCHAR(100) DEFAULT NULL,
    normal_days TINYINT UNSIGNED NOT NULL,
    weekend_days TINYINT UNSIGNED NOT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL
);
-- Game Account created by the User
CREATE TABLE IF NOT EXISTS bot_accounts (
    id CHAR(12) PRIMARY KEY,
    user_id CHAR(12) NOT NULL,
    -- Owner user
    name VARCHAR(30) NOT NULL,
    -- Bot account name
    account_uid CHAR(36),
    voted_at VARCHAR(30),
    todo TEXT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
-- Bot Active in that Game Account
CREATE TABLE IF NOT EXISTS selected_bot (
    id CHAR(12) PRIMARY KEY,
    bot_account_id CHAR(12) NOT NULL,
    -- Parent bot account
    name VARCHAR(30) NOT NULL,
    currency_name VARCHAR(30) NOT NULL,
    balance INT DEFAULT 0,
    blacklisted BOOLEAN DEFAULT FALSE,
    normal_days TINYINT UNSIGNED NOT NULL,
    weekend_days TINYINT UNSIGNED NOT NULL,
    last_crosstraded_at VARCHAR(30),
    last_currency_crosstraded_at VARCHAR(30),
    voted_at VARCHAR(30),
    updated_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (bot_account_id) REFERENCES bot_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (name) REFERENCES bots(name) ON DELETE CASCADE,
    FOREIGN KEY (currency_name) REFERENCES bots(currency_name) ON DELETE CASCADE
);
-- Currency -> INR / USD trades
CREATE TABLE IF NOT EXISTS crosstrades (
    id CHAR(12) PRIMARY KEY,
    -- Relationships
    user_id CHAR(12) NOT NULL,
    bot_account_id CHAR(12) NOT NULL,
    selected_bot_id CHAR(12) NOT NULL,
    -- Trade Info
    crosstrade_date VARCHAR(30) NOT NULL,
    currency ENUM('inr', 'usd') NOT NULL DEFAULT 'inr',
    crosstrade_via ENUM('upi', 'paypal', 'wise') NOT NULL DEFAULT 'upi',
    amount_received DECIMAL(10, 2) NOT NULL,
    rate VARCHAR(10) DEFAULT NULL,
    conversion_rate DECIMAL(24, 16) NULL,
    net_amount DECIMAL(10, 2) NULL,
    -- Meta
    traded_with CHAR(36) DEFAULT NULL,
    trade_with_name VARCHAR(50) DEFAULT NULL,
    trade_link VARCHAR(100) DEFAULT NULL,
    traded BOOLEAN NOT NULL DEFAULT TRUE,
    paid BOOLEAN NOT NULL DEFAULT TRUE,
    note VARCHAR(250) DEFAULT NULL,
    transaction_id VARCHAR(100) DEFAULT NULL,
    sold_currencies INT DEFAULT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (bot_account_id) REFERENCES bot_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (selected_bot_id) REFERENCES selected_bot(id) ON DELETE CASCADE
);
-- Currency -> Currency trades
CREATE TABLE IF NOT EXISTS currency_crosstrades (
    id CHAR(12) PRIMARY KEY,
    user_id CHAR(12) NOT NULL,
    -- Giving side
    from_bot_account_id CHAR(12) NOT NULL,
    from_selected_bot_id CHAR(12) NOT NULL,
    from_currency_name VARCHAR(30) NOT NULL,
    from_amount INT NOT NULL,
    -- Receiving side
    to_bot_account_id CHAR(12) NOT NULL,
    to_selected_bot_id CHAR(12) NOT NULL,
    to_currency_name VARCHAR(30) NOT NULL,
    to_amount INT NOT NULL,
    -- Meta
    crosstrade_date VARCHAR(30) NOT NULL,
    traded_with CHAR(36) DEFAULT NULL,
    trade_with_name VARCHAR(50) DEFAULT NULL,
    trade_link VARCHAR(100) DEFAULT NULL,
    trade_link_second VARCHAR(100) DEFAULT NULL,
    note VARCHAR(250) DEFAULT NULL,
    created_at VARCHAR(30) NOT NULL,
    updated_at VARCHAR(30) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (from_bot_account_id) REFERENCES bot_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (from_selected_bot_id) REFERENCES selected_bot(id) ON DELETE CASCADE,
    FOREIGN KEY (to_bot_account_id) REFERENCES bot_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (to_selected_bot_id) REFERENCES selected_bot(id) ON DELETE CASCADE
);
-- Audit trail
CREATE TABLE IF NOT EXISTS audit_logs (
    id CHAR(12) NOT NULL PRIMARY KEY,
    action_type ENUM(
        'user_signup',
        'user_update',
        'user_ban',
        'user_unban',
        'game_account_create',
        'game_account_update',
        'game_account_delete',
        'system',
        'admin_action',
        'user_action',
        'crosstrade_entry',
        'wallet_update',
        'crosstrade_update',
        'vote_trigger'
    ) NOT NULL,
    actor_user_id CHAR(36),
    target_user_id CHAR(36),
    actor_email VARCHAR(255),
    actor_name VARCHAR(255),
    description TEXT,
    meta JSON,
    performed_at VARCHAR(30) DEFAULT NULL
);