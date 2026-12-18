import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { SchedulerService } from '../domain/scheduler.ts';

export async function handleSchedulerRoutes(
  _req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/scheduler')) {
    return false;
  }

  if (!currentSession || currentSession.user.role !== 'ADMIN') {
    throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can manage scheduled jobs');
  }

  const svc = new SchedulerService(db);

  if (method === 'GET' && pathname === '/api/scheduler/jobs') {
    sendJson(res, 200, { jobs: svc.listJobs(), history: svc.listHistory(30) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/scheduler/run-due') {
    const results = await svc.runDueJobsOnce();
    sendJson(res, 200, { results });
    return true;
  }

  if (method === 'POST' && pathname.startsWith('/api/scheduler/jobs/') && pathname.endsWith('/toggle')) {
    const jobKey = decodeURIComponent(pathname.slice('/api/scheduler/jobs/'.length, -'/toggle'.length));
    db.prepare('UPDATE scheduled_jobs SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END WHERE job_key = ?').run(jobKey);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

