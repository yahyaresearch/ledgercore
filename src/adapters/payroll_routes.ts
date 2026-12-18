import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { PayrollService } from '../domain/payroll.ts';

export async function handlePayrollRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/payroll')) {
    return false;
  }

  if (!currentSession || (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT')) {
    throw new AuthError(403, 'FORBIDDEN', 'Payroll data is restricted to ADMIN and ACCOUNTANT');
  }

  const svc = new PayrollService(db);

  if (method === 'GET' && pathname === '/api/payroll/runs') {
    const runs = db.prepare('SELECT * FROM payroll_runs ORDER BY period_key DESC LIMIT 24').all();
    sendJson(res, 200, { runs });
    return true;
  }

  if (method === 'POST' && pathname === '/api/payroll/employees') {
    const body = await readJsonBody<{
      empCode: string;
      fullName: string;
      department: string;
      stateCode?: string;
      basicMinor: number;
      hraMinor?: number;
      specialAllowanceMinor?: number;
      tdsMonthlyMinor?: number;
    }>(req);
    sendJson(res, 201, { employee: svc.createEmployee(body) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/payroll/run') {
    const body = await readJsonBody<{ periodKey: string; daysInMonth?: number; attendanceByEmpId?: Record<string, number> }>(req);
    const result = svc.runMonthlyPayroll({ ...body, actorId: currentSession.user.id });
    sendJson(res, 200, result);
    return true;
  }

  return false;
}

