import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { AuditAnomalyDetector } from '../domain/audit_anomaly.ts';

export async function handleAnomalyRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/anomalies')) {
    return false;
  }

  if (!currentSession || (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT')) {
    throw new AuthError(403, 'FORBIDDEN', 'Anomaly review is restricted to ADMIN and ACCOUNTANT');
  }

  const svc = new AuditAnomalyDetector(db);

  if (method === 'GET' && pathname === '/api/anomalies') {
    sendJson(res, 200, { flags: svc.listFlags() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/anomalies/scan') {
    const flags = svc.scanAnomalies();
    sendJson(res, 200, { newFlags: flags.length, flags: svc.listFlags() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/anomalies/review') {
    const body = await readJsonBody<{ id: string; status: 'REVIEWED' | 'DISMISSED'; note: string }>(req);
    svc.reviewFlag(body.id, body.status, body.note ?? '', currentSession?.user.id ?? 'admin');
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

