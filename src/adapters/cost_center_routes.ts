import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { CostCenterService } from '../domain/cost_centers.ts';
import { validatePayload } from './validation.ts';

export async function handleCostCenterRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/cost-centers')) {
    return false;
  }

  const svc = new CostCenterService(db);

  if (method === 'GET' && pathname === '/api/cost-centers/pnl') {
    sendJson(res, 200, { pnl: svc.computeCostCenterPnl() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/cost-centers') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ code: string; name: string; levelType: 'BRANCH' | 'DEPARTMENT' | 'PROJECT'; parentId?: string }>(raw, {
      code: { type: 'string', required: true },
      name: { type: 'string', required: true },
      levelType: { type: 'enum', required: true, values: ['BRANCH', 'DEPARTMENT', 'PROJECT'] },
      parentId: { type: 'string', required: false },
    });
    const cc = svc.createCostCenter(body);
    sendJson(res, 201, { costCenter: cc });
    return true;
  }

  return false;
}

