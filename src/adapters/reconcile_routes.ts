import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { validatePayload } from './validation.ts';

export async function handleReconcileExtendedRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (method === 'POST' && pathname === '/api/reconcile/manual-match') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ bankTxnId: string; journalEntryId: string }>(raw, {
      bankTxnId: { type: 'string', required: true },
      journalEntryId: { type: 'string', required: true },
    });
    db.prepare('UPDATE bank_transactions SET reconciled_entry_id = ?, match_confidence = 1.0 WHERE id = ?').run(
      body.journalEntryId,
      body.bankTxnId,
    );
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/reconcile/unmatch') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ bankTxnId: string }>(raw, {
      bankTxnId: { type: 'string', required: true },
    });
    db.prepare('UPDATE bank_transactions SET reconciled_entry_id = NULL, match_confidence = NULL WHERE id = ?').run(
      body.bankTxnId,
    );
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

