import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { SqliteAssetsRepo } from './assets_repo.ts';
import { sanitizeCsvCell, validatePayload } from './validation.ts';

export async function handleAssetsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/assets')) {
    return false;
  }

  const repo = new SqliteAssetsRepo(db);

  if (method === 'GET' && pathname === '/api/assets') {
    const limit = Math.min(200, Math.max(1, Number(parsedUrl.searchParams.get('limit') ?? '50') || 50));
    const offset = Math.max(0, Number(parsedUrl.searchParams.get('offset') ?? '0') || 0);
    sendJson(res, 200, { assets: repo.listAssets(limit, offset) });
    return true;
  }

  if (method === 'GET' && pathname === '/api/assets/export') {
    const assets = repo.listAssets(500, 0);
    const header = ['asset_code', 'name', 'category', 'department', 'purchase_date', 'cost_minor', 'nbv_minor', 'status'].join(',');
    const rows = assets.map((a) =>
      [a.assetCode, a.name, a.category, a.department, a.purchaseDate, a.costMinor, a.netBookValueMinor, a.status]
        .map(sanitizeCsvCell)
        .join(','),
    );
    const csv = [header, ...rows].join('\n');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' });
    res.end(csv);
    return true;
  }

  if (method === 'POST' && pathname === '/api/assets') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{
      assetCode: string;
      name: string;
      category: string;
      department: string;
      purchaseDate: string;
      costMinor: number;
      salvageValueMinor?: number;
      usefulLifeMonths: number;
      method: 'STRAIGHT_LINE' | 'WRITTEN_DOWN_VALUE';
      wdvRateBps?: number;
    }>(raw, {
      assetCode: { type: 'string', required: true },
      name: { type: 'string', required: true },
      category: { type: 'string', required: true },
      department: { type: 'string', required: true },
      purchaseDate: { type: 'string', required: true },
      costMinor: { type: 'integer', required: true, min: 1 },
      salvageValueMinor: { type: 'integer', required: false, min: 0 },
      usefulLifeMonths: { type: 'integer', required: true, min: 1, max: 600 },
      method: { type: 'enum', required: true, values: ['STRAIGHT_LINE', 'WRITTEN_DOWN_VALUE'] },
      wdvRateBps: { type: 'integer', required: false, min: 0, max: 10000 },
    });
    const asset = repo.registerAsset(body);
    sendJson(res, 201, { asset });
    return true;
  }

  if (method === 'POST' && pathname === '/api/assets/depreciate') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ assetId: string; periodKey: string; journalId?: string }>(raw, {
      assetId: { type: 'string', required: true },
      periodKey: { type: 'string', required: true },
      journalId: { type: 'string', required: false },
    });
    const result = repo.recordMonthlyDepreciation({
      assetId: body.assetId,
      periodKey: body.periodKey,
      journalId: body.journalId ?? `dep-${body.assetId}-${body.periodKey}`,
    });
    sendJson(res, 200, result);
    return true;
  }

  return false;
}

