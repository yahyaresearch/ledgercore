-- Extended schema for multi-currency FX rates, accrual schedules, GST/TDS tax invoices,
-- Input Tax Credit (ITC) claims, AR dunning cases, and chained audit hash anchors.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS fx_rates (
    id TEXT PRIMARY KEY,
    base_currency TEXT NOT NULL,
    quote_currency TEXT NOT NULL,
    rate_micros INTEGER NOT NULL CHECK (rate_micros > 0), -- 1_000_000 = 1.000000
    effective_date TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'MANUAL',
    created_at TEXT NOT NULL,
    UNIQUE (base_currency, quote_currency, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_fx_rates_pair_date
    ON fx_rates (base_currency, quote_currency, effective_date DESC);

CREATE TABLE IF NOT EXISTS accrual_schedules (
    id TEXT PRIMARY KEY,
    schedule_type TEXT NOT NULL CHECK (schedule_type IN ('PREPAID_EXPENSE', 'DEFERRED_REVENUE')),
    reference TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    total_amount_minor INTEGER NOT NULL CHECK (total_amount_minor > 0),
    currency TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    source_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    target_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    method TEXT NOT NULL CHECK (method IN ('STRAIGHT_LINE', 'DAILY_PRO_RATA')),
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accrual_periods (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL REFERENCES accrual_schedules(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'POSTED', 'SKIPPED')),
    journal_entry_id TEXT REFERENCES journal_entries(id),
    posted_at TEXT,
    UNIQUE (schedule_id, period_key)
);

CREATE INDEX IF NOT EXISTS idx_accrual_periods_key_status
    ON accrual_periods (period_key, status);

CREATE TABLE IF NOT EXISTS tax_invoices (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL UNIQUE,
    direction TEXT NOT NULL CHECK (direction IN ('OUTBOUND', 'INBOUND')),
    counterparty_name TEXT NOT NULL,
    counterparty_gstin TEXT,
    counterparty_email TEXT,
    supply_type TEXT NOT NULL CHECK (supply_type IN ('INTRA_STATE', 'INTER_STATE', 'EXPORT_ZERO_RATED')),
    currency TEXT NOT NULL,
    issue_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    subtotal_taxable_minor INTEGER NOT NULL CHECK (subtotal_taxable_minor >= 0),
    total_cgst_minor INTEGER NOT NULL CHECK (total_cgst_minor >= 0),
    total_sgst_minor INTEGER NOT NULL CHECK (total_sgst_minor >= 0),
    total_igst_minor INTEGER NOT NULL CHECK (total_igst_minor >= 0),
    total_tax_minor INTEGER NOT NULL CHECK (total_tax_minor >= 0),
    tds_section TEXT,
    tds_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tds_rate_bps >= 0),
    tds_withheld_minor INTEGER NOT NULL DEFAULT 0 CHECK (tds_withheld_minor >= 0),
    grand_total_minor INTEGER NOT NULL CHECK (grand_total_minor >= 0),
    payable_minor INTEGER NOT NULL CHECK (payable_minor >= 0),
    paid_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID')),
    lines_json TEXT NOT NULL,
    hsn_summary_json TEXT NOT NULL,
    journal_entry_id TEXT REFERENCES journal_entries(id),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tax_invoices_direction_status
    ON tax_invoices (direction, status, due_date);

CREATE TABLE IF NOT EXISTS itc_credits (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL REFERENCES tax_invoices(id) ON DELETE RESTRICT,
    period_key TEXT NOT NULL,
    supplier_gstin TEXT NOT NULL,
    cgst_minor INTEGER NOT NULL CHECK (cgst_minor >= 0),
    sgst_minor INTEGER NOT NULL CHECK (sgst_minor >= 0),
    igst_minor INTEGER NOT NULL CHECK (igst_minor >= 0),
    total_itc_minor INTEGER NOT NULL CHECK (total_itc_minor >= 0),
    eligibility_status TEXT NOT NULL CHECK (
        eligibility_status IN ('ELIGIBLE', 'INELIGIBLE_BLOCKED', 'PARTIAL', 'CLAIMED', 'REVERSED')
    ),
    blocked_reason TEXT,
    claimed_period_key TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_itc_credits_period_status
    ON itc_credits (period_key, eligibility_status);

CREATE TABLE IF NOT EXISTS dunning_cases (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL UNIQUE REFERENCES tax_invoices(id) ON DELETE RESTRICT,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    currency TEXT NOT NULL,
    principal_minor INTEGER NOT NULL CHECK (principal_minor >= 0),
    outstanding_minor INTEGER NOT NULL CHECK (outstanding_minor >= 0),
    late_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (late_fee_minor >= 0),
    due_date TEXT NOT NULL,
    days_past_due INTEGER NOT NULL DEFAULT 0 CHECK (days_past_due >= 0),
    aging_bucket TEXT NOT NULL CHECK (aging_bucket IN ('CURRENT', '0-30', '31-60', '61-90', '90+')),
    stage TEXT NOT NULL CHECK (
        stage IN ('CURRENT', 'REMINDER_1', 'REMINDER_2', 'FINAL_NOTICE', 'COLLECTIONS', 'SETTLED')
    ),
    last_action_at TEXT,
    next_action_date TEXT,
    history_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dunning_cases_stage_bucket
    ON dunning_cases (stage, aging_bucket);

CREATE TABLE IF NOT EXISTS audit_hash_anchor (
    seq INTEGER PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    chain_hash TEXT NOT NULL,
    anchored_at TEXT NOT NULL
);
