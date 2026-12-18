# LedgerCore Backup & Restore

1. **Hot Backup:** `GET /api/backup/download` runs `VACUUM INTO` on the active SQLite database. Passing `?password=...` encrypts the payload with AES-256-GCM (`LCBK1` header, scrypt key derivation).
2. **Restore:** `POST /api/backup/restore` (ADMIN only) decrypts if `LCBK1`, verifies `PRAGMA integrity_check;`, automatically saves a pre-restore backup first, and swaps the database.
3. **Attachments:** `data/attachments/*.bin` are stored on disk with SHA-256 hashes recorded in SQLite; include `data/attachments/` in filesystem/volume backups.

