import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';

export async function handlePortalRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (method === 'POST' && pathname === '/api/portal-tokens') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const body = await readJsonBody<{ partyType: 'CUSTOMER' | 'VENDOR'; partyId: string; expiresInDays?: number }>(req);
    const rawToken = randomBytes(24).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + (body.expiresInDays ?? 7) * 86_400_000).toISOString();

    db.prepare(
      'INSERT INTO portal_tokens (id, party_type, party_id, token_hash, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, body.partyType, body.partyId, tokenHash, expiresAt, currentSession.user.id, new Date().toISOString());

    sendJson(res, 201, { id, rawToken, expiresAt });
    return true;
  }

  if (method === 'POST' && pathname.startsWith('/api/portal-tokens/') && pathname.endsWith('/revoke')) {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const id = pathname.slice('/api/portal-tokens/'.length, -'/revoke'.length);
    db.prepare('UPDATE portal_tokens SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), id);
    sendJson(res, 200, { revoked: true });
    return true;
  }

  if (pathname === '/api/portal/view' && method === 'GET') {
    const token = parsedUrl.searchParams.get('token') ?? '';
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const row = db
      .prepare('SELECT * FROM portal_tokens WHERE token_hash = ?')
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!row || row.revoked_at !== null || Date.parse(String(row.expires_at)) <= Date.now()) {
      throw new AuthError(401, 'INVALID_PORTAL_TOKEN', 'Portal link is invalid, expired, or revoked');
    }

    sendJson(res, 200, {
      partyType: String(row.party_type),
      partyId: String(row.party_id),
      invoices: [],
      payments: [],
    });
    return true;
  }

  return false;
}

