# LedgerCore

Production-ready **Hexagonal (Ports & Adapters) + CQRS Double-Entry Accounting, Tax Compliance, Inventory, Procurement, Payroll & CRM ERP** built on Node.js 24 native erasable TypeScript, zero runtime `npm` dependencies, transactional `node:sqlite`, and a responsive web + Electron desktop interface.

## Key Modules
- **Core Ledger & Statements**: Chart of Accounts, balanced double-entry journals, counter-posting reversals, fiscal period locks, Trial Balance, P&L, Balance Sheet, Cash Flow, and SHA-256 audit hash-chain verifier.
- **Security & Setup**: First-run Setup Wizard (no default credentials), scrypt password hashing, HttpOnly `SameSite=Strict` sessions, 4-role RBAC (`ADMIN`, `ACCOUNTANT`, `SALES`, `VIEWER`), login lockout, encrypted AES-256-GCM backup/restore, and Settings Danger Zone.
- **Sales, CRM & Portal**: Leads pipeline, quotes, tax invoices, receipts, recurring subscriptions, tickets/tasks, and token-scoped read-only Customer/Vendor Portal (`web/portal.html`).
- **Purchases, Inventory & Payroll**: Multi-warehouse FIFO/Weighted-Avg inventory & COGS, Purchase Orders, partial GRNs, 3-way match, editable statutory PF/ESI/PT payroll runs with payslip PDFs, and in-process Scheduler.
- **India Tax & Compliance**: GSTR-1/3B JSON/CSV/PDF, GSTR-2B ITC reconciliation, TDS 26Q/16A, Cost Centers, Budgets & 12-month Cashflow Forecast, Fixed Assets (SLM/WDV), Bank Reconciliation, FX Revaluation, and Accruals.
- **Offline-First Sync & Print**: Works 100% offline with SQLite; optional Supabase REST sync via `sync_outbox`. Built-in A4 & 80mm thermal PDF/HTML template editor.

## Migrations
- SQLite (`migrations/001`–`011`) auto-applied in order via `schema_migrations`.
- Matching PostgreSQL/Supabase migrations in `supabase/migrations/` with RLS policies.

## Commands
```bash
npm start      # Start HTTP server (default http://127.0.0.1:4173)
npm test       # Typecheck (tsc --noEmit) + full unit/E2E test suite
npm run smoke  # Headless browser UI smoke test across all 27 screens
```
