# LedgerCore API Reference

All `/api/*` endpoints require a valid `lc_session` HttpOnly cookie except:
- `GET /api/health`
- `GET /api/setup/status`, `POST /api/setup`
- `POST /api/auth/login`
- `GET /api/portal/view?token=...` (scoped to one customer/vendor token)

See `GET /api/openapi.json` (authenticated) for the machine-readable OpenAPI 3.0.3 schema.

