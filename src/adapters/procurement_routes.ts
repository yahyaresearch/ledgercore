import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { InventoryCogsService } from '../domain/inventory_cogs.ts';
import { ProcurementService } from '../domain/procurement.ts';

export async function handleProcurementRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/procurement')) {
    return false;
  }
  const svc = new ProcurementService(db, new InventoryCogsService(db));

  if (method === 'GET' && pathname === '/api/procurement/pos') {
    const pos = db.prepare('SELECT * FROM purchase_orders ORDER BY created_at DESC LIMIT 50').all();
    sendJson(res, 200, { purchaseOrders: pos });
    return true;
  }

  if (method === 'POST' && pathname === '/api/procurement/pos') {
    const body = await readJsonBody<{
      poNumber: string;
      vendorId: string;
      warehouseId: string;
      lines: Array<{ itemId: string; qtyOrdered: number; unitCostMinor: number }>;
    }>(req);
    const po = svc.createPurchaseOrder({
      ...body,
      createdBy: currentSession?.user.id ?? 'system',
    });
    sendJson(res, 201, { po });
    return true;
  }

  if (method === 'POST' && pathname.startsWith('/api/procurement/pos/') && pathname.endsWith('/approve')) {
    if (!currentSession || (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT')) {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN or ACCOUNTANT can approve purchase orders');
    }
    const poId = pathname.slice('/api/procurement/pos/'.length, -'/approve'.length);
    svc.approvePurchaseOrder(poId, currentSession.user.id);
    sendJson(res, 200, { approved: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/procurement/grn') {
    const body = await readJsonBody<{ grnNumber: string; poId: string; lines: Array<{ poLineId: string; qtyReceived: number }> }>(req);
    const grn = svc.receiveGoods({ ...body, receivedBy: currentSession?.user.id ?? 'system' });
    sendJson(res, 201, { grn });
    return true;
  }

  if (method === 'POST' && pathname === '/api/procurement/match') {
    const body = await readJsonBody<{ poId: string; billedTotalMinor: number }>(req);
    sendJson(res, 200, svc.threeWayMatch(body.poId, body.billedTotalMinor));
    return true;
  }

  return false;
}

