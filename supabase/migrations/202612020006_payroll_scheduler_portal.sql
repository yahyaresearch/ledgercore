-- Supabase / PostgreSQL migration for payroll, statutory rates, scheduler, and attachments metadata.

CREATE TABLE IF NOT EXISTS employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    emp_code TEXT NOT NULL,
    full_name TEXT NOT NULL,
    department TEXT NOT NULL,
    state_code TEXT NOT NULL DEFAULT 'KA',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, emp_code)
);

CREATE TABLE IF NOT EXISTS payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    period_key TEXT NOT NULL,
    status TEXT NOT NULL,
    total_gross_minor BIGINT NOT NULL DEFAULT 0,
    total_net_minor BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, period_key)
);

CREATE TABLE IF NOT EXISTS attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    sha256_hex TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY employees_org ON employees USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY payroll_runs_org ON payroll_runs USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY attachments_org ON attachments USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

