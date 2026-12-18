-- Supabase / PostgreSQL migration for offline sync outbox, checkpoints, and conflict logs.

CREATE TABLE IF NOT EXISTS sync_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
    payload_json JSONB NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'PENDING',
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    synced_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sync_checkpoints (
    org_id UUID NOT NULL,
    table_name TEXT NOT NULL,
    last_pulled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_pushed_at TIMESTAMPTZ,
    PRIMARY KEY (org_id, table_name)
);

CREATE TABLE IF NOT EXISTS conflict_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL,
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    local_payload_json JSONB NOT NULL,
    remote_payload_json JSONB NOT NULL,
    resolution TEXT NOT NULL DEFAULT 'PENDING',
    resolved_by TEXT,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE sync_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE conflict_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY sync_outbox_org ON sync_outbox USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY sync_checkpoints_org ON sync_checkpoints USING (org_id = (auth.jwt() ->> 'org_id')::uuid);
CREATE POLICY conflict_logs_org ON conflict_logs USING (org_id = (auth.jwt() ->> 'org_id')::uuid);

