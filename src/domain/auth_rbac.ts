import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type UserRole = 'ADMIN' | 'ACCOUNTANT' | 'SALES' | 'VIEWER';

export type ResourceGroup =
  | 'journals'
  | 'crm'
  | 'expenses'
  | 'reports'
  | 'settings'
  | 'backup'
  | 'users';

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSession {
  sessionId: string;
  user: UserRecord;
  expiresAt: string;
}

export class AuthError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const ROLE_PERMISSION_MATRIX: Record<
  UserRole,
  Record<ResourceGroup, { read: boolean; write: boolean }>
> = {
  ADMIN: {
    journals: { read: true, write: true },
    crm: { read: true, write: true },
    expenses: { read: true, write: true },
    reports: { read: true, write: true },
    settings: { read: true, write: true },
    backup: { read: true, write: true },
    users: { read: true, write: true },
  },
  ACCOUNTANT: {
    journals: { read: true, write: true },
    crm: { read: true, write: false },
    expenses: { read: true, write: true },
    reports: { read: true, write: true },
    settings: { read: true, write: false },
    backup: { read: false, write: false },
    users: { read: false, write: false },
  },
  SALES: {
    journals: { read: false, write: false },
    crm: { read: true, write: true },
    expenses: { read: false, write: false },
    reports: { read: true, write: false },
    settings: { read: false, write: false },
    backup: { read: false, write: false },
    users: { read: false, write: false },
  },
  VIEWER: {
    journals: { read: true, write: false },
    crm: { read: true, write: false },
    expenses: { read: true, write: false },
    reports: { read: true, write: false },
    settings: { read: false, write: false },
    backup: { read: false, write: false },
    users: { read: false, write: false },
  },
};

export function hashPassword(password: string, saltHex?: string): { hashHex: string; saltHex: string } {
  if (password.length < 8) {
    throw new AuthError(400, 'WEAK_PASSWORD', 'Password must be at least 8 characters');
  }
  const salt = saltHex ?? randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64);
  return { hashHex: derived.toString('hex'), saltHex: salt };
}

export function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const derived = scryptSync(password, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(derived, expected);
}

export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Handles user authentication, scrypt password hashing, 5-attempt lockout,
 * HttpOnly session management, and RBAC permission checks.
 */
export class AuthRbacService {
  private readonly db: DatabaseSync;
  private readonly sessionTtlMs: number;
  private readonly lockoutMs: number;

  constructor(db: DatabaseSync, options: { sessionTtlMs?: number; lockoutMs?: number } = {}) {
    this.db = db;
    this.sessionTtlMs = options.sessionTtlMs ?? 12 * 60 * 60 * 1000;
    this.lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
  }

