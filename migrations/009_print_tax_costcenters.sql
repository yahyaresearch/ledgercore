-- Print templates, print jobs, GST returns, TDS sections/deductions/challans, cost centers, and export log.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS print_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    doc_type TEXT NOT NULL CHECK (doc_type IN ('INVOICE', 'QUOTE', 'RECEIPT')),
    paper_size TEXT NOT NULL CHECK (paper_size IN ('A4', '80mm', '58mm')),
    is_builtin INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    config_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS print_jobs (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL REFERENCES print_templates(id),
    doc_type TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    output_format TEXT NOT NULL CHECK (output_format IN ('HTML', 'PDF', 'ESCPOS')),
    actor_id TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gst_return_periods (
    id TEXT PRIMARY KEY,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR1', 'GSTR3B')),
    period_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FILED')),
    filed_by TEXT,
    filed_at TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    UNIQUE (return_type, period_key)
);

CREATE TABLE IF NOT EXISTS gst_return_lines (
    id TEXT PRIMARY KEY,
    return_id TEXT NOT NULL REFERENCES gst_return_periods(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    gstin TEXT NOT NULL DEFAULT '',
    place_of_supply TEXT NOT NULL DEFAULT '',
    hsn_code TEXT NOT NULL DEFAULT '',
    taxable_minor INTEGER NOT NULL DEFAULT 0,
    cgst_minor INTEGER NOT NULL DEFAULT 0,
    sgst_minor INTEGER NOT NULL DEFAULT 0,
    igst_minor INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tds_sections (
    section_code TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    rate_bps INTEGER NOT NULL,
    single_threshold_minor INTEGER NOT NULL,
    annual_threshold_minor INTEGER NOT NULL
);

INSERT OR IGNORE INTO tds_sections (section_code, description, rate_bps, single_threshold_minor, annual_threshold_minor) VALUES
    ('194C', 'Contractors & Sub-contractors', 100, 3000000, 10000000),
    ('194J', 'Professional & Technical Fees', 1000, 3000000, 3000000),
    ('194I', 'Rent of Land/Building/Machinery', 1000, 24000000, 24000000),
    ('194H', 'Commission & Brokerage', 500, 1500000, 1500000),
    ('194Q', 'Purchase of Goods', 10, 500000000, 500000000);

CREATE TABLE IF NOT EXISTS tds_deductions (
    id TEXT PRIMARY KEY,
    vendor_id TEXT NOT NULL,
    vendor_pan TEXT NOT NULL DEFAULT '',
    bill_id TEXT NOT NULL,
    section_code TEXT NOT NULL REFERENCES tds_sections(section_code),
    gross_amount_minor INTEGER NOT NULL,
    tds_amount_minor INTEGER NOT NULL,
    deducted_at TEXT NOT NULL,
    challan_id TEXT
);

CREATE TABLE IF NOT EXISTS tds_challans (
    id TEXT PRIMARY KEY,
    bsr_code TEXT NOT NULL,
    challan_serial TEXT NOT NULL,
    deposit_date TEXT NOT NULL,
    section_code TEXT NOT NULL REFERENCES tds_sections(section_code),
    amount_minor INTEGER NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cost_centers (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    level_type TEXT NOT NULL CHECK (level_type IN ('BRANCH', 'DEPARTMENT', 'PROJECT')),
    parent_id TEXT REFERENCES cost_centers(id),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_line_cost_centers (
    id TEXT PRIMARY KEY,
    journal_line_id TEXT NOT NULL,
    cost_center_id TEXT NOT NULL REFERENCES cost_centers(id),
    percentage_bps INTEGER NOT NULL CHECK (percentage_bps > 0 AND percentage_bps <= 10000),
    amount_minor INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS export_log (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    report_name TEXT NOT NULL,
    export_format TEXT NOT NULL CHECK (export_format IN ('CSV', 'PDF', 'JSON')),
    filters_json TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

