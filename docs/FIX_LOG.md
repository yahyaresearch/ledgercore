# LedgerCore Fix Log (Stage 0)

## 0.1 Inventory & Git Status
- Latest commit: `177092b` (`feat(ledgercore): add auth/RBAC, budgets, assets, sync, print/PDF, GST/TDS, cost centers, inventory, procurement, payroll, scheduler, portal, and QA docs`)
- Parts 1-4 backend, migrations (`001`–`011`), Supabase migrations (`10` files), and `web/js/` views (`30` files) all exist.
- Total codebase at Stage 0 start: 22,975 lines (20,706 non-blank) across 142 files (`src/`, `web/`, `migrations/`, `supabase/`, `electron/`, `tests/`).
- `README.md` is stale (describes only 001–002); scheduled for update in Stage 7.6.

## 0.2 Typecheck & Tests
- Added `typescript`, `@types/node`, and `playwright-core` as `devDependencies` (zero runtime dependencies).
- Fixed 12 TypeScript errors found by `tsc --noEmit`:
  - `src/adapters/backup_routes.ts`: typed `uploaded: Buffer`.
  - `src/domain/budgeting_forecast.ts` & `src/domain/fixed_assets.ts`: removed extra unused argument from `roundHalfEven(val)`.
  - `tests/crm_erp.test.ts`: removed dead `createTestServer()` helper.
- `tsc --noEmit`: **0 errors**.
- `npm test`: **94/94 passed across 37 suites**.

## 0.3 Browser Console / Network / CSP Audit
- Before fix: `error: Failed to load resource: the server responded with a status of 404 (Not Found)` (missing `/favicon.ico`), plus unstyled `.stack-form` and non-fixed `.auth-overlay` on Setup Wizard.
- After fix (`web/favicon.svg`, `web/index.html`, `web/styles/tokens.css`): `ERRORS: []`, `NET_FAILS: []`.

## 0.4 Root Cause Checklist (a-m)
- a) Static files blocked by auth? **No** (`!pathname.startsWith('/api/')` served before auth).
- b) Wrong Content-Type? **No** (`text/css`, `application/javascript`, `image/svg+xml`).
- c) Wrong `<link>`/`<script>` paths? **Fixed** (added `web/favicon.svg` and `<link rel="icon">`).
- d) CSP blocks inline handlers? **No** (no inline scripts or `onclick=` in HTML).
- e) Cookie `Secure` flag on localhost? **No** (`HttpOnly; SameSite=Strict; Path=/`).
- f) Cookie SameSite/CORS? **No** (same-origin).
- g) JS syntax/import error? **Fixed earlier** (removed duplicate named imports in `web/js/app.js`).
- h) Scripts order / `type="module"`? **No** (`<script type="module" src="/js/app.js">`).
- i) Router/shell not initialized on setup? **Expected** on fresh DB; `.auth-overlay` now covers viewport cleanly.
- j) Listeners before DOM? **No** (`DOMContentLoaded`).
- k) Duplicate element IDs / nav tabs? **Fixed earlier** (removed 10 duplicate nav tabs in `web/index.html`).
- l) Two CSS files fighting (`tokens.css` vs `ledger.css`)? **Yes** — `.stack-form` was missing; fixed in Stage 0.5 and full CSS rebuild planned in Stage 2.
- m) Rate limiter / body limit rejecting normal loads? **No** (600/min rate limit, 16 MiB backup restore cap).

