CREATE TABLE IF NOT EXISTS saved_views (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  user_id UUID NOT NULL,
  screen_key TEXT NOT NULL,
  name TEXT NOT NULL,
  filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  columns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE saved_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY saved_views_org_isolation ON saved_views USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  user_id UUID,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  record_ref TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  is_muted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_org_isolation ON notifications USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  density TEXT NOT NULL DEFAULT 'COMFORTABLE',
  theme TEXT NOT NULL DEFAULT 'LIGHT',
  locale TEXT NOT NULL DEFAULT 'en',
  widgets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_preferences_org_isolation ON user_preferences USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS import_jobs (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  entity_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  total_rows INTEGER NOT NULL,
  valid_rows INTEGER NOT NULL,
  error_rows INTEGER NOT NULL,
  status TEXT NOT NULL,
  imported_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE import_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY import_jobs_org_isolation ON import_jobs USING (org_id = current_setting('app.org_id', true)::uuid);

