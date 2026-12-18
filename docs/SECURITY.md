# LedgerCore Security Architecture

- **Password Hashing:** `scrypt` with random 16-byte salt and `timingSafeEqual`.
- **Sessions:** Random tokens stored SHA-256 hashed in `user_sessions`; cookies set `HttpOnly; SameSite=Strict; Path=/`.
- **Lockout:** 5 failed logins lock the account for 15 minutes.
- **RBAC:** 4 roles (`ADMIN`, `ACCOUNTANT`, `SALES`, `VIEWER`) enforced in `http_server.ts` and sensitive route adapters.
- **Headers & Limits:** CSP (`script-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, per-IP rate limiting, and CSV formula-injection sanitization.

