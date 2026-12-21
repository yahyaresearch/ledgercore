# LedgerCore HTTP API Reference

All `/api/*` endpoints require an authenticated session cookie (`HttpOnly`, `SameSite=Strict`) except `/api/health`, `/api/setup`, `/api/auth/login`, and `/api/portal/*`.

## Response Conventions
- Errors return JSON: `{ "code": "...", "message": "...", "requestId": "..." }`.
- Money amounts are integer minor units (e.g., paise for INR).
- Dates are ISO-8601 strings (`YYYY-MM-DD`).

## Auth & Setup
- `GET /api/setup/status` — returns whether initial setup is complete.
- `POST /api/setup` — creates the initial `ADMIN` user and business settings (locked permanently afterwards).
- `POST /api/auth/login` — authenticates and sets the session cookie. Throttled after 5 failed attempts.
- `POST /api/auth/logout` — revokes the current session.
- `GET /api/auth/me` — returns active user profile and role.
- `GET/POST /api/auth/users` — list and create users (`ADMIN` only).

## Reference Data
- `GET /api/reference/hsn?q=&kind=HSN|SAC&limit=50` — search HSN/SAC catalog.
- `GET /api/reference/hsn/chapters` — grouped chapter index.
- `GET /api/reference/states` — GST state and union-territory codes.
- `GET /api/reference/gstin/validate?gstin=...` — validate 15-character GSTIN format and state code.
- `GET /api/reference/tds-sections` — TDS/TCS reference table.
- `GET /api/reference/coa-templates` — list industry Chart of Accounts templates.
- `POST /api/reference/coa-templates/apply` — atomically insert a template (`ADMIN` only).

## Exports & Compliance
- `GET /api/gst-export/bundle?period=YYYY-MM&format=json|csv|xlsx|xml|zip` — GST compliance export pack (`ADMIN`/`ACCOUNTANT`).
- `GET /api/export/*?format=csv|pdf` — report exports with formula-injection protection.
- `GET /api/compliance-calendar?year=YYYY&month=MM` — statutory monthly due dates.

## Roles & Data Quality
- `GET /api/roles` — list system and custom roles.
- `GET /api/roles/permissions` — permission catalog grouped by module.
- `POST /api/roles/diff` — preview permission additions/removals before saving.
- `POST /api/roles/clone` — clone a role into a customizable profile (`ADMIN` only).
- `PUT /api/roles/:id` — update custom role permissions (`ADMIN` only).
- `GET /api/data-quality/scan` — run missing GSTIN/HSN, draft, and negative-stock checks (`ADMIN`/`ACCOUNTANT`).
