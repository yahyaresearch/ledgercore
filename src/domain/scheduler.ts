import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class SchedulerService {
  private readonly db: DatabaseSync;
  private readonly handlers = new Map<string, () => Promise<string> | string>();

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public registerJob(jobKey: string, label: string, intervalMinutes: number, handler: () => Promise<string> | string): void {
    this.handlers.set(jobKey, handler);
    this.db
      .prepare(
        `INSERT OR IGNORE INTO scheduled_jobs (id, job_key, label, interval_minutes, enabled, next_run_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .run(randomUUID(), jobKey, label, intervalMinutes, new Date().toISOString());
  }

  public async runDueJobsOnce(): Promise<Array<{ jobKey: string; status: string }>> {
    const nowIso = new Date().toISOString();
    const due = this.db
      .prepare('SELECT * FROM scheduled_jobs WHERE enabled = 1 AND next_run_at <= ? AND locked_at IS NULL')
      .all(nowIso) as Record<string, unknown>[];

    const results: Array<{ jobKey: string; status: string }> = [];
    for (const job of due) {
      const key = String(job.job_key);
      const out = await this.executeJob(key, Number(job.interval_minutes));
      results.push({ jobKey: key, status: out });
    }
    return results;
  }

  public async executeJob(jobKey: string, intervalMinutes: number = 60): Promise<string> {
    const startedAt = new Date().toISOString();
    const lockRes = this.db
      .prepare('UPDATE scheduled_jobs SET locked_at = ? WHERE job_key = ? AND locked_at IS NULL')
      .run(startedAt, jobKey);

    if (lockRes.changes === 0) {
      return 'SKIPPED';
    }

    let status: 'SUCCESS' | 'FAILED' = 'SUCCESS';
    let details = '';
    try {
      const handler = this.handlers.get(jobKey);
      details = handler ? await handler() : 'No-op handler';
    } catch (err) {
      status = 'FAILED';
      details = err instanceof Error ? err.message : 'Job failed';
    } finally {
      const finishedAt = new Date().toISOString();
      const nextRunAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();
      this.db
        .prepare('UPDATE scheduled_jobs SET locked_at = NULL, last_status = ?, next_run_at = ? WHERE job_key = ?')
        .run(status, nextRunAt, jobKey);
      this.db
        .prepare('INSERT INTO job_run_log (id, job_key, status, details, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), jobKey, status, details, startedAt, finishedAt);
    }
    return status;
  }

  public listJobs(): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM scheduled_jobs ORDER BY job_key ASC').all() as Record<string, unknown>[];
  }

  public listHistory(limit: number = 50): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM job_run_log ORDER BY started_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  }
}

