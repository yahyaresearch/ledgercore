-- Supabase / PostgreSQL migration for auth, RBAC, organization settings, and backup logs.

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER')),
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT,
    ip_address TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles_permissions (
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER')),
    resource_group TEXT NOT NULL CHECK (resource_group IN ('journals', 'crm', 'expenses', 'reports', 'settings', 'backup', 'users')),
    can_read BOOLEAN NOT NULL DEFAULT FALSE,
    can_write BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (role, resource_group)
);

CREATE TABLE IF NOT EXISTS app_settings (
    org_id UUID PRIMARY KEY,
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
    setup_completed BOOLEAN NOT NULL DEFAULT FALSE,
    setup_completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS backup_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('BACKUP', 'RESTORE', 'AUTO_BACKUP')),
    actor_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    encrypted BOOLEAN NOT NULL DEFAULT FALSE,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    checksum_sha256 TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_org_isolation ON users
    USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

CREATE POLICY sessions_org_isolation ON user_sessions
    USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

CREATE POLICY settings_org_isolation ON app_settings
    USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

CREATE POLICY backup_org_isolation ON backup_log
    USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

