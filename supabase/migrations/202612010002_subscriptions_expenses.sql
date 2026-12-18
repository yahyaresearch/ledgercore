-- Supabase / PostgreSQL Migration: Recurring Subscriptions, Expense Claims, Vendor Bills, and Reminder Templates

CREATE TABLE IF NOT EXISTS public.recurring_subscriptions (
  id TEXT PRIMARY KEY,
  subscription_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('MONTHLY', 'QUARTERLY', 'ANNUAL')),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED', 'PAST_DUE')),
  currency TEXT NOT NULL DEFAULT 'INR',
  base_amount_minor BIGINT NOT NULL CHECK (base_amount_minor >= 0),
  discount_bps INTEGER NOT NULL DEFAULT 0 CHECK (discount_bps >= 0 AND discount_bps <= 10000),
  tax_rate_bps INTEGER NOT NULL DEFAULT 1800 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  net_amount_minor BIGINT NOT NULL CHECK (net_amount_minor >= 0),
  start_date DATE NOT NULL,
  next_billing_date DATE NOT NULL,
  last_billed_date DATE,
  trial_end_date DATE,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  invoices_generated INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recurring_subs_status ON public.recurring_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_recurring_subs_next_date ON public.recurring_subscriptions(next_billing_date);
CREATE INDEX IF NOT EXISTS idx_recurring_subs_customer ON public.recurring_subscriptions(customer_name);

CREATE TABLE IF NOT EXISTS public.expense_claims (
  id TEXT PRIMARY KEY,
  claim_number TEXT NOT NULL UNIQUE,
  employee_name TEXT NOT NULL,
  employee_email TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT 'General',
  category TEXT NOT NULL CHECK (category IN ('TRAVEL', 'MEALS', 'SOFTWARE', 'OFFICE_SUPPLIES', 'UTILITIES', 'MARKETING', 'OTHER')),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'REIMBURSED')),
  currency TEXT NOT NULL DEFAULT 'INR',
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  tax_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
  total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor > 0),
  expense_date DATE NOT NULL,
  merchant_name TEXT NOT NULL DEFAULT '',
  receipt_ref TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  reimbursed_at TIMESTAMPTZ,
  journal_entry_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_claims_status ON public.expense_claims(status);
CREATE INDEX IF NOT EXISTS idx_expense_claims_employee ON public.expense_claims(employee_name);
CREATE INDEX IF NOT EXISTS idx_expense_claims_date ON public.expense_claims(expense_date);

CREATE TABLE IF NOT EXISTS public.vendor_bills (
  id TEXT PRIMARY KEY,
  bill_number TEXT NOT NULL UNIQUE,
  vendor_name TEXT NOT NULL,
  vendor_gstin TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'RECEIVED', 'APPROVED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED')),
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal_minor BIGINT NOT NULL CHECK (subtotal_minor >= 0),
  tax_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount_minor >= 0),
  tds_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (tds_amount_minor >= 0),
  total_payable_minor BIGINT NOT NULL CHECK (total_payable_minor >= 0),
  paid_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_minor >= 0),
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  category TEXT NOT NULL DEFAULT 'OPERATIONS',
  notes TEXT NOT NULL DEFAULT '',
  journal_entry_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendor_bills_status ON public.vendor_bills(status);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_due_date ON public.vendor_bills(due_date);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_vendor ON public.vendor_bills(vendor_name);

CREATE TABLE IF NOT EXISTS public.reminder_templates (
  id TEXT PRIMARY KEY,
  template_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL', 'SMS', 'WHATSAPP', 'IN_APP')),
  trigger_event TEXT NOT NULL CHECK (trigger_event IN ('INVOICE_DUE', 'INVOICE_OVERDUE', 'SUBSCRIPTION_RENEWAL', 'TRIAL_ENDING', 'BILL_DUE', 'QUOTE_FOLLOWUP')),
  days_offset INTEGER NOT NULL DEFAULT 0,
  subject_template TEXT NOT NULL DEFAULT '',
  body_template TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminder_templates_event ON public.reminder_templates(trigger_event);
CREATE INDEX IF NOT EXISTS idx_reminder_templates_active ON public.reminder_templates(is_active);
