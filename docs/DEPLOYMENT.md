# LedgerCore Deployment Guide

## Requirements
- Node.js 24+ (uses built-in `node:sqlite` and erasable TypeScript execution).
- Zero runtime npm dependencies are required.

## Environment Variables
| Variable | Purpose | Default |
|---|---|---|
| `PORT` | HTTP server port | `4173` |
| `HOST` | Bind interface | `127.0.0.1` |
| `LEDGERCORE_DB_PATH` | SQLite database file path | `./data/ledgercore.sqlite` |
| `DEMO` | Set to `1` only for non-production demo seeding | unset (off) |
| `SUPABASE_URL` | Optional Supabase project URL for cloud sync | unset (local-only) |
| `SUPABASE_KEY` | Optional Supabase API key for cloud sync | unset (local-only) |

## Starting Locally
```bash
npm start
```
On first launch, open the URL shown in the terminal and complete the Initial Business Setup wizard.

## CLI Operations
```bash
node bin/ledgercore.ts health
node bin/ledgercore.ts verify-chain
node bin/ledgercore.ts backup --out=./backups
node bin/ledgercore.ts data-quality
node bin/ledgercore.ts list-coa-templates
```

## Backups & Maintenance
- Schedule regular runs of `node bin/ledgercore.ts backup` or use the built-in Settings > Backup screen.
- Periodically verify double-entry integrity using `node bin/ledgercore.ts verify-chain`.
- Before upgrading versions, take a backup and keep a copy outside the application directory.
