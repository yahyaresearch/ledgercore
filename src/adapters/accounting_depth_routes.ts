import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AccountingDepthService } from '../domain/accounting_depth.ts';
import type { AuthSession } from '../domain/auth_rbac.ts';
import { ComplianceDepthService } from '../domain/compliance_depth.ts';

export async function handleAccountingDepthRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/depth/')) {
    return false;
  }

  const acc = new AccountingDepthService(db);
  const comp = new ComplianceDepthService(db);
  const actorId = currentSession?.user.id ?? 'system';

  if (method === 'GET' && pathname === '/api/depth/overview') {
    sendJson(res, 200, {
      recurring: db.prepare('SELECT * FROM recurring_templates ORDER BY created_at DESC LIMIT 30').all(),
      bankRules: db.prepare('SELECT * FROM bank_rules ORDER BY priority ASC LIMIT 30').all(),
      pettyCash: db.prepare('SELECT * FROM petty_cash_vouchers ORDER BY created_at DESC LIMIT 30').all(),
      loans: db.prepare('SELECT * FROM loan_schedules ORDER BY created_at DESC LIMIT 20').all(),
      entities: db.prepare('SELECT * FROM company_entities ORDER BY code ASC').all(),
      approvals: db.prepare('SELECT * FROM approval_requests ORDER BY created_at DESC LIMIT 30').all(),
      timesheets: db.prepare('SELECT * FROM project_timesheets ORDER BY work_date DESC LIMIT 30').all(),
      msmeDue: comp.listMsmeUpcomingDue(),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/petty-cash') {
    const body = await readJsonBody<{ voucherNo: string; voucherDate: string; direction: 'TOPUP' | 'DISBURSE'; amountMinor: number; purpose: string }>(req);
    sendJson(res, 201, acc.postPettyCashVoucher({ ...body, actorId }));
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/loans') {
    const body = await readJsonBody<{ lenderName: string; principalMinor: number; annualRateBps: number; tenureMonths: number; method: 'REDUCING' | 'FLAT'; startDate: string }>(req);
    sendJson(res, 201, acc.buildLoanSchedule(body));
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/entities') {
    const body = await readJsonBody<{ code: string; name: string; gstin?: string; currency?: string }>(req);
    sendJson(res, 201, comp.createEntity(body.code, body.name, body.gstin ?? '', body.currency ?? 'INR'));
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/approvals') {
    const body = await readJsonBody<{ entityType: string; entityId: string; amountMinor: number }>(req);
    sendJson(res, 201, comp.createApprovalRequest(body.entityType, body.entityId, body.amountMinor, actorId));
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/approvals/decide') {
    const body = await readJsonBody<{ id: string; decision: 'APPROVED' | 'REJECTED'; comment?: string }>(req);
    comp.decideApprovalRequest(body.id, body.decision, body.comment ?? '', actorId);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/depth/timesheets') {
    const body = await readJsonBody<{ projectName: string; customerId: string; employeeName: string; hoursTenths: number; hourlyRateMinor: number; workDate: string }>(req);
    sendJson(res, 201, comp.logTimesheet(body));
    return true;
  }

  return false;
}

