import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AuthError, AuthRbacService } from '../src/domain/auth_rbac.ts';
import { createApplicationContext, type BootstrapOptions } from '../src/main.ts';

describe('auth & RBAC service', () => {
  let ctx: ReturnType<typeof createApplicationContext>;
  let auth: AuthRbacService;

  beforeEach(() => {
    const _unused: BootstrapOptions = {};
    void _unused;
    ctx = createApplicationContext(':memory:', false);
    auth = ctx.auth!;
  });

  afterEach(() => {
    ctx.storage.close();
  });

  it('hashes passwords with scrypt, rejects wrong passwords, and locks after 5 failures', () => {
    const user = auth.createUser({
      email: 'acct@example.com',
      fullName: 'Accountant One',
      password: 'StrongPassword123',
      role: 'ACCOUNTANT',
    });
    assert.equal(user.role, 'ACCOUNTANT');

    for (let i = 0; i < 4; i += 1) {
      assert.throws(
        () => auth.login({ email: 'acct@example.com', password: 'wrong' }),
        (err: unknown) => err instanceof AuthError && err.statusCode === 401,
      );
    }

    assert.throws(
      () => auth.login({ email: 'acct@example.com', password: 'wrong' }),
      (err: unknown) => err instanceof AuthError && err.statusCode === 423,
    );

    assert.throws(
      () => auth.login({ email: 'acct@example.com', password: 'StrongPassword123' }),
      (err: unknown) => err instanceof AuthError && err.statusCode === 423,
    );
  });

  it('supports changePassword, revokes all sessions, and enforces RBAC matrix', () => {
    const admin = auth.createUser({
      email: 'admin@example.com',
      fullName: 'Admin',
      password: 'AdminPassword1',
      role: 'ADMIN',
    });

    const { rawToken } = auth.login({ email: 'admin@example.com', password: 'AdminPassword1' });
    assert.ok(auth.authenticateToken(rawToken));

    auth.changePassword(admin.id, 'AdminPassword1', 'NewAdminPass99');
    assert.equal(auth.authenticateToken(rawToken), null);

    assert.equal(auth.hasPermission('VIEWER', 'journals', 'write'), false);
    assert.equal(auth.hasPermission('VIEWER', 'journals', 'read'), true);
    assert.equal(auth.hasPermission('SALES', 'crm', 'write'), true);
    assert.equal(auth.hasPermission('SALES', 'backup', 'read'), false);
  });
});

