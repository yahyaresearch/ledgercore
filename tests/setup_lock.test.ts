import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('first-run setup wizard & permanent lock', () => {
  let app: RunningLedgerApp;
  let baseUrl: string;

  beforeEach(async () => {
    app = await startLedgerServer({ dbPath: ':memory:', port: 0, seedDemo: false });
    baseUrl = `http://${app.host}:${app.port}`;
  });

  afterEach(async () => {
    await app.close();
  });

  it('requires setup when users table is empty, creates admin, and locks /api/setup with 403 afterwards', async () => {
    const status1 = await fetch(`${baseUrl}/api/setup/status`);
    assert.equal(status1.status, 200);
    const s1 = (await status1.json()) as { setupRequired: boolean };
    assert.equal(s1.setupRequired, true);

    const setupRes = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Northwind Traders',
        ownerName: 'Priya Nair',
        email: 'priya@northwind.test',
        password: 'SuperSecret99',
        confirmPassword: 'SuperSecret99',
        gstin: '29ABCDE1234F1Z5',
        baseCurrency: 'INR',
        fiscalYearStartMonth: 4,
        invoicePrefix: 'NW-',
      }),
    });
    assert.equal(setupRes.status, 201);
    const cookie = setupRes.headers.get('set-cookie');
    assert.ok(cookie && cookie.includes('lc_session='));

    const status2 = await fetch(`${baseUrl}/api/setup/status`);
    const s2 = (await status2.json()) as { setupRequired: boolean };
    assert.equal(s2.setupRequired, false);

    // Subsequent setup attempt must return 403 SETUP_LOCKED
    const lockedRes = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Attacker',
        ownerName: 'Attacker',
        email: 'bad@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    assert.equal(lockedRes.status, 403);
  });
});

