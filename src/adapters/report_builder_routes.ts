import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthSession } from '../domain/auth_rbac.ts';
import { buildCsvDocument } from '../domain/csv_writer.ts';
import { MinimalPdfWriter } from '../domain/pdf_writer.ts';
import { ReportBuilderService, REPORT_SOURCE_WHITELIST } from '../domain/report_builder.ts';
import { ExtendedReportsService, REPORT_CATALOG } from '../domain/reports/extended_reports.ts';

export async function handleReportBuilderRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/report-center')) {
    return false;
  }

  const ext = new ExtendedReportsService(db);
  const builder = new ReportBuilderService(db);
  const actorId = currentSession?.user.id ?? 'system';

  if (method === 'GET' && pathname === '/api/report-center/catalog') {
    sendJson(res, 200, { catalog: REPORT_CATALOG, sources: REPORT_SOURCE_WHITELIST, saved: builder.listSavedReports(), snapshots: builder.listSnapshots() });
    return true;
  }

  if (method === 'GET' && pathname.startsWith('/api/report-center/run/')) {
    const key = decodeURIComponent(pathname.slice('/api/report-center/run/'.length));
    const format = (parsedUrl.searchParams.get('format') ?? 'json').toLowerCase();
    const out = ext.runReport(key);

    if (format === 'csv') {
      const csv = buildCsvDocument(out.headers, out.rows, { includeBom: true });
      const buf = Buffer.from(csv, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="${key}.csv"` });
      res.end(buf);
      return true;
    }
    if (format === 'pdf') {
      const pdf = new MinimalPdfWriter('A4');
      pdf.addHeading(`LedgerCore - ${out.title}`, 14);
      pdf.addTable(out.headers, out.rows.slice(0, 100).map((r) => r.map((c) => String(c ?? ''))));
      const buf = pdf.build();
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="${key}.pdf"` });
      res.end(buf);
      return true;
    }
    sendJson(res, 200, out);
    return true;
  }

  if (method === 'POST' && pathname === '/api/report-center/builder/run') {
    const body = await readJsonBody<{ sourceKey: string; columns: string[] }>(req);
    sendJson(res, 200, builder.runCustomQuery(body.sourceKey, body.columns || []));
    return true;
  }

  if (method === 'POST' && pathname === '/api/report-center/builder/save') {
    const body = await readJsonBody<{ name: string; sourceKey: string; columns: string[] }>(req);
    sendJson(res, 201, builder.saveReport(body.name, body.sourceKey, body.columns || [], actorId));
    return true;
  }

  if (method === 'POST' && pathname === '/api/report-center/snapshots') {
    const body = await readJsonBody<{ reportKey: string }>(req);
    const out = ext.runReport(body.reportKey);
    sendJson(res, 201, builder.saveSnapshot(body.reportKey, out.title, out.rows, actorId));
    return true;
  }

  return false;
}

