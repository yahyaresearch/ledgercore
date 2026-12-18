-- Supabase / PostgreSQL migration for inventory, stock ledger, and procurement.

CREATE TABLE IF NOT EXISTS warehouses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, code)
);

CREATE TABLE IF NOT EXISTS items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    sku TEXT NOT NULL,
    name TEXT NOT NULL,
    hsn_code TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT 'PCS',
    valuation_method TEXT NOT NULL DEFAULT 'FIFO',
    reorder_level INTEGER NOT NULL DEFAULT 0,
    allow_negative BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, sku)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    po_number TEXT NOT NULL,
    vendor_id TEXT NOT NULL,
    warehouse_id UUID NOT NULL REFERENCES warehouses(id),
    status TEXT NOT NULL,
    total_minor BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (org_id, po_number)
);

ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY warehouses_org ON warehouses USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY items_org ON items USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY po_org ON purchase_orders USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

