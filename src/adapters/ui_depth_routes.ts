import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthSession } from '../domain/auth_rbac.ts';
import { ImportEngine, type ImportEntityType } from '../domain/import_engine.ts';

export async function handleUiDepthRoutes(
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
  const userId = currentSession?.user.id ?? 'anon';

  if (method === 'GET' && pathname === '/api/saved-views') {
    const screenKey = parsedUrl.searchParams.get('screenKey') ?? '';
    const views = screenKey
      ? db.prepare('SELECT * FROM saved_views WHERE user_id = ? AND screen_key = ? ORDER BY created_at DESC').all(userId, screenKey)
      : db.prepare('SELECT * FROM saved_views WHERE user_id = ? ORDER BY created_at DESC').all(userId);
    sendJson(res, 200, { views });
    return true;
  }

  if (method === 'POST' && pathname === '/api/saved-views') {
    const body = await readJsonBody<{ screenKey: string; name: string; filters?: unknown; columns?: unknown }>(req);
    const id = randomUUID();
    db.prepare('INSERT INTO saved_views (id, user_id, screen_key, name, filters_json, columns_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, userId, body.screenKey, body.name, JSON.stringify(body.filters ?? {}), JSON.stringify(body.columns ?? []), new Date().toISOString());
    sendJson(res, 201, { id });
    return true;
  }

  if (method === 'GET' && pathname === '/api/notifications') {
    const items = db.prepare('SELECT * FROM notifications WHERE (user_id IS NULL OR user_id = ?) ORDER BY created_at DESC LIMIT 50').all(userId);
    sendJson(res, 200, { notifications: items });
    return true;
  }

  if (method === 'POST' && pathname === '/api/notifications/read-all') {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id IS NULL OR user_id = ?').run(userId);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/preferences') {
    const row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId);
    sendJson(res, 200, { preferences: row ?? { density: 'COMFORTABLE', theme: 'LIGHT', locale: 'en', widgets_json: '[]' } });
    return true;
  }

  if (method === 'PUT' && pathname === '/api/preferences') {
    const body = await readJsonBody<{ density?: string; theme?: string; locale?: string; widgets?: unknown[] }>(req);
    db.prepare(
      `INSERT INTO user_preferences (user_id, density, theme, locale, widgets_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET density = excluded.density, theme = excluded.theme, locale = excluded.locale, widgets_json = excluded.widgets_json, updated_at = excluded.updated_at`,
    ).run(userId, body.density ?? 'COMFORTABLE', body.theme ?? 'LIGHT', body.locale ?? 'en', JSON.stringify(body.widgets ?? []), new Date().toISOString());
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/search') {
    const q = `%${(parsedUrl.searchParams.get('q') ?? '').trim()}%`;
    const accounts = db.prepare('SELECT id, code, name FROM accounts WHERE code LIKE ? OR name LIKE ? LIMIT 10').all(q, q);
    const items = db.prepare('SELECT id, sku, name FROM items WHERE sku LIKE ? OR name LIKE ? LIMIT 10').all(q, q);
    const contacts = db.prepare('SELECT id, kind, name FROM contacts WHERE name LIKE ? LIMIT 10').all(q);
    sendJson(res, 200, { accounts, items, contacts });
    return true;
  }

  if (method === 'POST' && pathname === '/api/import/preview') {
    const body = await readJsonBody<{ entityType: ImportEntityType; csvText: string; mapping: Record<string, string> }>(req);
    const eng = new ImportEngine(db);
    sendJson(res, 200, eng.previewImport(body.entityType, body.csvText, body.mapping));
    return true;
  }

  if (method === 'POST' && pathname === '/api/import/commit') {
    const body = await readJsonBody<{ entityType: ImportEntityType; filename: string; csvText: string; mapping: Record<string, string> }>(req);
    const eng = new ImportEngine(db);
    sendJson(res, 201, eng.commitImport(body.entityType, body.filename || 'upload.csv', body.csvText, body.mapping, userId));
    return true;
  }

  return false;
}

