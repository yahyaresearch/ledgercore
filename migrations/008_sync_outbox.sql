-- Offline-first outbox queue, sync checkpoints, conflict logs, and device registry.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sync_outbox (
    id TEXT PRIMARY KEY,
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
    payload_json TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SYNCED', 'FAILED', 'CONFLICT')),
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    next_retry_at TEXT,
    created_at TEXT NOT NULL,
    synced_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON sync_outbox (status, next_retry_at, created_at);

CREATE TABLE IF NOT EXISTS sync_checkpoints (
    table_name TEXT PRIMARY KEY,
    last_pulled_at TEXT NOT NULL,
    last_pushed_at TEXT,
    sync_paused INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS conflict_logs (
    id TEXT PRIMARY KEY,
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    local_payload_json TEXT NOT NULL,
    remote_payload_json TEXT NOT NULL,
    resolution TEXT NOT NULL DEFAULT 'PENDING' CHECK (resolution IN ('PENDING', 'LOCAL_WINS', 'REMOTE_WINS', 'MERGED')),
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_registry (
    device_id TEXT PRIMARY KEY,
    device_name TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
);

