-- Budgets, cashflow drivers, fixed assets, depreciation schedules, and asset disposals.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS budget_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    fiscal_year INTEGER NOT NULL,
    department TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'LOCKED')),
    total_allocated_minor INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS budget_lines (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    account_name TEXT NOT NULL,
    month_index INTEGER NOT NULL CHECK (month_index BETWEEN 1 AND 12),
    allocated_minor INTEGER NOT NULL DEFAULT 0,
    encumbered_minor INTEGER NOT NULL DEFAULT 0,
    actual_minor INTEGER NOT NULL DEFAULT 0,
    UNIQUE (plan_id, account_code, month_index)
);

CREATE TABLE IF NOT EXISTS budget_alerts (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('WARNING', 'CRITICAL', 'EXCEEDED')),
    utilization_pct REAL NOT NULL,
    message TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cashflow_drivers (
    id TEXT PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW')),
    monthly_amount_minor INTEGER NOT NULL,
    probability_bps INTEGER NOT NULL DEFAULT 10000,
    start_month_index INTEGER NOT NULL DEFAULT 1,
    end_month_index INTEGER NOT NULL DEFAULT 12
);

CREATE TABLE IF NOT EXISTS fixed_assets (
    id TEXT PRIMARY KEY,
    asset_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    department TEXT NOT NULL,
    purchase_date TEXT NOT NULL,
    cost_minor INTEGER NOT NULL CHECK (cost_minor > 0),
    salvage_value_minor INTEGER NOT NULL DEFAULT 0,
    useful_life_months INTEGER NOT NULL CHECK (useful_life_months > 0),
    method TEXT NOT NULL CHECK (method IN ('STRAIGHT_LINE', 'WRITTEN_DOWN_VALUE')),
    wdv_rate_bps INTEGER NOT NULL DEFAULT 0,
    accumulated_depreciation_minor INTEGER NOT NULL DEFAULT 0,
    net_book_value_minor INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS asset_depreciation_schedules (
    id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL REFERENCES fixed_assets(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL,
    depreciation_minor INTEGER NOT NULL,
    accumulated_minor INTEGER NOT NULL,
    closing_nbv_minor INTEGER NOT NULL,
    posted_journal_id TEXT,
    posted_at TEXT,
    UNIQUE (asset_id, period_key)
);

CREATE TABLE IF NOT EXISTS asset_disposals (
    id TEXT PRIMARY KEY,
    asset_id TEXT NOT NULL UNIQUE REFERENCES fixed_assets(id) ON DELETE RESTRICT,
    disposal_date TEXT NOT NULL,
    proceeds_minor INTEGER NOT NULL,
    nbv_at_disposal_minor INTEGER NOT NULL,
    gain_loss_minor INTEGER NOT NULL,
    journal_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

