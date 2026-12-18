import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { IntegrationsService } from '../domain/integrations.ts';
import { buildOpenApiSpec } from './openapi.ts';

export async function handleIntegrationsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (method === 'GET' && pathname === '/api/openapi.json') {
    sendJson(res, 200, buildOpenApiSpec());
    return true;
  }

  if (!pathname.startsWith('/api/integrations/')) {
    return false;
  }

  if (!currentSession || currentSession.user.role !== 'ADMIN') {
    throw new AuthError(403, 'FORBIDDEN', 'Integrations and diagnostics are ADMIN only');
  }

  const svc = new IntegrationsService(db);

  if (method === 'GET' && pathname === '/api/integrations/overview') {
    const webhooks = db.prepare('SELECT id, event_type, target_url, is_active, created_at FROM outbound_webhooks ORDER BY created_at DESC').all();
    const apiKeys = db.prepare('SELECT id, name, scope, expires_at, last_used_at, revoked_at FROM api_keys ORDER BY created_at DESC').all();
    const migrations = db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version ASC').all();
    const backups = db.prepare('SELECT filename, size_bytes, encrypted, created_at FROM backup_log ORDER BY created_at DESC LIMIT 5').all();
    sendJson(res, 200, {
      webhooks,
      apiKeys,
      diagnostics: {
        nodeVersion: process.version,
        platform: process.platform,
        uptimeSec: Math.round(process.uptime()),
        migrationsApplied: migrations.length,
        recentBackups: backups,
      },
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/integrations/webhooks') {
    const body = await readJsonBody<{ eventType: string; targetUrl: string; secret: string }>(req);
    sendJson(res, 201, svc.registerWebhook(body.eventType, body.targetUrl, body.secret));
    return true;
  }

  if (method === 'POST' && pathname === '/api/integrations/api-keys') {
    const body = await readJsonBody<{ name: string; scope: 'READ' | 'WRITE'; expiresInDays?: number }>(req);
    sendJson(res, 201, svc.createApiKey(body.name, body.scope ?? 'READ', body.expiresInDays ?? 90, currentSession.user.id));
    return true;
  }

  return false;
}

