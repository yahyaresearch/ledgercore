# ledgercore

Production-structured **Hexagonal (Ports & Adapters) + CQRS Accounting & Tax ERP** built on Node 24 native erasable TypeScript, zero runtime `node_modules`, transactional `node:sqlite`, and a responsive Swiss Editorial Fintech web + Electron desktop interface.

## Architecture Overview

- **Migrations (`migrations/`, `supabase/migrations/`)**:
  - `001_init.sql`: Core chart of accounts, fiscal periods, double-entry journals, bank transactions, and append-only audit log.
  - `002_fx_dunning.sql`: Multi-currency FX rates, accrual schedules/periods, tax invoices, ITC credits, AR dunning cases, and cryptographic `audit_hash_anchor`.
  - `supabase/migrations/202611290001_supabase_init.sql`: Production PostgreSQL/Supabase schema with `UUID`, `BIGINT`, `JSONB`, triggers, immutability guards, and `RLS` isolation policies.
- **Ports (`src/ports/ledger_port.ts`)**: Repository interfaces, statement query port, audit anchor port, and `InProcessCqrsBus`.
- **Domain Engines (`src/domain/`)**:
  - `fx_engine.ts`: Direct/inverse lookup, BFS cross-currency triangulation, realized FX gain/loss, and unrealized revaluation posting.
  - `accruals.ts`: Prepaid expense & deferred revenue amortization (`STRAIGHT_LINE` / `DAILY_PRO_RATA`) and period runner.
  - `tax_compliance.ts`: GST CGST/SGST/IGST splits, Section 17(5) ITC eligibility, Credit/Debit notes, TDS withholding slabs (incl. 206AA), and HSN summary aggregation.
  - `dunning.ts`: AR invoice aging (`0-30`, `31-60`, `61-90`, `90+`), compound late-fee accrual, and monotonic escalation state machine.
  - `statements.ts`: Trial Balance, Profit & Loss, Balance Sheet (`Assets === Liabilities + Equity` invariant), and Indirect Cash Flow rollup.
  - `audit_verifier.ts`: SHA-256 payload and hash-chain integrity verifier.
- **Adapters & UI (`src/adapters/`, `web/`, `electron/`)**:
  - `sqlite_extended_repo.ts`, `seed_demo.ts`, `http_server.ts`, `src/main.ts`
  - Responsive Swiss Editorial web app (`web/index.html`, `web/styles/ledger.css`, `web/js/*`)
  - Electron desktop wrapper (`electron/main.cjs`, `electron/preload.cjs`)

## Running the Server & Tests

```bash
npm start
npm test
```

## Containerized Run

```bash
docker build -t ledgercore-erp .
docker run --rm -p 4173:4173 ledgercore-erp
```
