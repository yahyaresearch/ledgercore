-- Supabase / PostgreSQL twin of migration 012: Projects, Contracts, Pricing,
-- Credit Control, Custom Roles, Bank Rules, Petty Cash, Credit Notes, Commissions.
-- Every tenant table carries org_id and enforces Row-Level Security.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  billing_model TEXT NOT NULL CHECK (billing_model IN ('TIME_AND_MATERIALS', 'FIXED_FEE', 'NON_BILLABLE')),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'ON_HOLD', 'CLOSED')),
  start_date DATE NOT NULL,
  end_date DATE,
  budget_hours NUMERIC(10, 2) NOT NULL DEFAULT 0,
  budget_amount_minor BIGINT NOT NULL DEFAULT 0,
  default_hourly_rate_minor BIGINT NOT NULL DEFAULT 0,
  cost_center_id TEXT,
  notes TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, code)
);

CREATE TABLE IF NOT EXISTS project_tasks (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  estimated_hours NUMERIC(10, 2) NOT NULL DEFAULT 0,
  billable BOOLEAN NOT NULL DEFAULT true,
  hourly_rate_minor BIGINT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'DONE')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS timesheet_entries (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  task_id TEXT REFERENCES project_tasks(id) ON DELETE SET NULL,
  employee_id TEXT NOT NULL,
  work_date DATE NOT NULL,
  hours NUMERIC(6, 2) NOT NULL CHECK (hours > 0 AND hours <= 24),
  billable BOOLEAN NOT NULL DEFAULT true,
  hourly_cost_minor BIGINT NOT NULL DEFAULT 0,
  hourly_bill_rate_minor BIGINT NOT NULL DEFAULT 0,
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'INVOICED', 'REJECTED')),
  invoice_id TEXT,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_expenses (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  expense_date DATE NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  billable BOOLEAN NOT NULL DEFAULT true,
  markup_bps INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'INVOICED')),
  invoice_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_contracts (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  contract_number TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  title TEXT NOT NULL,
  contract_type TEXT NOT NULL CHECK (contract_type IN ('AMC', 'RETAINER', 'WARRANTY', 'SUPPORT_SLA', 'SUBSCRIPTION')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_value_minor BIGINT NOT NULL CHECK (total_value_minor >= 0),
  billing_frequency TEXT NOT NULL CHECK (billing_frequency IN ('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'MILESTONE')),
  auto_renew BOOLEAN NOT NULL DEFAULT false,
  notice_days INTEGER NOT NULL DEFAULT 30,
  sla_response_hours INTEGER NOT NULL DEFAULT 24,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'RENEWED')),
  terms TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, contract_number)
);

CREATE TABLE IF NOT EXISTS contract_billing_schedule (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  contract_id TEXT NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  due_date DATE NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  invoice_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'INVOICED', 'WAIVED')),
  UNIQUE (contract_id, sequence_no)
);

CREATE TABLE IF NOT EXISTS deferred_revenue_schedule (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  contract_id TEXT NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  days_in_month INTEGER NOT NULL,
  recognized_minor BIGINT NOT NULL,
  cumulative_recognized_minor BIGINT NOT NULL,
  remaining_deferred_minor BIGINT NOT NULL,
  journal_id TEXT,
  posted_at TIMESTAMPTZ,
  UNIQUE (contract_id, period_month)
);

CREATE TABLE IF NOT EXISTS customer_credit_profiles (
  org_id UUID NOT NULL,
  customer_id TEXT NOT NULL,
  credit_limit_minor BIGINT NOT NULL DEFAULT 0,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  grace_days INTEGER NOT NULL DEFAULT 7,
  max_overdue_days_before_hold INTEGER NOT NULL DEFAULT 30,
  manual_hold BOOLEAN NOT NULL DEFAULT false,
  hold_reason TEXT,
  risk_tier TEXT CHECK (risk_tier IN ('A', 'B', 'C', 'D')),
  reviewed_at TIMESTAMPTZ,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, customer_id)
);

