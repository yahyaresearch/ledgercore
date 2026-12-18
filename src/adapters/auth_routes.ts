import type { IncomingMessage, ServerResponse } from 'node:http';
import { AuthError, ROLE_PERMISSION_MATRIX, type AuthRbacService, type AuthSession, type UserRole } from '../domain/auth_rbac.ts';
import { validatePayload } from './validation.ts';

export const SESSION_COOKIE_NAME = 'lc_session';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) {
      result[key] = val;
    }
  }
  return result;
}

export function buildSessionCookie(rawToken: string, maxAgeSec: number): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`;
}

export function buildClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function handleAuthRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  auth: AuthRbacService,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (method === 'POST' && pathname === '/api/auth/login') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ email: string; password: string }>(raw, {
      email: { type: 'email', required: true },
      password: { type: 'string', required: true, minLength: 1, maxLength: 200 },
    });

    const { rawToken, session } = auth.login({
      email: body.email,
      password: body.password,
      userAgent: req.headers['user-agent'],
      ipAddress: req.socket.remoteAddress,
    });

    res.setHeader('Set-Cookie', buildSessionCookie(rawToken, 43200));
    sendJson(res, 200, {
      user: session.user,
      permissions: ROLE_PERMISSION_MATRIX[session.user.role],
      expiresAt: session.expiresAt,
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const cookies = parseCookieHeader(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      auth.revokeSession(cookies[SESSION_COOKIE_NAME]);
    }
    res.setHeader('Set-Cookie', buildClearSessionCookie());
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout-all') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    auth.revokeAllUserSessions(currentSession.user.id);
    res.setHeader('Set-Cookie', buildClearSessionCookie());
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Not signed in');
    }
    sendJson(res, 200, {
      user: currentSession.user,
      permissions: ROLE_PERMISSION_MATRIX[currentSession.user.role],
      expiresAt: currentSession.expiresAt,
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/change-password') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ currentPassword: string; newPassword: string }>(raw, {
      currentPassword: { type: 'string', required: true, minLength: 1, maxLength: 200 },
      newPassword: { type: 'string', required: true, minLength: 8, maxLength: 200 },
    });
    auth.changePassword(currentSession.user.id, body.currentPassword, body.newPassword);
    res.setHeader('Set-Cookie', buildClearSessionCookie());
    sendJson(res, 200, { ok: true, reloginRequired: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/users') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can list users');
    }
    sendJson(res, 200, { users: auth.listUsers() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/users') {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can create users');
    }
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ email: string; fullName: string; password: string; role: UserRole }>(raw, {
      email: { type: 'email', required: true },
      fullName: { type: 'string', required: true, minLength: 2, maxLength: 120 },
      password: { type: 'string', required: true, minLength: 8, maxLength: 200 },
      role: { type: 'enum', required: true, values: ['ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER'] },
    });
    const user = auth.createUser(body);
    sendJson(res, 201, { user });
    return true;
  }

  if (method === 'PATCH' && pathname.startsWith('/api/auth/users/')) {
    if (!currentSession) {
      throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can update user status');
    }
    const userId = pathname.slice('/api/auth/users/'.length);
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ isActive: boolean }>(raw, {
      isActive: { type: 'boolean', required: true },
    });
    if (userId === currentSession.user.id && !body.isActive) {
      throw new AuthError(400, 'SELF_DISABLE', 'Cannot disable your own active admin account');
    }
    auth.setUserActive(userId, body.isActive);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

