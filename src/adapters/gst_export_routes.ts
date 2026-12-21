import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import {
  buildGstExportDataset,
  buildGstExportZip,
  buildGstWorkbookXlsx,
  buildTallyVoucherXml,
} from '../domain/gst_export_formats.ts';
import { buildCsvDocument } from '../domain/csv_writer.ts';

export async function handleGstExportRoutes(
  _req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (method !== 'GET' || !pathname.startsWith('/api/gst-export/')) {
    return false;
  }
  if (!currentSession || (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT')) {
    throw new AuthError(403, 'FORBIDDEN', 'GST exports are restricted to ADMIN and ACCOUNTANT');
  }

  const period = parsedUrl.searchParams.get('period') ?? new Date().toISOString().slice(0, 7);
  const format = (parsedUrl.searchParams.get('format') ?? 'json').toLowerCase();
  const bundle = buildGstExportDataset(db, period);

  if (format === 'xlsx') {
    const buf = buildGstWorkbookXlsx(bundle);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Length': buf.length,
      'Content-Disposition': `attachment; filename="gst-${period}.xlsx"`,
    });
    res.end(buf);
    return true;
  }

  if (format === 'zip') {
    const buf = buildGstExportZip(bundle);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Length': buf.length,
      'Content-Disposition': `attachment; filename="gst-bundle-${period}.zip"`,
    });
    res.end(buf);
    return true;
  }

  if (format === 'xml') {
    const buf = Buffer.from(buildTallyVoucherXml(bundle), 'utf8');
    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Length': buf.length,
      'Content-Disposition': `attachment; filename="tally-${period}.xml"`,
    });
    res.end(buf);
    return true;
  }

  if (format === 'csv') {
    const csv = buildCsvDocument(
      ['invoice_number', 'issue_date', 'counterparty_name', 'counterparty_gstin', 'grand_total_minor'],
      bundle.salesRows.map((r) => [r.invoice_number, r.issue_date, r.counterparty_name, r.counterparty_gstin, r.grand_total_minor]),
      { includeBom: true },
    );
    const buf = Buffer.from(csv, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Length': buf.length,
      'Content-Disposition': `attachment; filename="gst-sales-${period}.csv"`,
    });
    res.end(buf);
    return true;
  }

  const body = Buffer.from(JSON.stringify(bundle, null, 2), 'utf8');
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Content-Disposition': `attachment; filename="gst-${period}.json"`,
  });
  res.end(body);
  return true;
}