CREATE TABLE IF NOT EXISTS credit_override_log (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  customer_id TEXT NOT NULL,
  document_type TEXT NOT NULL,
  document_id TEXT NOT NULL,
  projected_exposure_minor BIGINT NOT NULL,
  credit_limit_minor BIGINT NOT NULL,
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS price_lists (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  customer_group TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  valid_from DATE NOT NULL,
  valid_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS price_list_items (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  price_list_id TEXT NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  base_unit_price_minor BIGINT NOT NULL CHECK (base_unit_price_minor >= 0),
  min_allowed_unit_price_minor BIGINT NOT NULL DEFAULT 0,
  cost_unit_minor BIGINT NOT NULL DEFAULT 0,
  slabs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (price_list_id, sku)
);

CREATE TABLE IF NOT EXISTS discount_rules (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('LINE', 'ORDER')),
  sku TEXT,
  customer_group TEXT,
  min_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  min_amount_minor BIGINT NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('PERCENT_BPS', 'FLAT_MINOR')),
  value_int BIGINT NOT NULL CHECK (value_int >= 0),
  stackable BOOLEAN NOT NULL DEFAULT false,
  priority INTEGER NOT NULL DEFAULT 100,
  valid_from DATE NOT NULL,
  valid_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS custom_roles (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT false,
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bank_rules (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT', 'BOTH')),
  match_field TEXT NOT NULL CHECK (match_field IN ('description', 'reference')),
  pattern TEXT NOT NULL,
  account_code TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS petty_cash_funds (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  custodian_name TEXT NOT NULL,
  imprest_limit_minor BIGINT NOT NULL CHECK (imprest_limit_minor >= 0),
  account_code TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS petty_cash_entries (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  fund_id TEXT NOT NULL REFERENCES petty_cash_funds(id) ON DELETE RESTRICT,
  entry_date DATE NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('REPLENISH', 'VOUCHER')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  category TEXT NOT NULL,
  memo TEXT NOT NULL,
  approved_by TEXT,
  journal_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  note_number TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  issue_date DATE NOT NULL,
  reason TEXT NOT NULL,
  subtotal_minor BIGINT NOT NULL,
  tax_minor BIGINT NOT NULL,
  total_minor BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'APPLIED', 'VOID')),
  journal_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, note_number)
);

CREATE TABLE IF NOT EXISTS credit_note_lines (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  credit_note_id TEXT NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  hsn_code TEXT,
  quantity NUMERIC(12, 3) NOT NULL,
  unit_price_minor BIGINT NOT NULL,
  tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  line_total_minor BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS commission_plans (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  model TEXT NOT NULL CHECK (model IN ('FLAT', 'TIERED_PROGRESSIVE', 'TIERED_CLIFF', 'MARGIN_SHARE')),
  slabs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  clawback_days INTEGER NOT NULL DEFAULT 90,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS commission_payouts (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  plan_id TEXT NOT NULL REFERENCES commission_plans(id),
  rep_id TEXT NOT NULL,
  period_month TEXT NOT NULL,
  eligible_sales_minor BIGINT NOT NULL,
  commission_minor BIGINT NOT NULL,
  clawback_minor BIGINT NOT NULL DEFAULT 0,
  net_payout_minor BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'PAID')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expense_policy_rules (
  id TEXT PRIMARY KEY,
  org_id UUID NOT NULL,
  category TEXT NOT NULL,
  tier1_daily_cap_minor BIGINT NOT NULL DEFAULT 0,
  tier2_daily_cap_minor BIGINT NOT NULL DEFAULT 0,
  tier3_daily_cap_minor BIGINT NOT NULL DEFAULT 0,
  receipt_required_above_minor BIGINT NOT NULL DEFAULT 0,
  max_single_claim_minor BIGINT NOT NULL DEFAULT 0,
  mileage_rate_per_km_minor BIGINT NOT NULL DEFAULT 0,
  requires_manager_approval BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, category)
);

CREATE TABLE IF NOT EXISTS audit_hash_chain (
  seq BIGSERIAL PRIMARY KEY,
  org_id UUID NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE timesheet_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_billing_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE deferred_revenue_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_credit_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_override_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE discount_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE petty_cash_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE petty_cash_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_note_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_policy_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_hash_chain ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'projects','project_tasks','timesheet_entries','project_expenses',
    'service_contracts','contract_billing_schedule','deferred_revenue_schedule',
    'customer_credit_profiles','credit_override_log','price_lists','price_list_items',
    'discount_rules','custom_roles','bank_rules','petty_cash_funds','petty_cash_entries',
    'credit_notes','credit_note_lines','commission_plans','commission_payouts',
    'expense_policy_rules','audit_hash_chain'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (org_id = (auth.jwt() ->> ''org_id'')::uuid)',
      'org_isolation_' || t,
      t
    );
  END LOOP;
END $$;

