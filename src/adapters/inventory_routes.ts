import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { InventoryCogsService } from '../domain/inventory_cogs.ts';
import { validatePayload } from './validation.ts';

export async function handleInventoryRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/inventory')) {
    return false;
  }
  const svc = new InventoryCogsService(db);

  if (method === 'GET' && pathname === '/api/inventory/valuation') {
    sendJson(res, 200, { valuation: svc.getValuationSummary() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/inventory/warehouses') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ code: string; name: string }>(raw, {
      code: { type: 'string', required: true },
      name: { type: 'string', required: true },
    });
    sendJson(res, 201, { warehouse: svc.createWarehouse(body.code, body.name) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/inventory/items') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{
      sku: string;
      name: string;
      valuationMethod?: 'FIFO' | 'WEIGHTED_AVG';
    }>(raw, {
      sku: { type: 'string', required: true },
      name: { type: 'string', required: true },
      valuationMethod: { type: 'enum', required: false, values: ['FIFO', 'WEIGHTED_AVG'] },
    });
    sendJson(res, 201, { item: svc.createItem(body) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/inventory/receive') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ warehouseId: string; itemId: string; qty: number; unitCostMinor: number; referenceId: string }>(raw, {
      warehouseId: { type: 'string', required: true },
      itemId: { type: 'string', required: true },
      qty: { type: 'integer', required: true, min: 1 },
      unitCostMinor: { type: 'integer', required: true, min: 0 },
      referenceId: { type: 'string', required: true },
    });
    sendJson(res, 200, svc.receiveStock(body));
    return true;
  }

  if (method === 'POST' && pathname === '/api/inventory/issue') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ warehouseId: string; itemId: string; qty: number; referenceId: string }>(raw, {
      warehouseId: { type: 'string', required: true },
      itemId: { type: 'string', required: true },
      qty: { type: 'integer', required: true, min: 1 },
      referenceId: { type: 'string', required: true },
    });
    sendJson(res, 200, svc.issueStock(body));
    return true;
  }

  return false;
}

