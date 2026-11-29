-- Production PostgreSQL / Supabase schema for ledgercore Hexagonal + CQRS ERP.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    legal_name TEXT NOT NULL,
    base_currency CHAR(3) NOT NULL DEFAULT 'INR',
    gstin TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS org_members (
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('OWNER', 'CONTROLLER', 'ACCOUNTANT', 'AUDITOR')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code TEXT NOT NULL, name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, code)
);

CREATE TABLE IF NOT EXISTS fiscal_periods (
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL CHECK (period_key ~ '^\d{4}-\d{2}$'),
    status TEXT NOT NULL CHECK (status IN ('OPEN', 'LOCKED')),
    locked_by UUID, locked_at TIMESTAMPTZ,
    PRIMARY KEY (org_id, period_key)
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    entry_date DATE NOT NULL, period_key TEXT NOT NULL, reference TEXT NOT NULL, description TEXT NOT NULL,
    currency CHAR(3) NOT NULL, status TEXT NOT NULL CHECK (status IN ('POSTED', 'REVERSED')),
    reversed_by_id UUID REFERENCES journal_entries(id), idempotency_key TEXT,
    created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_pg_je_org_period ON journal_entries (org_id, period_key, entry_date);

CREATE TABLE IF NOT EXISTS journal_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    side TEXT NOT NULL CHECK (side IN ('DEBIT', 'CREDIT')),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    tax_code TEXT, memo TEXT
);
CREATE INDEX IF NOT EXISTS idx_pg_jl_org_account ON journal_lines (org_id, account_id);

CREATE TABLE IF NOT EXISTS bank_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    bank_account_id UUID NOT NULL REFERENCES accounts(id),
    txn_date DATE NOT NULL, amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW')),
    raw_reference TEXT NOT NULL, counterparty TEXT NOT NULL,
    reconciled_entry_id UUID REFERENCES journal_entries(id), match_confidence DOUBLE PRECISION,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fx_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    base_currency CHAR(3) NOT NULL, quote_currency CHAR(3) NOT NULL,
    rate_micros BIGINT NOT NULL CHECK (rate_micros > 0),
    effective_date DATE NOT NULL, source TEXT NOT NULL DEFAULT 'MANUAL',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, base_currency, quote_currency, effective_date)
);

CREATE TABLE IF NOT EXISTS accrual_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL CHECK (schedule_type IN ('PREPAID_EXPENSE', 'DEFERRED_REVENUE')),
    reference TEXT NOT NULL, description TEXT NOT NULL,
    total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor > 0), currency CHAR(3) NOT NULL,
    start_date DATE NOT NULL, end_date DATE NOT NULL,
    source_account_id UUID NOT NULL REFERENCES accounts(id), target_account_id UUID NOT NULL REFERENCES accounts(id),
    method TEXT NOT NULL CHECK (method IN ('STRAIGHT_LINE', 'DAILY_PRO_RATA')),
    status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
    created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, reference)
);

CREATE TABLE IF NOT EXISTS accrual_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    schedule_id UUID NOT NULL REFERENCES accrual_schedules(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL, period_start DATE NOT NULL, period_end DATE NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'POSTED', 'SKIPPED')),
    journal_entry_id UUID REFERENCES journal_entries(id), posted_at TIMESTAMPTZ,
    UNIQUE (schedule_id, period_key)
);

