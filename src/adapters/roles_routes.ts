import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import {
  cloneRole,
  DEFAULT_ROLES,
  diffRolePermissions,
  PERMISSION_CATALOG,
  type RoleDefinition,
} from '../domain/roles_matrix.ts';
import { runDataQualityScan } from '../domain/data_quality.ts';
import { buildMonthlyComplianceCalendar } from '../domain/compliance_calendar.ts';

type SendJson = (res: ServerResponse, status: number, body: unknown) => void;
type ReadJsonBody = (req: IncomingMessage) => Promise<unknown>;

const customRoles = new Map<string, RoleDefinition>();

function allRoles(): RoleDefinition[] {
  return [...DEFAULT_ROLES, ...customRoles.values()];
}

function findRole(id: string): RoleDefinition | undefined {
  return allRoles().find((r) => r.id.toUpperCase() === id.trim().toUpperCase());
}

export async function handleRolesAndAdminRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: ReadJsonBody,
  sendJson: SendJson,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (
    !pathname.startsWith('/api/roles') &&
    !pathname.startsWith('/api/data-quality') &&
    !pathname.startsWith('/api/compliance-calendar')
  ) {
    return false;
  }

  if (!currentSession) {
    throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  if (method === 'GET' && pathname === '/api/roles/permissions') {
    const moduleFilter = parsedUrl.searchParams.get('module')?.trim().toLowerCase() ?? '';
    const items = moduleFilter
      ? PERMISSION_CATALOG.filter((p) => p.module.toLowerCase() === moduleFilter)
      : PERMISSION_CATALOG;
    const grouped: Record<string, typeof PERMISSION_CATALOG> = {};
    for (const p of items) {
      if (!grouped[p.module]) grouped[p.module] = [];
      grouped[p.module].push(p);
    }
    sendJson(res, 200, { permissions: items, grouped, total: items.length });
    return true;
  }

  if (method === 'GET' && pathname === '/api/roles') {
    sendJson(res, 200, { roles: allRoles() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/roles/diff') {
    const body = (await readJsonBody(req)) as { roleId?: string; permissions?: string[] };
    const role = findRole(String(body?.roleId ?? ''));
    if (!role) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Role not found.' });
      return true;
    }
    const next = Array.isArray(body?.permissions) ? body.permissions.map(String) : [];
    const validSet = new Set(PERMISSION_CATALOG.map((p) => p.key));
    const unknown = next.filter((k) => !validSet.has(k));
    const diff = diffRolePermissions(role.permissions, next.filter((k) => validSet.has(k)));
    sendJson(res, 200, { roleId: role.id, ...diff, unknown });
    return true;
  }

  if (method === 'POST' && pathname === '/api/roles/clone') {
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can clone or create roles.');
    }
    const body = (await readJsonBody(req)) as { sourceRoleId?: string; newId?: string; newName?: string };
    const source = findRole(String(body?.sourceRoleId ?? ''));
    if (!source) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Source role not found.' });
      return true;
    }
    const newId = String(body?.newId ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const newName = String(body?.newName ?? '').trim();
    if (!newId || !newName) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'newId and newName are required.' });
      return true;
    }
    if (findRole(newId)) {
      sendJson(res, 409, { code: 'CONFLICT', message: `Role ${newId} already exists.` });
      return true;
    }
    const created = cloneRole(source, newId, newName);
    customRoles.set(newId, created);
    sendJson(res, 201, created);
    return true;
  }

  if (method === 'PUT' && pathname.startsWith('/api/roles/')) {
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can edit roles.');
    }
    const roleId = decodeURIComponent(pathname.slice('/api/roles/'.length)).toUpperCase();
    const role = customRoles.get(roleId);
    if (!role) {
      const sys = DEFAULT_ROLES.find((r) => r.id === roleId);
      if (sys) {
        sendJson(res, 403, { code: 'IMMUTABLE_ROLE', message: 'System roles cannot be edited directly. Clone the role first.' });
        return true;
      }
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Role not found.' });
      return true;
    }
    const body = (await readJsonBody(req)) as { name?: string; permissions?: string[] };
    const validSet = new Set(PERMISSION_CATALOG.map((p) => p.key));
    const nextPerms = Array.isArray(body?.permissions)
      ? [...new Set(body.permissions.map(String).filter((k) => validSet.has(k)))]
      : role.permissions;
    const diff = diffRolePermissions(role.permissions, nextPerms);
    const updated: RoleDefinition = {
      ...role,
      name: body?.name ? String(body.name).trim() || role.name : role.name,
      permissions: nextPerms,
    };
    customRoles.set(roleId, updated);
    sendJson(res, 200, { role: updated, diff });
    return true;
  }

  if (method === 'GET' && pathname === '/api/data-quality/scan') {
    if (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT') {
      throw new AuthError(403, 'FORBIDDEN', 'Data quality scans require ADMIN or ACCOUNTANT role.');
    }
    const report = runDataQualityScan(db);
    sendJson(res, 200, report);
    return true;
  }

  if (method === 'GET' && pathname === '/api/compliance-calendar') {
    const now = new Date();
    const year = Number(parsedUrl.searchParams.get('year') ?? now.getUTCFullYear());
    const month = Number(parsedUrl.searchParams.get('month') ?? now.getUTCMonth() + 1);
    const todayIso = parsedUrl.searchParams.get('today') ?? now.toISOString().slice(0, 10);
    const clampedYear = Number.isFinite(year) && year >= 2000 && year <= 2100 ? Math.trunc(year) : now.getUTCFullYear();
    const clampedMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? Math.trunc(month) : now.getUTCMonth() + 1;
    const deadlines = buildMonthlyComplianceCalendar(clampedYear, clampedMonth, todayIso);
    sendJson(res, 200, { year: clampedYear, month: clampedMonth, todayIso, deadlines });
    return true;
  }

  return false;
}

