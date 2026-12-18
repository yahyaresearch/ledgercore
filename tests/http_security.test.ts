import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('HTTP security headers, auth gate, RBAC denial & error envelope', () => {
  let app: RunningLedgerApp;
  let baseUrl: string;
  let adminCookie: string;

  beforeEach(async () => {
    app = await startLedgerServer({ dbPath: ':memory:', port: 0, seedDemo: false });
    baseUrl = `http://${app.host}:${app.port}`;
    const res = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'SecTest Org',
        ownerName: 'Admin',
        email: 'admin@sectest.io',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    adminCookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects unauthenticated requests with 401, enforces RBAC 403, and includes security headers', async () => {
    const unauth = await fetch(`${baseUrl}/api/accounts`);
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(unauth.headers.get('x-frame-options'), 'DENY');
    const errBody = (await unauth.json()) as { code: string; message: string; requestId: string };
    assert.equal(errBody.code, 'UNAUTHORIZED');
    assert.ok(errBody.requestId);

    // Create a VIEWER user and verify write denial (403)
    await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        email: 'viewer@sectest.io',
        fullName: 'Viewer',
        password: 'Password123',
        role: 'VIEWER',
      }),
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'viewer@sectest.io', password: 'Password123' }),
    });
    const viewerCookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];

    const denied = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: viewerCookie },
      body: JSON.stringify({ code: '9999', name: 'Blocked', accountType: 'ASSET' }),
    });
    assert.equal(denied.status, 403);
  });
});

