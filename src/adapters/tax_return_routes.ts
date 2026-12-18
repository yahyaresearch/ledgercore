import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { buildGstr1Return, buildGstr3bReturn, type GstInvoiceInput } from '../domain/gst_returns.ts';
import { reconcileGstr2B, type Gstr2bRow, type PurchaseRegisterBill } from '../domain/itc_reconcile.ts';
import { TdsService } from '../domain/tds_reports.ts';
import { validatePayload } from './validation.ts';

export async function handleTaxReturnRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/gst') && !pathname.startsWith('/api/tds')) {
    return false;
  }

  if (!currentSession || (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT')) {
    throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN or ACCOUNTANT can access GST/TDS return filings');
  }

  const tds = new TdsService(db);

  if (method === 'POST' && pathname === '/api/gst/gstr1') {
    const body = await readJsonBody<{ periodKey: string; invoices: GstInvoiceInput[] }>(req);
    const gstr1 = buildGstr1Return(body.periodKey, body.invoices ?? []);
    sendJson(res, 200, { gstr1 });
    return true;
  }

  if (method === 'POST' && pathname === '/api/gst/gstr3b') {
    const body = await readJsonBody<{
      periodKey: string;
      invoices: GstInvoiceInput[];
      itcAvailableMinor: number;
      itcReversedMinor?: number;
    }>(req);
    const gstr1 = buildGstr1Return(body.periodKey, body.invoices ?? []);
    const gstr3b = buildGstr3bReturn({
      periodKey: body.periodKey,
      gstr1,
      itcAvailableMinor: body.itcAvailableMinor ?? 0,
      itcReversedMinor: body.itcReversedMinor ?? 0,
    });
    sendJson(res, 200, { gstr3b });
    return true;
  }

  if (method === 'POST' && pathname === '/api/gst/file') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ returnType: 'GSTR1' | 'GSTR3B'; periodKey: string }>(raw, {
      returnType: { type: 'enum', required: true, values: ['GSTR1', 'GSTR3B'] },
      periodKey: { type: 'string', required: true },
    });
    db.prepare(
      `INSERT INTO gst_return_periods (id, return_type, period_key, status, filed_by, filed_at, payload_json)
       VALUES (?, ?, ?, 'FILED', ?, ?, '{}')
       ON CONFLICT(return_type, period_key) DO UPDATE SET status = 'FILED', filed_by = excluded.filed_by, filed_at = excluded.filed_at`,
    ).run(randomUUID(), body.returnType, body.periodKey, currentSession.user.id, new Date().toISOString());
    db.prepare(
      `INSERT OR REPLACE INTO fiscal_periods (period_key, status, locked_by, locked_at) VALUES (?, 'LOCKED', ?, ?)`,
    ).run(body.periodKey, currentSession.user.id, new Date().toISOString());
    sendJson(res, 200, { filed: true, periodLocked: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/gst/itc-reconcile') {
    const body = await readJsonBody<{ books: PurchaseRegisterBill[]; portal2B: Gstr2bRow[]; toleranceMinor?: number }>(req);
    sendJson(res, 200, reconcileGstr2B(body.books ?? [], body.portal2B ?? [], body.toleranceMinor ?? 100));
    return true;
  }

  if (method === 'GET' && pathname === '/api/tds/sections') {
    const sections = db.prepare('SELECT * FROM tds_sections ORDER BY section_code ASC').all();
    sendJson(res, 200, { sections });
    return true;
  }

  if (method === 'POST' && pathname === '/api/tds/deduct') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{
      vendorId: string;
      vendorPan?: string;
      billId: string;
      sectionCode: string;
      grossAmountMinor: number;
      deductedAt: string;
    }>(raw, {
      vendorId: { type: 'string', required: true },
      vendorPan: { type: 'string', required: false },
      billId: { type: 'string', required: true },
      sectionCode: { type: 'string', required: true },
      grossAmountMinor: { type: 'integer', required: true, min: 1 },
      deductedAt: { type: 'string', required: true },
    });
    const out = tds.computeAndRecordDeduction({
      vendorId: body.vendorId,
      vendorPan: body.vendorPan ?? '',
      billId: body.billId,
      sectionCode: body.sectionCode,
      grossAmountMinor: body.grossAmountMinor,
      deductedAt: body.deductedAt,
    });
    sendJson(res, 201, out);
    return true;
  }

  if (method === 'GET' && pathname === '/api/tds/26q') {
    const csv = tds.exportForm26QCsv();
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' });
    res.end(csv);
    return true;
  }

  return false;
}