  public countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row.cnt);
  }

  public seedPermissionsTable(): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO roles_permissions (role, resource_group, can_read, can_write)
      VALUES (?, ?, ?, ?)
    `);
    for (const [role, groups] of Object.entries(ROLE_PERMISSION_MATRIX)) {
      for (const [group, perms] of Object.entries(groups)) {
        stmt.run(role, group, perms.read ? 1 : 0, perms.write ? 1 : 0);
      }
    }
  }

  public createUser(params: {
    email: string;
    fullName: string;
    password: string;
    role: UserRole;
  }): UserRecord {
    const email = params.email.trim().toLowerCase();
    const { hashHex, saltHex } = hashPassword(params.password);
    const id = randomUUID();
    const now = new Date().toISOString();

    try {
      this.db
        .prepare(
          `INSERT INTO users (
             id, email, full_name, role, password_hash, password_salt,
             is_active, failed_attempts, locked_until, last_login_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, ?)`,
        )
        .run(id, email, params.fullName.trim(), params.role, hashHex, saltHex, now, now);
    } catch (err) {
      if (err instanceof Error && err.message.includes('UNIQUE')) {
        throw new AuthError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      }
      throw err;
    }

    return {
      id,
      email,
      fullName: params.fullName.trim(),
      role: params.role,
      isActive: true,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      createdAt: now,
    };
  }

  public login(params: {
    email: string;
    password: string;
    userAgent?: string;
    ipAddress?: string;
  }): { rawToken: string; session: AuthSession } {
    const email = params.email.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT id, email, full_name, role, password_hash, password_salt,
                is_active, failed_attempts, locked_until, last_login_at, created_at
         FROM users WHERE email = ?`,
      )
      .get(email) as Record<string, unknown> | undefined;

    if (!row) {
      throw new AuthError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (Number(row.is_active) !== 1) {
      throw new AuthError(403, 'ACCOUNT_DISABLED', 'This account has been disabled');
    }

    const nowMs = Date.now();
    if (row.locked_until && Date.parse(String(row.locked_until)) > nowMs) {
      throw new AuthError(423, 'ACCOUNT_LOCKED', 'Account locked for 15 minutes due to repeated failed logins');
    }

    const ok = verifyPassword(params.password, String(row.password_salt), String(row.password_hash));
    if (!ok) {
      const nextAttempts = Number(row.failed_attempts) + 1;
      const lockedUntil =
        nextAttempts >= 5 ? new Date(nowMs + this.lockoutMs).toISOString() : null;
      this.db
        .prepare('UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?')
        .run(nextAttempts, lockedUntil, new Date(nowMs).toISOString(), String(row.id));

      if (lockedUntil) {
        throw new AuthError(423, 'ACCOUNT_LOCKED', 'Account locked for 15 minutes due to repeated failed logins');
      }
      throw new AuthError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const nowIso = new Date(nowMs).toISOString();
    this.db
      .prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?')
      .run(nowIso, nowIso, String(row.id));

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken);
    const sessionId = randomUUID();
    const expiresAt = new Date(nowMs + this.sessionTtlMs).toISOString();

    this.db
      .prepare(
        `INSERT INTO user_sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, revoked_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run(sessionId, String(row.id), tokenHash, params.userAgent ?? null, params.ipAddress ?? null, expiresAt, nowIso);

    const user: UserRecord = {
      id: String(row.id),
      email: String(row.email),
      fullName: String(row.full_name),
      role: row.role as UserRole,
      isActive: true,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: nowIso,
      createdAt: String(row.created_at),
    };

    return {
      rawToken,
      session: { sessionId, user, expiresAt },
    };
  }

  public authenticateToken(rawToken: string): AuthSession | null {
    if (!rawToken) {
      return null;
    }
    const tokenHash = hashSessionToken(rawToken);
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.expires_at, s.revoked_at,
                u.id AS user_id, u.email, u.full_name, u.role, u.is_active,
                u.failed_attempts, u.locked_until, u.last_login_at, u.created_at
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!row || row.revoked_at !== null) {
      return null;
    }
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      return null;
    }
    if (Number(row.is_active) !== 1) {
      return null;
    }

    return {
      sessionId: String(row.session_id),
      expiresAt: String(row.expires_at),
      user: {
        id: String(row.user_id),
        email: String(row.email),
        fullName: String(row.full_name),
        role: row.role as UserRole,
        isActive: true,
        failedAttempts: Number(row.failed_attempts),
        lockedUntil: row.locked_until ? String(row.locked_until) : null,
        lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
        createdAt: String(row.created_at),
      },
    };
  }

  public revokeSession(rawToken: string): void {
    const tokenHash = hashSessionToken(rawToken);
    this.db
      .prepare('UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
      .run(new Date().toISOString(), tokenHash);
  }

  public revokeAllUserSessions(userId: string): void {
    this.db
      .prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(new Date().toISOString(), userId);
  }

  public changePassword(userId: string, currentPassword: string, newPassword: string): void {
    const row = this.db
      .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
      .get(userId) as { password_hash: string; password_salt: string } | undefined;
    if (!row) {
      throw new AuthError(404, 'USER_NOT_FOUND', 'User not found');
    }
    if (!verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
      throw new AuthError(401, 'INVALID_PASSWORD', 'Current password is incorrect');
    }
    const { hashHex, saltHex } = hashPassword(newPassword);
    this.db
      .prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?')
      .run(hashHex, saltHex, new Date().toISOString(), userId);
    this.revokeAllUserSessions(userId);
  }

  public listUsers(): UserRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, email, full_name, role, is_active, failed_attempts, locked_until, last_login_at, created_at
         FROM users ORDER BY created_at ASC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      email: String(r.email),
      fullName: String(r.full_name),
      role: r.role as UserRole,
      isActive: Number(r.is_active) === 1,
      failedAttempts: Number(r.failed_attempts),
      lockedUntil: r.locked_until ? String(r.locked_until) : null,
      lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  public setUserActive(userId: string, isActive: boolean): void {
    this.db
      .prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?')
      .run(isActive ? 1 : 0, new Date().toISOString(), userId);
    if (!isActive) {
      this.revokeAllUserSessions(userId);
    }
  }

  public hasPermission(role: UserRole, group: ResourceGroup, mode: 'read' | 'write'): boolean {
    const entry = ROLE_PERMISSION_MATRIX[role]?.[group];
    if (!entry) {
      return false;
    }
    return mode === 'write' ? entry.write : entry.read;
  }
}

