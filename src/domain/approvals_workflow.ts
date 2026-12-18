import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export class ApprovalsWorkflowService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public addRule(entityType: string, minAmountMinor: number, requiredRole: string): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO approval_rules (id, entity_type, min_amount_minor, required_role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, entityType, minAmountMinor, requiredRole, new Date().toISOString());
    return { id };
  }

  public requestApproval(entityType: string, entityId: string, amountMinor: number, actorId: string): { id: string; status: string } {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO approval_requests (id, entity_type, entity_id, amount_minor, status, requested_by, created_at) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)")
      .run(id, entityType, entityId, amountMinor, actorId, new Date().toISOString());
    return { id, status: 'PENDING' };
  }

  public decide(id: string, decision: 'APPROVED' | 'REJECTED', comment: string, actorId: string): void {
    const res = this.db
      .prepare("UPDATE approval_requests SET status = ?, decided_by = ?, comment = ? WHERE id = ? AND status = 'PENDING'")
      .run(decision, actorId, comment, id);
    if (res.changes === 0) throw new Error('Approval request not found or already decided');
  }
}

export async function registerApprovalsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/approvals/')) return false;
  const svc = new ApprovalsWorkflowService(db);
  if (method === 'GET' && pathname === '/api/approvals/list') {
    sendJson(res, 200, { requests: db.prepare('SELECT * FROM approval_requests ORDER BY created_at DESC LIMIT 50').all() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/request') {
    const body = await readJsonBody<{ entityType: string; entityId: string; amountMinor: number }>(req);
    sendJson(res, 201, svc.requestApproval(body.entityType, body.entityId, body.amountMinor, actorId));
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/decide') {
    const body = await readJsonBody<{ id: string; decision: 'APPROVED' | 'REJECTED'; comment?: string }>(req);
    svc.decide(body.id, body.decision, body.comment ?? '', actorId);
    sendJson(res, 200, { ok: true });
    return true;
  }
  return false;
}

