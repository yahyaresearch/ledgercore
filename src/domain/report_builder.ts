import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const REPORT_SOURCE_WHITELIST: Record<string, { table: string; columns: string[] }> = {
  accounts: { table: 'accounts', columns: ['code', 'name', 'account_type', 'currency'] },
  journals: { table: 'journal_entries', columns: ['entry_date', 'reference', 'description', 'currency', 'status'] },
  items: { table: 'items', columns: ['sku', 'name', 'hsn_code', 'unit', 'valuation_method'] },
  contacts: { table: 'contacts', columns: ['kind', 'name', 'email', 'phone', 'tax_id', 'currency'] },
};

export class ReportBuilderService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public runCustomQuery(sourceKey: string, requestedCols: string[]): { columns: string[]; rows: Record<string, unknown>[] } {
    const spec = REPORT_SOURCE_WHITELIST[sourceKey];
    if (!spec) throw new Error(`Unsupported report source: ${sourceKey}`);
    const cols = requestedCols.filter((c) => spec.columns.includes(c));
    const safeCols = cols.length > 0 ? cols : spec.columns;
    const rows = this.db
      .prepare(`SELECT ${safeCols.join(', ')} FROM ${spec.table} LIMIT 500`)
      .all() as Record<string, unknown>[];
    return { columns: safeCols, rows };
  }

  public saveReport(name: string, sourceKey: string, columns: string[], actorId: string): { id: string } {
    if (!REPORT_SOURCE_WHITELIST[sourceKey]) throw new Error('Invalid sourceKey');
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO saved_reports (id, name, source_key, columns_json, filters_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), sourceKey, JSON.stringify(columns), '{}', actorId, new Date().toISOString());
    return { id };
  }

  public listSavedReports(): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM saved_reports ORDER BY created_at DESC LIMIT 50').all() as Record<string, unknown>[];
  }

  public saveSnapshot(reportKey: string, title: string, rows: unknown[][], actorId: string): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO report_snapshots (id, report_key, title, row_count, payload_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, reportKey, title, rows.length, JSON.stringify(rows), actorId, new Date().toISOString());
    return { id };
  }

  public listSnapshots(): Record<string, unknown>[] {
    return this.db.prepare('SELECT id, report_key, title, row_count, created_by, created_at FROM report_snapshots ORDER BY created_at DESC LIMIT 50').all() as Record<string, unknown>[];
  }
}

