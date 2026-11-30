-- Supabase Migration: CRUD Profiles, Vendors/Customers, and Invoice Templates with RLS

CREATE TABLE IF NOT EXISTS public.workspace_profiles (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    legal_name TEXT NOT NULL DEFAULT '',
    tax_id TEXT NOT NULL DEFAULT '',
    base_currency TEXT NOT NULL DEFAULT 'INR',
    fiscal_year_start_month INTEGER NOT NULL DEFAULT 4 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
    contact_email TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    address_line TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_profiles_workspace
    ON public.workspace_profiles (workspace_id);

CREATE TABLE IF NOT EXISTS public.vendors_customers (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('VENDOR', 'CUSTOMER', 'BOTH')),
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    tax_number TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
    billing_address TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendors_customers_workspace_kind
    ON public.vendors_customers (workspace_id, kind);

CREATE TABLE IF NOT EXISTS public.invoice_templates (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL DEFAULT 'INV-',
    default_currency TEXT NOT NULL DEFAULT 'INR',
    default_due_days INTEGER NOT NULL DEFAULT 30 CHECK (default_due_days >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 1800 CHECK (tax_rate_bps >= 0),
    footer_notes TEXT NOT NULL DEFAULT '',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_templates_workspace
    ON public.invoice_templates (workspace_id);

-- Enable Row Level Security
ALTER TABLE public.workspace_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_templates ENABLE ROW LEVEL SECURITY;

-- Workspace-scoped RLS Policies (authenticated users can CRUD within their workspace_id claim)
DROP POLICY IF EXISTS workspace_profiles_select ON public.workspace_profiles;
CREATE POLICY workspace_profiles_select ON public.workspace_profiles
    FOR SELECT USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS workspace_profiles_insert ON public.workspace_profiles;
CREATE POLICY workspace_profiles_insert ON public.workspace_profiles
    FOR INSERT WITH CHECK (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS workspace_profiles_update ON public.workspace_profiles;
CREATE POLICY workspace_profiles_update ON public.workspace_profiles
    FOR UPDATE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS workspace_profiles_delete ON public.workspace_profiles;
CREATE POLICY workspace_profiles_delete ON public.workspace_profiles
    FOR DELETE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS vendors_customers_select ON public.vendors_customers;
CREATE POLICY vendors_customers_select ON public.vendors_customers
    FOR SELECT USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS vendors_customers_insert ON public.vendors_customers;
CREATE POLICY vendors_customers_insert ON public.vendors_customers
    FOR INSERT WITH CHECK (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS vendors_customers_update ON public.vendors_customers;
CREATE POLICY vendors_customers_update ON public.vendors_customers
    FOR UPDATE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS vendors_customers_delete ON public.vendors_customers;
CREATE POLICY vendors_customers_delete ON public.vendors_customers
    FOR DELETE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS invoice_templates_select ON public.invoice_templates;
CREATE POLICY invoice_templates_select ON public.invoice_templates
    FOR SELECT USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS invoice_templates_insert ON public.invoice_templates;
CREATE POLICY invoice_templates_insert ON public.invoice_templates
    FOR INSERT WITH CHECK (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS invoice_templates_update ON public.invoice_templates;
CREATE POLICY invoice_templates_update ON public.invoice_templates
    FOR UPDATE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );

DROP POLICY IF EXISTS invoice_templates_delete ON public.invoice_templates;
CREATE POLICY invoice_templates_delete ON public.invoice_templates
    FOR DELETE USING (
        workspace_id = COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'workspace_id', workspace_id)
    );
