# Architecture Overview

## Monetary Representation
All balances, tax amounts, and journal lines use signed integer minor units (e.g., paise/cents) rather than floating-point numbers to eliminate rounding accumulation errors across large trial balances.

## Persistence & Audit Trail
- `migrations/001_init.sql` enforces relational foreign keys, positive line-amount checks, and unique idempotency keys.
- Every state change (`CREATE`, `POST`, `REVERSE`, `LOCK`, `RECONCILE`) writes an append-only snapshot with a SHA-256 checksum to `ledger_audit_log` inside the same database transaction.
- Posted journal entries are never deleted; corrections create mirrored reversal entries linked via `reversed_by_id`.

