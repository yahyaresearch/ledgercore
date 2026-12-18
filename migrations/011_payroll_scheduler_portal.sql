-- Payroll, statutory rates, scheduler, customer/vendor portal tokens, attachments, and anomaly flags.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    emp_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    department TEXT NOT NULL,
    state_code TEXT NOT NULL DEFAULT 'KA',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS salary_structures (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
    basic_minor INTEGER NOT NULL CHECK (basic_minor >= 0),
    hra_minor INTEGER NOT NULL DEFAULT 0,
    special_allowance_minor INTEGER NOT NULL DEFAULT 0,
    tds_monthly_minor INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS salary_components (
    id TEXT PRIMARY KEY,
    structure_id TEXT NOT NULL REFERENCES salary_structures(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('EARNING', 'DEDUCTION')),
    calc_type TEXT NOT NULL CHECK (calc_type IN ('FIXED', 'PERCENT_OF_BASIC')),
    value_num INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS statutory_rates (
    rate_key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    rate_bps INTEGER NOT NULL,
    ceiling_minor INTEGER NOT NULL DEFAULT 0,
    state_code TEXT NOT NULL DEFAULT 'ALL',
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO statutory_rates (rate_key, label, rate_bps, ceiling_minor, state_code, updated_at) VALUES
    ('PF_EMP', 'Employee PF', 1200, 1500000, 'ALL', '2026-01-01T00:00:00Z'),
    ('PF_ER', 'Employer PF', 1200, 1500000, 'ALL', '2026-01-01T00:00:00Z'),
    ('ESI_EMP', 'Employee ESI', 75, 2100000, 'ALL', '2026-01-01T00:00:00Z'),
    ('ESI_ER', 'Employer ESI', 325, 2100000, 'ALL', '2026-01-01T00:00:00Z'),
    ('PT_KA', 'Professional Tax KA', 0, 20000, 'KA', '2026-01-01T00:00:00Z');

CREATE TABLE IF NOT EXISTS payroll_runs (
    id TEXT PRIMARY KEY,
    period_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'LOCKED', 'REVERSED')),
    total_gross_minor INTEGER NOT NULL DEFAULT 0,
    total_deductions_minor INTEGER NOT NULL DEFAULT 0,
    total_net_minor INTEGER NOT NULL DEFAULT 0,
    journal_id TEXT,
    locked_by TEXT,
    locked_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payroll_run_lines (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id),
    days_present INTEGER NOT NULL,
    lop_days INTEGER NOT NULL DEFAULT 0,
    gross_minor INTEGER NOT NULL,
    pf_emp_minor INTEGER NOT NULL,
    esi_emp_minor INTEGER NOT NULL,
    pt_minor INTEGER NOT NULL,
    tds_minor INTEGER NOT NULL,
    net_pay_minor INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scheduled_jobs (
    id TEXT PRIMARY KEY,
    job_key TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    interval_minutes INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    locked_at TEXT,
    last_status TEXT,
    next_run_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_run_log (
    id TEXT PRIMARY KEY,
    job_key TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'SKIPPED')),
    details TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS portal_tokens (
    id TEXT PRIMARY KEY,
    party_type TEXT NOT NULL CHECK (party_type IN ('CUSTOMER', 'VENDOR')),
    party_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256_hex TEXT NOT NULL,
    storage_rel_path TEXT NOT NULL,
    extracted_vendor TEXT NOT NULL DEFAULT '',
    extracted_date TEXT NOT NULL DEFAULT '',
    extracted_amount_minor INTEGER NOT NULL DEFAULT 0,
    extracted_bill_no TEXT NOT NULL DEFAULT '',
    uploaded_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS anomaly_flags (
    id TEXT PRIMARY KEY,
    rule_id TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
    reason TEXT NOT NULL,
    record_ref TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWED', 'DISMISSED')),
    review_note TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT,
    created_at TEXT NOT NULL
);

