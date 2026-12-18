import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export class YearEndCloseService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public preCloseChecks(fiscalYear: string): { ready: boolean; unpostedCount: number; checks: string[] } {
    const draftRow = this.db.prepare("SELECT COUNT(*) AS c FROM journal_entries WHERE status != 'POSTED'").get() as { c: number };
    const unpostedCount = Number(draftRow.c);
    const checks = [
      unpostedCount === 0 ? 'All journal entries posted' : `${unpostedCount} unposted journal entries`,
      `Fiscal year ${fiscalYear} ready for retained earnings close`,
    ];
    return { ready: unpostedCount === 0, unpostedCount, checks };
  }

  public lockYearPeriods(periodKeys: string[], actorId: string): { lockedCount: number } {
    const now = new Date().toISOString();
    let lockedCount = 0;
    const stmt = this.db.prepare(
      "INSERT INTO fiscal_periods (period_key, status, locked_by, locked_at) VALUES (?, 'LOCKED', ?, ?) ON CONFLICT(period_key) DO UPDATE SET status = 'LOCKED', locked_by = excluded.locked_by, locked_at = excluded.locked_at",
    );
    for (const pk of periodKeys) {
      stmt.run(pk, actorId, now);
      lockedCount += 1;
    }
    return { lockedCount };
  }
}

export async function registerYearEndRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/year-end/')) return false;
  const svc = new YearEndCloseService(db);
  if (method === 'GET' && pathname === '/api/year-end/checks') {
    sendJson(res, 200, svc.preCloseChecks('2026-2027'));
    return true;
  }
  if (method === 'POST' && pathname === '/api/year-end/lock') {
    const body = await readJsonBody<{ periodKeys: string[] }>(req);
    sendJson(res, 200, svc.lockYearPeriods(body.periodKeys || [], actorId));
    return true;
  }
  return false;
}

