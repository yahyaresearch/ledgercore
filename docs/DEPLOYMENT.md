# LedgerCore Deployment Guide

## Requirements
- Node.js 24+ (uses built-in `node:sqlite` and native TypeScript execution; zero runtime npm dependencies).

## Local / Bare-Metal
```bash
cp .env.example .env
npm test
node src/main.ts
```

## Docker
```bash
docker compose up -d --build
```
Healthcheck endpoint: `GET /api/health` (returns `{ "status": "ok" }` with no auth).

## Systemd Unit Example (`/etc/systemd/system/ledgercore.service`)
```ini
[Unit]
Description=LedgerCore Accounting Server
After=network.target

[Service]
Type=simple
User=ledgercore
WorkingDirectory=/opt/ledgercore
EnvironmentFile=/opt/ledgercore/.env
ExecStart=/usr/bin/node /opt/ledgercore/src/main.ts
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

## Supabase Sync (Optional)
1. Apply all SQL files in `supabase/migrations/` in order.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in `.env` or Settings.
3. Leave them empty to run 100% offline.

