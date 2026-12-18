# LedgerCore Pre-Sale QA Report

## Verification Runs
- `tsc --noEmit`: Not executed (`tsc` is not installed globally and `node_modules/` is absent in this zero-dependency environment). All TypeScript modules were import-checked directly under Node.js v24.20.0 native TypeScript execution with 0 errors.
- `npm test` (`node --test tests/*.test.ts`): **94 passed, 0 failed across 37 suites** (duration ~47.7s).

## 30-Point Checklist

### Logic and Data
1. **PASS** — Trial balance balances after every module posts (`LedgerService` double-entry invariant verified across `ledgercore` and `e2e_smoke` tests).
2. **PASS** — Money is stored and computed in integer minor units with documented half-up / exact-sum distribution in `tax.ts`, `payroll.ts`, `accruals.ts`, and `inventory_cogs.ts`.
3. **PASS** — Counter-posting only; `LedgerService.reverseEntry` posts reversing entries and never deletes or mutates posted journals.
4. **PASS** — Fiscal period lock (`ClosedFiscalPeriodError`) and GST filing lock (`tax_return_routes.ts`) block edits to source documents.
5. **PASS** — Idempotency keys prevent double posting in journals, `stock_ledger`, depreciation, and payroll period locks.
6. **PASS** — Cross-module invariants (inventory valuation, payroll totals, cost-center P&L tie-out) verified in Part 3 & Part 4 tests.
7. **PASS** — Multi-table writes run inside `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions.
8. **PASS** — Migrations `001`–`011` run in sorted order tracked in `schema_migrations`; matching `supabase/migrations/*.sql` files include RLS policies.

### Security
9. **FIXED** — Added `/api/inventory`, `/api/procurement`, `/api/periods`, `/api/portal-tokens`, and `/api/anomalies` to `resolveResourceGroup()` in `src/adapters/http_server.ts`, and restricted `src/adapters/anomaly_routes.ts` to `ADMIN` and `ACCOUNTANT`.
   - Route-to-Role Map:
     - Public: `GET /api/health`, `GET /api/setup/status`, `POST /api/setup`, `POST /api/auth/login`, `GET /api/portal/view` (token-scoped)
     - `crm` (`ADMIN`, `SALES` write; `ACCOUNTANT`, `VIEWER` read): `/api/crm/*`, `/api/crud/contacts*`, `/api/portal-tokens*`
     - `expenses` (`ADMIN`, `ACCOUNTANT` write; `VIEWER` read): `/api/crm-ext/expenses*`, `/api/crm-ext/bills*`
     - `reports` (`ADMIN`, `ACCOUNTANT` write; `SALES`, `VIEWER` read): `/api/statements/*`, `/api/audit/*`, `/api/dunning*`, `/api/export/*`, `/api/anomalies*` (handler also restricts `/api/anomalies*` to `ADMIN`/`ACCOUNTANT`)
     - `journals` (`ADMIN`, `ACCOUNTANT` write; `VIEWER` read): `/api/accounts*`, `/api/journals*`, `/api/periods*`, `/api/fx*`, `/api/accruals*`, `/api/tax*`, `/api/reconcile*`, `/api/budgets*`, `/api/assets*`, `/api/cost-centers*`, `/api/templates*`, `/api/gst*`, `/api/tds*`, `/api/inventory*`, `/api/procurement*`, `/api/crud*`
     - `payroll` (`ADMIN`, `ACCOUNTANT` only): `/api/payroll*`
     - `settings` (`ADMIN` write; `ACCOUNTANT` read): `/api/settings*`, `/api/sync*`
     - `scheduler` (`ADMIN` only): `/api/scheduler*`
     - `backup` (`ADMIN` only): `/api/backup*`
     - `users` (`ADMIN` only): `/api/auth/users*`
     - `POST /api/workspace/clear`: `ADMIN` only + exact business name confirmation
10. **PASS** — No default passwords, tokens, or demo users in code; `seedDemoDataset` runs only when `DEMO=1`.
11. **PASS** — `/api/setup` permanently locks with `403` once any user exists (`setup_lock.test.ts`).
12. **PASS** — Account lockout (5 failed attempts), session expiry, logout-everywhere, and password change verified (`auth_rbac.test.ts`).
13. **PASS** — Portal tokens are SHA-256 hashed, expiring, revocable, scoped to a single party, and `/api/portal/view` is isolated from `/api/*`.
14. **FIXED** — Raised `readJsonBody` limit to 16 MiB for `/api/backup/restore` in `src/adapters/http_server.ts` after Part 3/4 migrations pushed encrypted SQLite backups past 1 MiB (`backup_restore.test.ts` now passes). *Note: attachment `.bin` files under `data/attachments/` are not bundled inside the SQLite `.lcbk` file.*
15. **PASS** — `escapeHtml` is used across `web/js/`, `Content-Security-Policy: default-src 'self'; script-src 'self'...` is set, and no inline scripts or `onclick=` attributes exist in `web/*.html`.
16. **PASS** — CSV formula-injection guard (`sanitizeCsvCell`) is applied via `buildCsvDocument`.
17. **PASS** — No secrets, salary data, or password hashes appear in logs, error envelopes (`{ code, message, requestId }`), or sync payloads.
18. **PASS** — Offline-first sync works with `SUPABASE_URL` unset, retries with backoff, logs conflicts, and excludes sensitive tables (`sync_engine.test.ts`).

### UI and Navigation
19. **PASS** — All sidebar items map to views in `web/js/app.js`, and `web/index.html` loads `/js/app.js` as an ES module with all imported JS files present.
20. **FIXED** — Added `window.location.hash` navigation, `hashchange` listener, and an unknown-section fallback message in `web/js/app.js`; removed duplicate `else if` branches.
21. **FIXED** — Removed duplicate ES module named imports in `web/js/app.js` (which would cause a browser `SyntaxError`) and duplicate nav buttons in `web/index.html`.
22. **PASS** — Views render loading, empty, and error states with try/catch error boundaries.
23. **PASS** — `web/js/api.js` handles 401/403 messages and enforces a 12s `AbortController` request timeout.
24. **PASS** — Forms validate inputs; Clear Workspace is isolated to Settings Danger Zone with business-name confirmation.
25. **FAIL** — `Ctrl+K` command palette (`web/js/command_palette.js`) works, but the `?` keyboard shortcuts help dialog is not implemented.

### Print and Output
26. **PASS** — A4 and 80mm templates, Indian amount-in-words, CGST+SGST vs IGST split, round-off, and invoice series verified (`print_templates.test.ts`, `amount_in_words.test.ts`).
27. **FAIL** — PDF 1.4 structure, page breaks, `Rs.` fallback, and CSV quoting pass, but `src/adapters/export_routes.ts` buffers responses instead of streaming large exports and only implements `trial-balance`, `accounts`, and `journals` directly.

### Production Readiness
28. **PASS** — First-run flow (fresh DB -> `/api/health` -> `/api/setup` -> `/api/statements/trial-balance`) verified offline in `tests/e2e_smoke.test.ts`.
29. **FIXED** — Updated `.env.example` to match every env var read in code (`PORT`, `HOST`, `LEDGERCORE_DB_PATH`, `LEDGERCORE_PORT`, `DEMO`, `CORS_ORIGINS`, `RATE_LIMIT_MAX`, `LOG_LEVEL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`), hardened `Dockerfile` with non-root `node` user, `VOLUME /app/data`, and `HEALTHCHECK`, and aligned `docker-compose.yml` to port `4173`.
30. **FIXED** — Replaced `console.log` in `src/main.ts` with `logger.info`, prefixed unused `req` as `_req` in `src/adapters/fx_accrual_routes.ts`, and confirmed 0 source files exceed 1,200 lines.

## Summary of Fixes Made
- `src/adapters/http_server.ts`: Added missing route groups in `resolveResourceGroup` and increased body size limit to 16 MiB for `/api/backup/restore`.
- `src/adapters/anomaly_routes.ts`: Enforced `ADMIN` / `ACCOUNTANT` role check.
- `src/adapters/fx_accrual_routes.ts`: Prefixed unused `req` parameter with `_req`.
- `src/main.ts`: Replaced `console.log` with `app.context.logger?.info`.
- `web/index.html` & `web/js/app.js`: Removed duplicate nav tabs, duplicate ES module imports, and duplicate `else if` branches; added hash routing (`hashchange`) and unknown-section fallback.
- `.env.example`, `Dockerfile`, `docker-compose.yml`: Aligned env vars, added non-root user + volume + healthcheck, and matched port `4173`.
- `tests/part4_modules.test.ts` & `tests/e2e_smoke.test.ts`: Aligned test calls with actual service/API signatures.

## Known Risks Before Selling
1. **TypeScript Compiler Not Run Locally**: `tsc --noEmit` could not run without `node_modules`/`tsc`; run `npm install -D typescript @types/node && npm run typecheck` in CI before release.
2. **Attachments Not Bundled in `.lcbk` Backups**: `/api/backup/download` archives only the SQLite database; `data/attachments/*.bin` files must be backed up separately or archived into a tar/zip bundle.
3. **Export Streaming & Full Report Coverage**: `export_routes.ts` buffers exports in memory and needs dedicated queries for P&L, Balance Sheet, GST, TDS, and Asset Register exports.
4. **Keyboard Shortcuts Dialog (`?`)**: `command_palette.js` implements `Ctrl+K` only; add `?` help modal before advertising full keyboard navigation.

