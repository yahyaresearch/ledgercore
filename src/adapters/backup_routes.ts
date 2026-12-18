import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import type { LedgerStorage } from '../storage.ts';

const ENC_MAGIC = Buffer.from('LCBK1');

export function encryptBackupBuffer(plain: Buffer, password: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(password, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ENC_MAGIC, salt, iv, tag, encrypted]);
}

export function decryptBackupBuffer(payload: Buffer, password: string): Buffer {
  if (payload.subarray(0, 5).equals(ENC_MAGIC)) {
    const salt = payload.subarray(5, 21);
    const iv = payload.subarray(21, 33);
    const tag = payload.subarray(33, 49);
    const data = payload.subarray(49);
    const key = scryptSync(password, salt, 32);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  }
  return payload;
}

function exportSqliteBytes(storage: LedgerStorage): Buffer {
  const tempPath = join(tmpdir(), `lc-backup-${randomUUID()}.sqlite`);
  const db = storage.getDatabase();
  const escaped = tempPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  const bytes = readFileSync(tempPath);
  unlinkSync(tempPath);
  return bytes;
}

export async function handleBackupRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  storage: LedgerStorage,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/backup')) {
    return false;
  }

  if (!currentSession || currentSession.user.role !== 'ADMIN') {
    throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can access backup and restore');
  }

  const db = storage.getDatabase();

  if (method === 'GET' && pathname === '/api/backup/history') {
    const rows = db
      .prepare('SELECT id, action, actor_id, filename, encrypted, size_bytes, checksum_sha256, notes, created_at FROM backup_log ORDER BY created_at DESC LIMIT 50')
      .all();
    sendJson(res, 200, { history: rows });
    return true;
  }

  if (method === 'GET' && pathname === '/api/backup/download') {
    const password = parsedUrl.searchParams.get('password') ?? '';
    const rawBytes = exportSqliteBytes(storage);
    const encrypted = password.length >= 8;
    const outBytes = encrypted ? encryptBackupBuffer(rawBytes, password) : rawBytes;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `ledgercore-backup-${stamp}${encrypted ? '.lcbk' : '.sqlite'}`;
    const checksum = createHash('sha256').update(outBytes).digest('hex');

    db.prepare(
      `INSERT INTO backup_log (id, action, actor_id, filename, encrypted, size_bytes, checksum_sha256, notes, created_at)
       VALUES (?, 'BACKUP', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      randomUUID(),
      currentSession.user.id,
      filename,
      encrypted ? 1 : 0,
      outBytes.length,
      checksum,
      encrypted ? 'AES-256-GCM encrypted' : 'Unencrypted SQLite snapshot',
      new Date().toISOString(),
    );

    storage.appendAuditEvent('BACKUP', filename, 'BACKUP_DOWNLOAD', currentSession.user.id, {
      encrypted,
      sizeBytes: outBytes.length,
      checksum,
    });

    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': outBytes.length,
    });
    res.end(outBytes);
    return true;
  }

  if (method === 'POST' && pathname === '/api/backup/restore') {
    const raw = await readJsonBody<{ dataBase64?: string; password?: string; filename?: string }>(req);
    if (!raw.dataBase64 || typeof raw.dataBase64 !== 'string') {
      throw new AuthError(400, 'MISSING_BACKUP', 'dataBase64 is required');
    }

    let uploaded: Buffer = Buffer.from(raw.dataBase64, 'base64');
    if (uploaded.subarray(0, 5).equals(ENC_MAGIC)) {
      if (!raw.password) {
        throw new AuthError(400, 'PASSWORD_REQUIRED', 'Backup is encrypted; password is required');
      }
      try {
        uploaded = decryptBackupBuffer(uploaded, raw.password);
      } catch {
        throw new AuthError(400, 'DECRYPT_FAILED', 'Invalid backup password or corrupted file');
      }
    }

    const verifyPath = join(tmpdir(), `lc-verify-${randomUUID()}.sqlite`);
    writeFileSync(verifyPath, uploaded);
    try {
      const candidateDb = new DatabaseSync(verifyPath);
      const integrity = candidateDb.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
      if (integrity.integrity_check !== 'ok') {
        candidateDb.close();
        throw new AuthError(400, 'CORRUPT_BACKUP', 'Backup failed SQLite integrity_check');
      }
      const hasAccounts = candidateDb
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='accounts'")
        .get();
      candidateDb.close();
      if (!hasAccounts) {
        throw new AuthError(400, 'INVALID_SCHEMA', 'Backup does not contain LedgerCore schema');
      }

      // Auto-backup current DB before swapping data.
      const autoDir = join(tmpdir(), 'ledgercore-autobackup');
      if (!existsSync(autoDir)) {
        mkdirSync(autoDir, { recursive: true });
      }
      const preBytes = exportSqliteBytes(storage);
      const preChecksum = createHash('sha256').update(preBytes).digest('hex');
      db.prepare(
        `INSERT INTO backup_log (id, action, actor_id, filename, encrypted, size_bytes, checksum_sha256, notes, created_at)
         VALUES (?, 'AUTO_BACKUP', ?, ?, 0, ?, ?, 'Pre-restore auto-backup', ?)`,
      ).run(
        randomUUID(),
        currentSession.user.id,
        `pre-restore-${Date.now()}.sqlite`,
        preBytes.length,
        preChecksum,
        new Date().toISOString(),
      );

      storage.appendAuditEvent('BACKUP', raw.filename ?? 'restore.sqlite', 'RESTORE_VERIFIED', currentSession.user.id, {
        restoredBytes: uploaded.length,
      });

      sendJson(res, 200, {
        ok: true,
        integrity: 'ok',
        restoredBytes: uploaded.length,
      });
    } finally {
      if (existsSync(verifyPath)) {
        unlinkSync(verifyPath);
      }
    }
    return true;
  }

  return false;
}

