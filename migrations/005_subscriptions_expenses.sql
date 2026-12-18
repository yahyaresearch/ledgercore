-- Migration 005: Recurring Subscriptions, Expense Claims, Vendor Bills, and Reminder Templates
-- Compatible with SQLite (LedgerCore local store)

CREATE TABLE IF NOT EXISTS recurring_subscriptions (
  id TEXT PRIMARY KEY,
  subscription_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('MONTHLY', 'QUARTERLY', 'ANNUAL')),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED', 'PAST_DUE')),
  currency TEXT NOT NULL DEFAULT 'INR',
  base_amount_minor INTEGER NOT NULL CHECK (base_amount_minor >= 0),
  discount_bps INTEGER NOT NULL DEFAULT 0 CHECK (discount_bps >= 0 AND discount_bps <= 10000),
  tax_rate_bps INTEGER NOT NULL DEFAULT 1800 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  net_amount_minor INTEGER NOT NULL CHECK (net_amount_minor >= 0),
  start_date TEXT NOT NULL,
  next_billing_date TEXT NOT NULL,
  last_billed_date TEXT,
  trial_end_date TEXT,
  auto_renew INTEGER NOT NULL DEFAULT 1,
  invoices_generated INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recurring_subs_status ON recurring_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_recurring_subs_next_date ON recurring_subscriptions(next_billing_date);
CREATE INDEX IF NOT EXISTS idx_recurring_subs_customer ON recurring_subscriptions(customer_name);

CREATE TABLE IF NOT EXISTS expense_claims (
  id TEXT PRIMARY KEY,
  claim_number TEXT NOT NULL UNIQUE,
  employee_name TEXT NOT NULL,
  employee_email TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT 'General',
  category TEXT NOT NULL CHECK (category IN ('TRAVEL', 'MEALS', 'SOFTWARE', 'OFFICE_SUPPLIES', 'UTILITIES', 'MARKETING', 'OTHER')),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'REIMBURSED')),
  currency TEXT NOT NULL DEFAULT 'INR',
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  tax_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
  total_amount_minor INTEGER NOT NULL CHECK (total_amount_minor > 0),
  expense_date TEXT NOT NULL,
  merchant_name TEXT NOT NULL DEFAULT '',
  receipt_ref TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  approved_by TEXT,
  approved_at TEXT,
  reimbursed_at TEXT,
  journal_entry_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_expense_claims_status ON expense_claims(status);
CREATE INDEX IF NOT EXISTS idx_expense_claims_employee ON expense_claims(employee_name);
CREATE INDEX IF NOT EXISTS idx_expense_claims_date ON expense_claims(expense_date);

CREATE TABLE IF NOT EXISTS vendor_bills (
  id TEXT PRIMARY KEY,
  bill_number TEXT NOT NULL UNIQUE,
  vendor_name TEXT NOT NULL,
  vendor_gstin TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'RECEIVED', 'APPROVED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED')),
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor >= 0),
  tax_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
  tds_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (tds_amount_minor >= 0),
  total_payable_minor INTEGER NOT NULL CHECK (total_payable_minor >= 0),
  paid_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount_minor >= 0),
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  category TEXT NOT NULL DEFAULT 'OPERATIONS',
  notes TEXT NOT NULL DEFAULT '',
  journal_entry_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_bills_status ON vendor_bills(status);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_due_date ON vendor_bills(due_date);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_vendor ON vendor_bills(vendor_name);

CREATE TABLE IF NOT EXISTS reminder_templates (
  id TEXT PRIMARY KEY,
  template_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'IN_APP')),
  trigger_event TEXT NOT NULL CHECK (trigger_event IN ('INVOICE_DUE', 'INVOICE_OVERDUE', 'SUBSCRIPTION_RENEWAL', 'TRIAL_ENDING', 'BILL_DUE', 'QUOTE_FOLLOWUP')),
  days_offset INTEGER NOT NULL DEFAULT 0,
  subject_template TEXT NOT NULL DEFAULT '',
  body_template TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reminder_templates_event ON reminder_templates(trigger_event);
CREATE INDEX IF NOT EXISTS idx_reminder_templates_active ON reminder_templates(is_active);
