import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface AnomalyFlagRecord {
  id: string;
  ruleId: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  recordRef: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
  reviewNote: string;
}

export class AuditAnomalyDetector {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public scanAnomalies(): AnomalyFlagRecord[] {
    const created: AnomalyFlagRecord[] = [];
    const now = new Date().toISOString();
    const insertStmt = this.db.prepare(
      `INSERT INTO anomaly_flags (id, rule_id, severity, reason, record_ref, status, review_note, created_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', '', ?)`,
    );

    // Rule 1: Round-amount journal lines >= 10,000.00 (1,000,000 minor)
    const roundLines = this.db
      .prepare('SELECT entry_id, amount_minor FROM journal_lines WHERE amount_minor >= 1000000 AND amount_minor % 100000 = 0 LIMIT 20')
      .all() as Array<{ entry_id: string; amount_minor: number }>;
    for (const r of roundLines) {
      const id = randomUUID();
      const reason = `Large round-amount journal line (${r.amount_minor} minor)`;
      insertStmt.run(id, 'ROUND_AMOUNT_SPIKE', 'MEDIUM', reason, r.entry_id, now);
      created.push({ id, ruleId: 'ROUND_AMOUNT_SPIKE', severity: 'MEDIUM', reason, recordRef: r.entry_id, status: 'OPEN', reviewNote: '' });
    }

    // Rule 2: Failed login bursts (>= 3 failed attempts)
    const lockedUsers = this.db
      .prepare('SELECT id, email, failed_attempts FROM users WHERE failed_attempts >= 3')
      .all() as Array<{ id: string; email: string; failed_attempts: number }>;
    for (const u of lockedUsers) {
      const id = randomUUID();
      const reason = `Failed login burst on ${u.email} (${u.failed_attempts} attempts)`;
      insertStmt.run(id, 'FAILED_LOGIN_BURST', 'HIGH', reason, u.id, now);
      created.push({ id, ruleId: 'FAILED_LOGIN_BURST', severity: 'HIGH', reason, recordRef: u.id, status: 'OPEN', reviewNote: '' });
    }

    return created;
  }

  public listFlags(): AnomalyFlagRecord[] {
    const rows = this.db.prepare('SELECT * FROM anomaly_flags ORDER BY created_at DESC LIMIT 100').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      ruleId: String(r.rule_id),
      severity: r.severity as 'LOW' | 'MEDIUM' | 'HIGH',
      reason: String(r.reason),
      recordRef: String(r.record_ref),
      status: r.status as 'OPEN' | 'REVIEWED' | 'DISMISSED',
      reviewNote: String(r.review_note),
    }));
  }

  public reviewFlag(id: string, status: 'REVIEWED' | 'DISMISSED', note: string, actorId: string): void {
    this.db
      .prepare('UPDATE anomaly_flags SET status = ?, review_note = ?, reviewed_by = ? WHERE id = ?')
      .run(status, note, actorId, id);
  }
}

