-- Migration 012: Projects, Timesheets, AMC Contracts, Credit Control, Price Lists,
-- Custom Roles, Bank Rules, Petty Cash, and Credit Notes.
-- All money columns are INTEGER minor units; dates are ISO-8601 TEXT.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  billing_model TEXT NOT NULL CHECK (billing_model IN ('TIME_AND_MATERIALS', 'FIXED_FEE', 'NON_BILLABLE')),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'ON_HOLD', 'CLOSED')),
  start_date TEXT NOT NULL,
  end_date TEXT,
  budget_hours REAL NOT NULL DEFAULT 0,
  budget_amount_minor INTEGER NOT NULL DEFAULT 0,
  default_hourly_rate_minor INTEGER NOT NULL DEFAULT 0,
  cost_center_id TEXT,
  notes TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_projects_customer ON projects(customer_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

CREATE TABLE IF NOT EXISTS project_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  estimated_hours REAL NOT NULL DEFAULT 0,
  billable INTEGER NOT NULL DEFAULT 1,
  hourly_rate_minor INTEGER,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'DONE')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id);

CREATE TABLE IF NOT EXISTS timesheet_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  task_id TEXT REFERENCES project_tasks(id) ON DELETE SET NULL,
  employee_id TEXT NOT NULL,
  work_date TEXT NOT NULL,
  hours REAL NOT NULL CHECK (hours > 0 AND hours <= 24),
  billable INTEGER NOT NULL DEFAULT 1,
  hourly_cost_minor INTEGER NOT NULL DEFAULT 0,
  hourly_bill_rate_minor INTEGER NOT NULL DEFAULT 0,
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'INVOICED', 'REJECTED')),
  invoice_id TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_timesheets_project_date ON timesheet_entries(project_id, work_date);
CREATE INDEX IF NOT EXISTS idx_timesheets_employee_date ON timesheet_entries(employee_id, work_date);
CREATE INDEX IF NOT EXISTS idx_timesheets_status ON timesheet_entries(status);

CREATE TABLE IF NOT EXISTS project_expenses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  expense_date TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  billable INTEGER NOT NULL DEFAULT 1,
  markup_bps INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'INVOICED')),
  invoice_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_project_expenses_project ON project_expenses(project_id);

CREATE TABLE IF NOT EXISTS service_contracts (
  id TEXT PRIMARY KEY,
  contract_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  title TEXT NOT NULL,
  contract_type TEXT NOT NULL CHECK (contract_type IN ('AMC', 'RETAINER', 'WARRANTY', 'SUPPORT_SLA', 'SUBSCRIPTION')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  total_value_minor INTEGER NOT NULL CHECK (total_value_minor >= 0),
  billing_frequency TEXT NOT NULL CHECK (billing_frequency IN ('MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'MILESTONE')),
  auto_renew INTEGER NOT NULL DEFAULT 0,
  notice_days INTEGER NOT NULL DEFAULT 30,
  sla_response_hours INTEGER NOT NULL DEFAULT 24,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'RENEWED')),
  terms TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contracts_customer ON service_contracts(customer_id);
CREATE INDEX IF NOT EXISTS idx_contracts_end_date ON service_contracts(end_date);

CREATE TABLE IF NOT EXISTS contract_billing_schedule (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  invoice_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'INVOICED', 'WAIVED')),
  UNIQUE(contract_id, sequence_no)
);

