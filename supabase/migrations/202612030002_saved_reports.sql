CREATE TABLE IF NOT EXISTS saved_reports (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  source_key TEXT NOT NULL,
  columns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE saved_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY saved_reports_org_isolation ON saved_reports USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS report_snapshots (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  report_key TEXT NOT NULL,
  title TEXT NOT NULL,
  row_count INTEGER NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE report_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_snapshots_org_isolation ON report_snapshots USING (org_id = current_setting('app.org_id', true)::uuid);

