CREATE TABLE IF NOT EXISTS recurring_templates (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL,
  next_run_date TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bank_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  match_text TEXT NOT NULL,
  min_minor INTEGER NOT NULL DEFAULT 0,
  max_minor INTEGER NOT NULL DEFAULT 0,
  target_account_id TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 10,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS petty_cash_vouchers (
  id TEXT PRIMARY KEY,
  voucher_no TEXT NOT NULL UNIQUE,
  voucher_date TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  float_limit_minor INTEGER NOT NULL DEFAULT 5000000,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS loan_schedules (
  id TEXT PRIMARY KEY,
  lender_name TEXT NOT NULL,
  principal_minor INTEGER NOT NULL,
  annual_rate_bps INTEGER NOT NULL,
  tenure_months INTEGER NOT NULL,
  method TEXT NOT NULL,
  start_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_entities (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  gstin TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_rules (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  min_amount_minor INTEGER NOT NULL,
  required_role TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  status TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  decided_by TEXT,
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_timesheets (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  hours_tenths INTEGER NOT NULL,
  hourly_rate_minor INTEGER NOT NULL,
  billable INTEGER NOT NULL DEFAULT 1,
  billed INTEGER NOT NULL DEFAULT 0,
  work_date TEXT NOT NULL
);

