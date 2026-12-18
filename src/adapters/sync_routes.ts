import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { SyncEngine } from '../domain/sync_engine.ts';
import { runSupabaseSyncBatch } from './supabase_sync.ts';
import { validatePayload } from './validation.ts';

export async function handleSyncRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/sync')) {
    return false;
  }

  const sync = new SyncEngine(db);

  if (method === 'GET' && pathname === '/api/sync/status') {
    const status = sync.getStatus();
    const configured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
    sendJson(res, 200, { ...status, configured });
    return true;
  }

  if (method === 'POST' && pathname === '/api/sync/now') {
    const url = process.env.SUPABASE_URL ?? '';
    const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
    const result = await runSupabaseSyncBatch(sync, url && anonKey ? { url, anonKey } : null);
    sendJson(res, 200, result);
    return true;
  }

  if (method === 'POST' && pathname === '/api/sync/pause') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ paused: boolean }>(raw, { paused: { type: 'boolean', required: true } });
    db.prepare(
      `INSERT INTO sync_checkpoints (table_name, last_pulled_at, sync_paused)
       VALUES ('__global__', ?, ?)
       ON CONFLICT(table_name) DO UPDATE SET sync_paused = excluded.sync_paused`,
    ).run(new Date().toISOString(), body.paused ? 1 : 0);
    sendJson(res, 200, { paused: body.paused });
    return true;
  }

  if (method === 'GET' && pathname === '/api/sync/conflicts') {
    const rows = db.prepare('SELECT * FROM conflict_logs ORDER BY created_at DESC LIMIT 50').all();
    sendJson(res, 200, { conflicts: rows });
    return true;
  }

  if (method === 'POST' && pathname === '/api/sync/conflicts/resolve') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ id: string; resolution: string }>(raw, {
      id: { type: 'string', required: true },
      resolution: { type: 'enum', required: true, values: ['LOCAL_WINS', 'REMOTE_WINS', 'MERGED'] },
    });
    db.prepare('UPDATE conflict_logs SET resolution = ?, resolved_at = ? WHERE id = ?').run(
      body.resolution,
      new Date().toISOString(),
      body.id,
    );
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

