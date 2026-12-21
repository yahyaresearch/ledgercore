# LedgerCore Security Notes

## Authentication & Sessions
- Passwords are hashed with Node `crypto.scrypt` using per-user random salts and compared with `timingSafeEqual`.
- No default usernames, passwords, or demo accounts are shipped. Demo seeding only runs when `DEMO=1` is explicitly set.
- Session tokens are generated with CSPRNG entropy and stored hashed in SQLite. Cookies use `HttpOnly` and `SameSite=Strict`.
- Login throttling locks an account for 15 minutes after 5 consecutive failed attempts.

## Authorization
- Every `/api/*` route enforces authentication and role-based permissions via `resolveResourceGroup`.
- Salary and payroll data are restricted to `ADMIN` and `ACCOUNTANT` and excluded from logs.
- Clear Workspace lives strictly in Settings > Danger Zone, requires `ADMIN`, and requires typing the exact business name.

## Data Integrity & Export Safety
- Multi-table writes execute inside `BEGIN IMMEDIATE` transactions with automatic rollback on failure.
- Posted journal entries are immutable; corrections use counter-posting reversals.
- CSV exports sanitize leading formula characters (`=`, `+`, `-`, `@`) to prevent spreadsheet formula injection.
- Dynamic UI values are escaped via `escapeHtml` before insertion into the DOM.
- Backups support optional AES-256-GCM encryption keyed via `scrypt`. Restores run `PRAGMA integrity_check` and capture an automatic pre-restore backup first.
- Sync outbox never queues password hashes, session tokens, or portal tokens.
