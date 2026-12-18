import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FxEngine } from '../domain/fx_engine.ts';
import type { AccrualEngine } from '../domain/accruals.ts';
import type { SqliteExtendedRepo } from './sqlite_extended_repo.ts';

export async function handleFxAccrualRoutes(
  _req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  _readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  repo: SqliteExtendedRepo,
  _fx: FxEngine,
  _accruals: AccrualEngine,
): Promise<boolean> {
  if (method === 'GET' && pathname === '/api/fx/rates') {
    sendJson(res, 200, { rates: repo.listFxRates() });
    return true;
  }

  if (method === 'GET' && pathname === '/api/accruals') {
    sendJson(res, 200, { schedules: repo.listAccrualSchedules() });
    return true;
  }

  return false;
}

