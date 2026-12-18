-- Supabase / PostgreSQL migration for print templates, GST returns, TDS, cost centers, and export log.

CREATE TABLE IF NOT EXISTS print_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    name TEXT NOT NULL,
    doc_type TEXT NOT NULL CHECK (doc_type IN ('INVOICE', 'QUOTE', 'RECEIPT')),
    paper_size TEXT NOT NULL CHECK (paper_size IN ('A4', '80mm', '58mm')),
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    config_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS gst_return_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR1', 'GSTR3B')),
    period_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    filed_by TEXT,
    filed_at TIMESTAMPTZ,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (org_id, return_type, period_key)
);

CREATE TABLE IF NOT EXISTS tds_deductions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    vendor_id TEXT NOT NULL,
    vendor_pan TEXT NOT NULL DEFAULT '',
    bill_id TEXT NOT NULL,
    section_code TEXT NOT NULL,
    gross_amount_minor BIGINT NOT NULL,
    tds_amount_minor BIGINT NOT NULL,
    deducted_at DATE NOT NULL,
    challan_id UUID
);

CREATE TABLE IF NOT EXISTS cost_centers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    level_type TEXT NOT NULL CHECK (level_type IN ('BRANCH', 'DEPARTMENT', 'PROJECT')),
    parent_id UUID REFERENCES cost_centers(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, code)
);

ALTER TABLE print_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE gst_return_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE tds_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;

CREATE POLICY print_templates_org ON print_templates USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY gst_returns_org ON gst_return_periods USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY tds_deductions_org ON tds_deductions USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY cost_centers_org ON cost_centers USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

