import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface OutboxEntry {
  id: string;
  tableName: string;
  recordId: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payloadJson: string;
  idempotencyKey: string;
  status: 'PENDING' | 'SYNCED' | 'FAILED' | 'CONFLICT';
  retryCount: number;
  lastError: string | null;
  nextRetryAt: string | null;
  createdAt: string;
}

const SENSITIVE_FIELDS = new Set(['password_hash', 'password_salt', 'token_hash']);

/**
 * Offline-first outbox queue. Never queues password hashes or session tokens.
 */
export class SyncEngine {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public enqueue(params: {
    tableName: string;
    recordId: string;
    operation: 'INSERT' | 'UPDATE' | 'DELETE';
    payload: Record<string, unknown>;
    idempotencyKey?: string;
  }): OutboxEntry {
    if (params.tableName === 'user_sessions') {
      throw new Error('user_sessions must never be synced');
    }

    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params.payload)) {
      if (!SENSITIVE_FIELDS.has(k)) {
        sanitized[k] = v;
      }
    }

    const id = randomUUID();
    const idempotencyKey = params.idempotencyKey ?? `${params.tableName}:${params.recordId}:${params.operation}:${id}`;
    const payloadJson = JSON.stringify(sanitized);
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT OR IGNORE INTO sync_outbox (
           id, table_name, record_id, operation, payload_json, idempotency_key, status, retry_count, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`,
      )
      .run(id, params.tableName, params.recordId, params.operation, payloadJson, idempotencyKey, now);

    return {
      id,
      tableName: params.tableName,
      recordId: params.recordId,
      operation: params.operation,
      payloadJson,
      idempotencyKey,
      status: 'PENDING',
      retryCount: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: now,
    };
  }

  public listPending(limit: number = 50): OutboxEntry[] {
    const now = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT * FROM sync_outbox
         WHERE status IN ('PENDING', 'FAILED')
           AND (next_retry_at IS NULL OR next_retry_at <= ?)
         ORDER BY created_at ASC LIMIT ?`,
      )
      .all(now, limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      tableName: String(r.table_name),
      recordId: String(r.record_id),
      operation: r.operation as 'INSERT' | 'UPDATE' | 'DELETE',
      payloadJson: String(r.payload_json),
      idempotencyKey: String(r.idempotency_key),
      status: r.status as 'PENDING' | 'SYNCED' | 'FAILED' | 'CONFLICT',
      retryCount: Number(r.retry_count),
      lastError: r.last_error ? String(r.last_error) : null,
      nextRetryAt: r.next_retry_at ? String(r.next_retry_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  public markSynced(id: string): void {
    this.db
      .prepare("UPDATE sync_outbox SET status = 'SYNCED', synced_at = ?, last_error = NULL WHERE id = ?")
      .run(new Date().toISOString(), id);
  }

  public markRetryFailed(id: string, errorMsg: string): void {
    const row = this.db.prepare('SELECT retry_count FROM sync_outbox WHERE id = ?').get(id) as { retry_count: number } | undefined;
    const nextRetry = (row ? Number(row.retry_count) : 0) + 1;
    // Exponential backoff capped at 30 minutes
    const delayMs = Math.min(30 * 60_000, 1000 * 2 ** nextRetry);
    const nextAt = new Date(Date.now() + delayMs).toISOString();
    this.db
      .prepare("UPDATE sync_outbox SET status = 'FAILED', retry_count = ?, last_error = ?, next_retry_at = ? WHERE id = ?")
      .run(nextRetry, errorMsg, nextAt, id);
  }

  public recordConflict(params: {
    tableName: string;
    recordId: string;
    localPayload: unknown;
    remotePayload: unknown;
  }): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO conflict_logs (id, table_name, record_id, local_payload_json, remote_payload_json, resolution, created_at)
         VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
      )
      .run(id, params.tableName, params.recordId, JSON.stringify(params.localPayload), JSON.stringify(params.remotePayload), new Date().toISOString());
    return id;
  }

  public getStatus(): { pending: number; failed: number; conflicts: number; paused: boolean } {
    const p = this.db.prepare("SELECT COUNT(*) AS c FROM sync_outbox WHERE status = 'PENDING'").get() as { c: number };
    const f = this.db.prepare("SELECT COUNT(*) AS c FROM sync_outbox WHERE status = 'FAILED'").get() as { c: number };
    const cf = this.db.prepare("SELECT COUNT(*) AS c FROM conflict_logs WHERE resolution = 'PENDING'").get() as { c: number };
    const cp = this.db.prepare('SELECT sync_paused FROM sync_checkpoints LIMIT 1').get() as { sync_paused: number } | undefined;
    return {
      pending: Number(p.c),
      failed: Number(f.c),
      conflicts: Number(cf.c),
      paused: cp ? Number(cp.sync_paused) === 1 : false,
    };
  }
}

