-- Auth, RBAC, application settings, and backup history tables for LedgerCore.
-- Session tokens are stored strictly as SHA-256 hashes; raw tokens never hit disk.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER')),
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT,
    ip_address TEXT,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON user_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS roles_permissions (
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER')),
    resource_group TEXT NOT NULL CHECK (resource_group IN ('journals', 'crm', 'expenses', 'reports', 'settings', 'backup', 'users')),
    can_read INTEGER NOT NULL DEFAULT 0,
    can_write INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (role, resource_group)
);

CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    business_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    gstin TEXT NOT NULL DEFAULT '',
    pan TEXT NOT NULL DEFAULT '',
    base_currency TEXT NOT NULL DEFAULT 'INR',
    fiscal_year_start_month INTEGER NOT NULL DEFAULT 4 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
    invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
    invoice_next_seq INTEGER NOT NULL DEFAULT 1001,
    default_bill_format TEXT NOT NULL DEFAULT 'A4' CHECK (default_bill_format IN ('A4', '80mm')),
    logo_data_url TEXT NOT NULL DEFAULT '',
    setup_completed INTEGER NOT NULL DEFAULT 0,
    setup_completed_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_log (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL CHECK (action IN ('BACKUP', 'RESTORE', 'AUTO_BACKUP')),
    actor_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    encrypted INTEGER NOT NULL DEFAULT 0,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    checksum_sha256 TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL
);

