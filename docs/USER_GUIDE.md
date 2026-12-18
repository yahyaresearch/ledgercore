# LedgerCore User Guide

## First-Run Setup
1. Open the app in your browser (or Electron desktop shell).
2. Enter your business name, owner name, email, password (min 8 chars), optional GSTIN, base currency, fiscal year start, and invoice prefix.
3. Submit to create the ADMIN account and lock `/api/setup`.

## Daily Operations
- **Keyboard Shortcuts**: Press `Ctrl+K` (or `Cmd+K`) to open the Command Palette, or `?` for the shortcuts dialog.
- **Invoices & Printing**: Create invoices under Sales/CRM, then use **Print**, **Download PDF**, or **Download 80mm** via the Print Templates engine.
- **Inventory & Procurement**: Manage warehouses/items under Inventory, create Purchase Orders, record partial/full GRNs, and run 3-way matching.
- **Payroll**: Configure statutory rates (PF, ESI, PT) in Payroll, enter attendance/LOP days, preview, lock, and post monthly runs.
- **Bank Reconciliation**: Upload bank CSVs, auto-match or manually match transactions, and mark periods reconciled.

## Month-End Checklist
1. Run monthly depreciation under Fixed Assets.
2. Run unrealized FX revaluation and accrued expenses.
3. Review GSTR-1 / GSTR-3B and TDS Form 26Q/16A under Compliance.
4. Check Audit & Anomalies for flagged entries.
5. Create an encrypted backup under Settings -> Backup & Restore.