CREATE TABLE IF NOT EXISTS deferred_revenue_schedule (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES service_contracts(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  days_in_month INTEGER NOT NULL,
  recognized_minor INTEGER NOT NULL,
  cumulative_recognized_minor INTEGER NOT NULL,
  remaining_deferred_minor INTEGER NOT NULL,
  journal_id TEXT,
  posted_at TEXT,
  UNIQUE(contract_id, period_month)
);

CREATE TABLE IF NOT EXISTS customer_credit_profiles (
  customer_id TEXT PRIMARY KEY,
  credit_limit_minor INTEGER NOT NULL DEFAULT 0,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  grace_days INTEGER NOT NULL DEFAULT 7,
  max_overdue_days_before_hold INTEGER NOT NULL DEFAULT 30,
  manual_hold INTEGER NOT NULL DEFAULT 0,
  hold_reason TEXT,
  risk_tier TEXT CHECK (risk_tier IN ('A', 'B', 'C', 'D')),
  reviewed_at TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_override_log (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  document_type TEXT NOT NULL,
  document_id TEXT NOT NULL,
  projected_exposure_minor INTEGER NOT NULL,
  credit_limit_minor INTEGER NOT NULL,
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS price_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  customer_group TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS price_list_items (
  id TEXT PRIMARY KEY,
  price_list_id TEXT NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  base_unit_price_minor INTEGER NOT NULL CHECK (base_unit_price_minor >= 0),
  min_allowed_unit_price_minor INTEGER NOT NULL DEFAULT 0,
  cost_unit_minor INTEGER NOT NULL DEFAULT 0,
  slabs_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE(price_list_id, sku)
);

CREATE TABLE IF NOT EXISTS discount_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('LINE', 'ORDER')),
  sku TEXT,
  customer_group TEXT,
  min_qty REAL NOT NULL DEFAULT 0,
  min_amount_minor INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('PERCENT_BPS', 'FLAT_MINOR')),
  value_int INTEGER NOT NULL CHECK (value_int >= 0),
  stackable INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 100,
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_system INTEGER NOT NULL DEFAULT 0,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bank_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT', 'BOTH')),
  match_field TEXT NOT NULL CHECK (match_field IN ('description', 'reference')),
  pattern TEXT NOT NULL,
  account_code TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS petty_cash_funds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  custodian_name TEXT NOT NULL,
  imprest_limit_minor INTEGER NOT NULL CHECK (imprest_limit_minor >= 0),
  account_code TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS petty_cash_entries (
  id TEXT PRIMARY KEY,
  fund_id TEXT NOT NULL REFERENCES petty_cash_funds(id) ON DELETE RESTRICT,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('REPLENISH', 'VOUCHER')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  category TEXT NOT NULL,
  memo TEXT NOT NULL,
  approved_by TEXT,
  journal_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id TEXT PRIMARY KEY,
  note_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  subtotal_minor INTEGER NOT NULL,
  tax_minor INTEGER NOT NULL,
  total_minor INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'APPLIED', 'VOID')),
  journal_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_note_lines (
  id TEXT PRIMARY KEY,
  credit_note_id TEXT NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  hsn_code TEXT,
  quantity REAL NOT NULL,
  unit_price_minor INTEGER NOT NULL,
  tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  line_total_minor INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS commission_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT NOT NULL CHECK (model IN ('FLAT', 'TIERED_PROGRESSIVE', 'TIERED_CLIFF', 'MARGIN_SHARE')),
  slabs_json TEXT NOT NULL DEFAULT '[]',
  clawback_days INTEGER NOT NULL DEFAULT 90,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS commission_payouts (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES commission_plans(id),
  rep_id TEXT NOT NULL,
  period_month TEXT NOT NULL,
  eligible_sales_minor INTEGER NOT NULL,
  commission_minor INTEGER NOT NULL,
  clawback_minor INTEGER NOT NULL DEFAULT 0,
  net_payout_minor INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'PAID')),
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_policy_rules (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL UNIQUE,
  tier1_daily_cap_minor INTEGER NOT NULL DEFAULT 0,
  tier2_daily_cap_minor INTEGER NOT NULL DEFAULT 0,
  tier3_daily_cap_minor INTEGER NOT NULL DEFAULT 0,
  receipt_required_above_minor INTEGER NOT NULL DEFAULT 0,
  max_single_claim_minor INTEGER NOT NULL DEFAULT 0,
  mileage_rate_per_km_minor INTEGER NOT NULL DEFAULT 0,
  requires_manager_approval INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_hash_chain (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  actor_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

