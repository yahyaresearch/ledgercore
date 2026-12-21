# LedgerCore User Guide

LedgerCore is an offline-first double-entry accounting, billing, inventory, payroll, and GST compliance suite built on Node 24, `node:sqlite`, and zero runtime npm dependencies.

## 1. First-Run Setup
1. Start the application and open it in your browser.
2. When the database has no users, LedgerCore opens the **Initial Business Setup** wizard.
3. Enter your business name, owner name, email, password (minimum 8 characters), optional GSTIN, base currency, fiscal year start month, and invoice prefix.
4. On completion, the first `ADMIN` account is created and `/api/setup` is permanently locked (`403 Forbidden`).

## 2. Daily Workflows
- **Customers & Leads:** Maintain party profiles with GSTIN, PAN, billing state, and payment terms.
- **Quotes & Invoices:** Create quotes, convert to tax invoices, split CGST/SGST vs IGST automatically by place of supply, and print A4 or 80mm thermal receipts.
- **Expenses & Bills:** Record vendor bills, run three-way matches against PO and GRN, and track payables.
- **Bank Reconciliation:** Upload bank CSV statements, auto-match by amount/date/reference, and resolve differences.
- **Inventory & COGS:** Track items by warehouse using FIFO or weighted-average valuation.
- **Payroll:** Configure statutory rates (PF, ESI, PT) in the UI; preview, lock, and post monthly payroll runs.
- **Reports & Exports:** Export Trial Balance, P&L, Balance Sheet, aging, GST, and TDS reports in CSV, PDF, XLSX, Tally XML, or ZIP packs.

## 3. Offline-First Operation & Sync
All reads and writes run directly against the local SQLite database. If Supabase credentials are omitted from environment variables or settings, sync stays cleanly disabled and LedgerCore runs 100% locally. When configured, mutations queue in `sync_outbox` and sync with exponential backoff.

## 4. Roles & Access Control
- `ADMIN`: Full access including users, roles, settings, backups, and Clear Workspace.
- `ACCOUNTANT`: Accounting, journals, invoices, bills, inventory, payroll, tax exports, and reports.
- `SALES`: CRM, customers, quotes, invoices, and read-only inventory.
- `VIEWER`: Read-only access across non-sensitive modules.