CREATE TABLE IF NOT EXISTS tax_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    invoice_number TEXT NOT NULL, direction TEXT NOT NULL CHECK (direction IN ('OUTBOUND', 'INBOUND')),
    counterparty_name TEXT NOT NULL, counterparty_gstin TEXT,
    supply_type TEXT NOT NULL CHECK (supply_type IN ('INTRA_STATE', 'INTER_STATE', 'EXPORT_ZERO_RATED')),
    currency CHAR(3) NOT NULL, issue_date DATE NOT NULL, due_date DATE NOT NULL,
    subtotal_taxable_minor BIGINT NOT NULL, total_cgst_minor BIGINT NOT NULL DEFAULT 0,
    total_sgst_minor BIGINT NOT NULL DEFAULT 0, total_igst_minor BIGINT NOT NULL DEFAULT 0, total_tax_minor BIGINT NOT NULL DEFAULT 0,
    tds_section TEXT, tds_rate_bps INTEGER NOT NULL DEFAULT 0, tds_withheld_minor BIGINT NOT NULL DEFAULT 0,
    grand_total_minor BIGINT NOT NULL, payable_minor BIGINT NOT NULL, paid_minor BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID')),
    lines_json JSONB NOT NULL DEFAULT '[]'::jsonb, hsn_summary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    journal_entry_id UUID REFERENCES journal_entries(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_pg_tax_invoices_lines_gin ON tax_invoices USING GIN (lines_json);

CREATE TABLE IF NOT EXISTS itc_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES tax_invoices(id) ON DELETE RESTRICT,
    period_key TEXT NOT NULL, supplier_gstin TEXT NOT NULL,
    cgst_minor BIGINT NOT NULL DEFAULT 0, sgst_minor BIGINT NOT NULL DEFAULT 0,
    igst_minor BIGINT NOT NULL DEFAULT 0, total_itc_minor BIGINT NOT NULL DEFAULT 0,
    eligibility_status TEXT NOT NULL CHECK (eligibility_status IN ('ELIGIBLE', 'INELIGIBLE_BLOCKED', 'PARTIAL', 'CLAIMED', 'REVERSED')),
    blocked_reason TEXT, claimed_period_key TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dunning_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    invoice_id UUID NOT NULL REFERENCES tax_invoices(id) ON DELETE RESTRICT,
    customer_name TEXT NOT NULL, customer_email TEXT NOT NULL, currency CHAR(3) NOT NULL,
    principal_minor BIGINT NOT NULL, outstanding_minor BIGINT NOT NULL, late_fee_minor BIGINT NOT NULL DEFAULT 0,
    due_date DATE NOT NULL, days_past_due INTEGER NOT NULL DEFAULT 0,
    aging_bucket TEXT NOT NULL CHECK (aging_bucket IN ('CURRENT', '0-30', '31-60', '61-90', '90+')),
    stage TEXT NOT NULL CHECK (stage IN ('CURRENT', 'REMINDER_1', 'REMINDER_2', 'FINAL_NOTICE', 'COLLECTIONS', 'SETTLED')),
    last_action_at TIMESTAMPTZ, next_action_date DATE, history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS ledger_audit_log (
    seq BIGSERIAL PRIMARY KEY, org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    event_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL, actor_id TEXT NOT NULL,
    payload_json JSONB NOT NULL, checksum_sha256 CHAR(64) NOT NULL, recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_hash_anchor (
    seq BIGINT PRIMARY KEY REFERENCES ledger_audit_log(seq) ON DELETE RESTRICT,
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    event_id UUID NOT NULL UNIQUE, prev_hash CHAR(64) NOT NULL, entry_hash CHAR(64) NOT NULL,
    chain_hash CHAR(64) NOT NULL, anchored_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_organizations_updated BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_accounts_updated BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_accrual_schedules_updated BEFORE UPDATE ON accrual_schedules FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_tax_invoices_updated BEFORE UPDATE ON tax_invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_dunning_cases_updated BEFORE UPDATE ON dunning_cases FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS TRIGGER AS $$
BEGIN RAISE EXCEPTION 'ledger_audit_log is append-only; UPDATE and DELETE are prohibited'; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_immutable BEFORE UPDATE OR DELETE ON ledger_audit_log FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fx_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE accrual_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE accrual_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE itc_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE dunning_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_hash_anchor ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_member_select_orgs ON organizations FOR SELECT USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = organizations.id AND m.user_id = auth.uid()));
CREATE POLICY org_member_isolation_accounts ON accounts FOR ALL USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = accounts.org_id AND m.user_id = auth.uid()));
CREATE POLICY org_member_isolation_journals ON journal_entries FOR ALL USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = journal_entries.org_id AND m.user_id = auth.uid()));
CREATE POLICY org_member_isolation_journal_lines ON journal_lines FOR ALL USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = journal_lines.org_id AND m.user_id = auth.uid()));
CREATE POLICY org_member_isolation_invoices ON tax_invoices FOR ALL USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = tax_invoices.org_id AND m.user_id = auth.uid()));
CREATE POLICY org_member_isolation_dunning ON dunning_cases FOR ALL USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = dunning_cases.org_id AND m.user_id = auth.uid()));
CREATE POLICY org_member_read_audit ON ledger_audit_log FOR SELECT USING (EXISTS (SELECT 1 FROM org_members m WHERE m.org_id = ledger_audit_log.org_id AND m.user_id = auth.uid()));
