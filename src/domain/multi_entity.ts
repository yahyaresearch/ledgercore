import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export class MultiEntityService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createEntity(code: string, name: string, gstin = '', currency = 'INR'): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO company_entities (id, code, name, gstin, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, code.trim().toUpperCase(), name.trim(), gstin.trim().toUpperCase(), currency.trim().toUpperCase(), new Date().toISOString());
    return { id };
  }

  public listEntities(): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM company_entities ORDER BY code ASC').all() as Record<string, unknown>[];
  }

  public getConsolidatedSummary(): { entityCount: number; entities: Record<string, unknown>[] } {
    const entities = this.listEntities();
    return { entityCount: entities.length, entities };
  }
}

export async function registerMultiEntityRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/entities/')) return false;
  const svc = new MultiEntityService(db);
  if (method === 'GET' && pathname === '/api/entities/list') {
    sendJson(res, 200, svc.getConsolidatedSummary());
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/create') {
    const body = await readJsonBody<{ code: string; name: string; gstin?: string; currency?: string }>(req);
    sendJson(res, 201, svc.createEntity(body.code, body.name, body.gstin, body.currency));
    return true;
  }
  return false;
}

