import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export type RecurringFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export type RecurringKind = 'JOURNAL' | 'INVOICE' | 'BILL';

export interface RecurringScheduleInput {
  kind: RecurringKind;
  name: string;
  frequency: RecurringFrequency;
  nextRunDate: string;
  payload: unknown;
}

export function computeNextRunDate(currentIso: string, frequency: RecurringFrequency): string {
  const d = new Date(`${currentIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${currentIso}`);
  if (frequency === 'DAILY') d.setUTCDate(d.getUTCDate() + 1);
  else if (frequency === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7);
  else if (frequency === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (frequency === 'QUARTERLY') d.setUTCMonth(d.getUTCMonth() + 3);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export class RecurringEngine {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createSchedule(input: RecurringScheduleInput): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO recurring_templates (id, kind, name, frequency, next_run_date, payload_json, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(id, input.kind, input.name.trim(), input.frequency, input.nextRunDate, JSON.stringify(input.payload ?? {}), new Date().toISOString());
    return { id };
  }

  public setPaused(id: string, paused: boolean): void {
    this.db.prepare('UPDATE recurring_templates SET is_active = ? WHERE id = ?').run(paused ? 0 : 1, id);
  }

  public listDue(asOfDate: string): Record<string, unknown>[] {
    return this.db
      .prepare('SELECT * FROM recurring_templates WHERE is_active = 1 AND next_run_date <= ? ORDER BY next_run_date ASC')
      .all(asOfDate) as Record<string, unknown>[];
  }

  public advanceSchedule(id: string): { nextRunDate: string } {
    const row = this.db.prepare('SELECT frequency, next_run_date FROM recurring_templates WHERE id = ?').get(id) as
      | { frequency: RecurringFrequency; next_run_date: string }
      | undefined;
    if (!row) throw new Error('Recurring template not found');
    const nextRunDate = computeNextRunDate(row.next_run_date, row.frequency);
    this.db.prepare('UPDATE recurring_templates SET next_run_date = ? WHERE id = ?').run(nextRunDate, id);
    return { nextRunDate };
  }
}

export async function registerRecurringRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/recurring/')) return false;
  const eng = new RecurringEngine(db);
  if (method === 'GET' && pathname === '/api/recurring/list') {
    sendJson(res, 200, { templates: db.prepare('SELECT * FROM recurring_templates ORDER BY next_run_date ASC').all() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/create') {
    const body = await readJsonBody<RecurringScheduleInput>(req);
    sendJson(res, 201, eng.createSchedule(body));
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/advance') {
    const body = await readJsonBody<{ id: string }>(req);
    sendJson(res, 200, eng.advanceSchedule(body.id));
    return true;
  }
  return false;
}

