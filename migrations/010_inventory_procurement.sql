-- Inventory warehouses, items, stock ledger, batches, adjustments, transfers, POs, GRNs, and purchase returns.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS warehouses (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    hsn_code TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT 'PCS',
    valuation_method TEXT NOT NULL DEFAULT 'FIFO' CHECK (valuation_method IN ('FIFO', 'WEIGHTED_AVG')),
    reorder_level INTEGER NOT NULL DEFAULT 0,
    allow_negative INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_batches (
    id TEXT PRIMARY KEY,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    received_at TEXT NOT NULL,
    qty_received INTEGER NOT NULL,
    qty_remaining INTEGER NOT NULL,
    unit_cost_minor INTEGER NOT NULL,
    idempotency_key TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS stock_ledger (
    id TEXT PRIMARY KEY,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT')),
    qty_delta INTEGER NOT NULL,
    unit_cost_minor INTEGER NOT NULL,
    total_cost_minor INTEGER NOT NULL,
    reference_id TEXT NOT NULL,
    journal_id TEXT,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
    id TEXT PRIMARY KEY,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    qty_delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    journal_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_transfers (
    id TEXT PRIMARY KEY,
    from_warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    to_warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    qty INTEGER NOT NULL CHECK (qty > 0),
    total_cost_minor INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    po_number TEXT NOT NULL UNIQUE,
    vendor_id TEXT NOT NULL,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'APPROVED', 'PARTIALLY_RECEIVED', 'CLOSED', 'CANCELLED')),
    total_minor INTEGER NOT NULL DEFAULT 0,
    approved_by TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id TEXT PRIMARY KEY,
    po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items(id),
    qty_ordered INTEGER NOT NULL CHECK (qty_ordered > 0),
    qty_received INTEGER NOT NULL DEFAULT 0,
    unit_cost_minor INTEGER NOT NULL CHECK (unit_cost_minor >= 0)
);

CREATE TABLE IF NOT EXISTS goods_receipts (
    id TEXT PRIMARY KEY,
    grn_number TEXT NOT NULL UNIQUE,
    po_id TEXT NOT NULL REFERENCES purchase_orders(id),
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
    journal_id TEXT,
    received_by TEXT NOT NULL,
    received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS goods_receipt_lines (
    id TEXT PRIMARY KEY,
    grn_id TEXT NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
    po_line_id TEXT NOT NULL REFERENCES purchase_order_lines(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    qty_received INTEGER NOT NULL CHECK (qty_received > 0),
    unit_cost_minor INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_returns (
    id TEXT PRIMARY KEY,
    grn_id TEXT NOT NULL REFERENCES goods_receipts(id),
    item_id TEXT NOT NULL REFERENCES items(id),
    qty_returned INTEGER NOT NULL CHECK (qty_returned > 0),
    reason TEXT NOT NULL,
    debit_note_minor INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
);

