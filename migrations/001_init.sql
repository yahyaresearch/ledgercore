-- Initial schema for ledgercore double-entry accounting and tax reconciliation.
-- All monetary columns store signed 64-bit integer minor units (e.g., paise or cents)
-- to avoid floating-point drift during multi-currency tax and ledger rollups.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
    currency TEXT NOT NULL DEFAULT 'INR',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fiscal_periods (
    period_key TEXT PRIMARY KEY, -- YYYY-MM format
    status TEXT NOT NULL CHECK (status IN ('OPEN', 'LOCKED')),
    locked_by TEXT,
    locked_at TEXT
);

CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    entry_date TEXT NOT NULL,
    period_key TEXT NOT NULL,
    reference TEXT NOT NULL,
    description TEXT NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('POSTED', 'REVERSED')),
    reversed_by_id TEXT,
    idempotency_key TEXT UNIQUE,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_period ON journal_entries (period_key, entry_date);

CREATE TABLE IF NOT EXISTS journal_lines (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    side TEXT NOT NULL CHECK (side IN ('DEBIT', 'CREDIT')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    tax_code TEXT,
    memo TEXT
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines (account_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines (entry_id);

CREATE TABLE IF NOT EXISTS bank_transactions (
    id TEXT PRIMARY KEY,
    bank_account_id TEXT NOT NULL REFERENCES accounts(id),
    txn_date TEXT NOT NULL,
    amount_minor INTEGER NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW')),
    raw_reference TEXT NOT NULL,
    counterparty TEXT NOT NULL,
    reconciled_entry_id TEXT REFERENCES journal_entries(id),
    match_confidence REAL,
    imported_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bank_txn_unmatched ON bank_transactions (bank_account_id, reconciled_entry_id);

-- Append-only audit log recording every financial mutation and period state change.
-- Rows here must never be updated or deleted once written so external auditors can
-- reconstruct the full sequence of ledger state transitions.
CREATE TABLE IF NOT EXISTS ledger_audit_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    checksum_sha256 TEXT NOT NULL,
    recorded_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON ledger_audit_log (entity_type, entity_id);

