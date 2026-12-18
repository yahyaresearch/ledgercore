# LedgerCore Final Check

## Route Permissions
- Public (no auth): `GET /api/health`, `GET /api/setup/status`, `POST /api/setup`, `POST /api/auth/login`, `GET /api/portal/view` (token-scoped)
- Authenticated (`ADMIN`, `ACCOUNTANT`, `SALES`, `VIEWER` per RBAC map):
  - `journals`, `accounts`, `crm`, `expenses`, `reports`, `budgets`, `assets`, `reconcile`, `fx`, `accruals`, `templates`, `export`, `cost_centers`, `inventory`, `procurement`, `attachments`: role-checked via `requirePermission`
  - `gst`, `tds`, `payroll`, `anomalies`: `ADMIN` / `ACCOUNTANT`
  - `settings`, `backup`, `users`, `scheduler`, `sync`: `ADMIN`

## Tables & Sync Status
- Synced via `sync_outbox`: `accounts`, `journal_entries`, `journal_lines`, `customers`, `vendors`, `invoices`, `vendor_bills`, `budget_plans`, `budget_lines`, `fixed_assets`, `print_templates`, `gst_return_periods`, `tds_deductions`, `cost_centers`, `warehouses`, `items`, `stock_ledger`, `purchase_orders`, `goods_receipts`, `employees`, `payroll_runs`, `attachments` (metadata only)
- Excluded from sync: `users`, `user_sessions`, `backup_log`, `export_log`, `print_jobs`, `portal_tokens`, `job_run_log`, `anomaly_flags`

## Environment Variables
`PORT`, `LEDGERCORE_DB_PATH`, `LEDGERCORE_LOG_DIR`, `LEDGERCORE_ATTACHMENTS_DIR`, `LEDGERCORE_BACKUP_DIR`, `DEMO`, `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`

