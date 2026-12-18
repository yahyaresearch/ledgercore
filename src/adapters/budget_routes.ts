import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { SqliteBudgetRepo } from './budget_repo.ts';
import { validatePayload } from './validation.ts';

export async function handleBudgetRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/budgets')) {
    return false;
  }

  const repo = new SqliteBudgetRepo(db);

  if (method === 'GET' && pathname === '/api/budgets') {
    const limit = Math.min(200, Math.max(1, Number(parsedUrl.searchParams.get('limit') ?? '50') || 50));
    const offset = Math.max(0, Number(parsedUrl.searchParams.get('offset') ?? '0') || 0);
    sendJson(res, 200, { plans: repo.listPlans(limit, offset) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/budgets') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ name: string; fiscalYear: number; department: string; currency?: string; createdBy?: string }>(raw, {
      name: { type: 'string', required: true, minLength: 2, maxLength: 120 },
      fiscalYear: { type: 'integer', required: true, min: 2000, max: 2100 },
      department: { type: 'string', required: true, minLength: 1, maxLength: 80 },
      currency: { type: 'string', required: false, minLength: 3, maxLength: 3 },
      createdBy: { type: 'string', required: false },
    });
    const plan = repo.createPlan({
      name: body.name,
      fiscalYear: body.fiscalYear,
      department: body.department,
      currency: body.currency,
      createdBy: body.createdBy ?? 'accountant',
    });
    sendJson(res, 201, { plan });
    return true;
  }

  if (method === 'POST' && pathname === '/api/budgets/lines') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ planId: string; accountCode: string; accountName: string; annualAllocatedMinor: number }>(raw, {
      planId: { type: 'string', required: true },
      accountCode: { type: 'string', required: true },
      accountName: { type: 'string', required: true },
      annualAllocatedMinor: { type: 'integer', required: true, min: 0 },
    });
    const lines = repo.upsertAnnualLine(body);
    sendJson(res, 201, { lines });
    return true;
  }

  if (method === 'GET' && pathname.startsWith('/api/budgets/')) {
    const planId = pathname.slice('/api/budgets/'.length);
    sendJson(res, 200, { lines: repo.listLines(planId) });
    return true;
  }

  return false;
}

