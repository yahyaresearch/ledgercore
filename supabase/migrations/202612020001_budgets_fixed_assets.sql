-- Supabase / PostgreSQL migration for budgets, cashflow drivers, fixed assets, and disposals.

CREATE TABLE IF NOT EXISTS budget_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    name TEXT NOT NULL,
    fiscal_year INTEGER NOT NULL,
    department TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'LOCKED')),
    total_allocated_minor BIGINT NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budget_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    plan_id UUID NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    account_name TEXT NOT NULL,
    month_index INTEGER NOT NULL CHECK (month_index BETWEEN 1 AND 12),
    allocated_minor BIGINT NOT NULL DEFAULT 0,
    encumbered_minor BIGINT NOT NULL DEFAULT 0,
    actual_minor BIGINT NOT NULL DEFAULT 0,
    UNIQUE (plan_id, account_code, month_index)
);

CREATE TABLE IF NOT EXISTS fixed_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    asset_code TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    department TEXT NOT NULL,
    purchase_date DATE NOT NULL,
    cost_minor BIGINT NOT NULL CHECK (cost_minor > 0),
    salvage_value_minor BIGINT NOT NULL DEFAULT 0,
    useful_life_months INTEGER NOT NULL CHECK (useful_life_months > 0),
    method TEXT NOT NULL CHECK (method IN ('STRAIGHT_LINE', 'WRITTEN_DOWN_VALUE')),
    wdv_rate_bps INTEGER NOT NULL DEFAULT 0,
    accumulated_depreciation_minor BIGINT NOT NULL DEFAULT 0,
    net_book_value_minor BIGINT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, asset_code)
);

CREATE TABLE IF NOT EXISTS asset_depreciation_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    asset_id UUID NOT NULL REFERENCES fixed_assets(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL,
    depreciation_minor BIGINT NOT NULL,
    accumulated_minor BIGINT NOT NULL,
    closing_nbv_minor BIGINT NOT NULL,
    posted_journal_id UUID,
    posted_at TIMESTAMPTZ,
    UNIQUE (asset_id, period_key)
);

CREATE TABLE IF NOT EXISTS asset_disposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    asset_id UUID NOT NULL UNIQUE REFERENCES fixed_assets(id) ON DELETE RESTRICT,
    disposal_date DATE NOT NULL,
    proceeds_minor BIGINT NOT NULL,
    nbv_at_disposal_minor BIGINT NOT NULL,
    gain_loss_minor BIGINT NOT NULL,
    journal_id UUID,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE budget_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixed_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_depreciation_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_disposals ENABLE ROW LEVEL SECURITY;

CREATE POLICY budget_plans_org ON budget_plans USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY budget_lines_org ON budget_lines USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY fixed_assets_org ON fixed_assets USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY asset_sched_org ON asset_depreciation_schedules USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY asset_disp_org ON asset_disposals USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

