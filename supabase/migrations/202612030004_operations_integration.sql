CREATE TABLE IF NOT EXISTS outbound_webhooks (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE outbound_webhooks ENABLE ROW LEVEL SECURITY;
CREATE POLICY outbound_webhooks_org_isolation ON outbound_webhooks USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_keys_org_isolation ON api_keys USING (org_id = current_setting('app.org_id', true)::uuid);

CREATE TABLE IF NOT EXISTS message_templates (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL,
  channel TEXT NOT NULL,
  template_key TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE message_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_templates_org_isolation ON message_templates USING (org_id = current_setting('app.org_id', true)::uuid);

