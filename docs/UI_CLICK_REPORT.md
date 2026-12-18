# LedgerCore UI Click Report

## Automated Headless Browser Smoke (`npm run smoke`)
- **Browser:** Headless Chromium (`playwright-core`)
- **Flow Tested:**
  1. Fresh SQLite database -> `/` opens Initial Business Setup wizard (`#setupForm`) with navy-to-blue gradient backdrop and white card.
  2. Complete Setup -> auto-login -> lands on Dashboard (`overview`) with collapsible left sidebar (`#sidebarNav`).
  3. Clicks all 27 visible sidebar sections (`overview`, `journals`, `crud`, `customers`, `quotes`, `subscriptions`, `tickets`, `expenses`, `procurement`, `reconcile`, `fx`, `accruals`, `inventory`, `payroll`, `gst`, `tds`, `costcenters`, `budgets`, `assets`, `reports`, `scheduler`, `sync`, `anomalies`, `settings`, `templates`, `users`, `backup`).
  4. Tests Browser Back, Forward, and Refresh on deep hash link.
  5. Signs out (`#logoutBtn`) -> renders Login screen (`#loginForm`) -> logs back in.
- **Console Errors:** `0`
- **Failed Network Requests:** `0`
- **CSP Violations:** `0`
