CREATE TABLE IF NOT EXISTS recurring_templates (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL,
  next_run_date DATE NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE recurring_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY recurring_templates_org_isolation ON recurring_templates USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS bank_rules (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  match_text TEXT NOT NULL,
  min_minor BIGINT NOT NULL DEFAULT 0,
  max_minor BIGINT NOT NULL DEFAULT 0,
  target_account_id UUID NOT NULL,
  priority INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE bank_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_rules_org_isolation ON bank_rules USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS petty_cash_vouchers (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  voucher_no TEXT NOT NULL,
  voucher_date DATE NOT NULL,
  direction TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  purpose TEXT NOT NULL,
  float_limit_minor BIGINT NOT NULL DEFAULT 5000000,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE petty_cash_vouchers ENABLE ROW LEVEL SECURITY;
CREATE POLICY petty_cash_vouchers_org_isolation ON petty_cash_vouchers USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS loan_schedules (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  lender_name TEXT NOT NULL,
  principal_minor BIGINT NOT NULL,
  annual_rate_bps INTEGER NOT NULL,
  tenure_months INTEGER NOT NULL,
  method TEXT NOT NULL,
  start_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE loan_schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY loan_schedules_org_isolation ON loan_schedules USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS company_entities (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  gstin TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE company_entities ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_entities_org_isolation ON company_entities USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS approval_rules (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  entity_type TEXT NOT NULL,
  min_amount_minor BIGINT NOT NULL,
  required_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE approval_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY approval_rules_org_isolation ON approval_rules USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  status TEXT NOT NULL,
  requested_by UUID NOT NULL,
  decided_by UUID,
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY approval_requests_org_isolation ON approval_requests USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS project_timesheets (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  project_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  hours_tenths INTEGER NOT NULL,
  hourly_rate_minor BIGINT NOT NULL,
  billable BOOLEAN NOT NULL DEFAULT TRUE,
  billed BOOLEAN NOT NULL DEFAULT FALSE,
  work_date DATE NOT NULL
);
ALTER TABLE project_timesheets ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_timesheets_org_isolation ON project_timesheets USING (org_id = current_setting('app.org_id', true)::uuid);

