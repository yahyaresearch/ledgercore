import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from '../domain/csv_writer.ts';
import { MinimalPdfWriter } from '../domain/pdf_writer.ts';
import type { AuthSession } from '../domain/auth_rbac.ts';

export async function handleExportRoutes(
  _req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (method !== 'GET' || !pathname.startsWith('/api/export/')) {
    return false;
  }

  const reportName = pathname.slice('/api/export/'.length);
  const format = (parsedUrl.searchParams.get('format') ?? 'csv').toLowerCase();
  const actorId = currentSession?.user.id ?? 'system';

  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (reportName === 'trial-balance' || reportName === 'accounts') {
    const accs = db.prepare('SELECT code, name, account_type, currency FROM accounts ORDER BY code ASC').all() as Record<string, unknown>[];
    headers = ['code', 'name', 'account_type', 'currency'];
    rows = accs.map((a) => [a.code, a.name, a.account_type, a.currency]);
  } else if (reportName === 'journals') {
    const entries = db.prepare('SELECT entry_date, reference, description, currency, status FROM journal_entries ORDER BY entry_date DESC LIMIT 500').all() as Record<string, unknown>[];
    headers = ['entry_date', 'reference', 'description', 'currency', 'status'];
    rows = entries.map((e) => [e.entry_date, e.reference, e.description, e.currency, e.status]);
  } else {
    headers = ['report', 'generated_at'];
    rows = [[reportName, new Date().toISOString()]];
  }

  db.prepare(
    `INSERT INTO export_log (id, actor_id, report_name, export_format, filters_json, row_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    actorId,
    reportName,
    format === 'pdf' ? 'PDF' : 'CSV',
    JSON.stringify(Object.fromEntries(parsedUrl.searchParams.entries())),
    rows.length,
    new Date().toISOString(),
  );

  if (format === 'pdf') {
    const pdf = new MinimalPdfWriter('A4');
    pdf.addHeading(`LedgerCore Report: ${reportName}`, 13);
    pdf.addTable(headers, rows.map((r) => r.map((c) => String(c ?? ''))));
    const buf = pdf.build();
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${reportName}.pdf"`,
      'Content-Length': buf.length,
    });
    res.end(buf);
    return true;
  }

  const csv = buildCsvDocument(headers, rows, { includeBom: true });
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${reportName}.csv"`,
  });
  res.end(csv);
  return true;
}

