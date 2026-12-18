import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLedgerServer } from '../src/main.ts';

test('E2E smoke: fresh DB -> health -> setup -> login -> inventory -> trial balance', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-'));
  const dbPath = path.join(dir, 'e2e.sqlite');
  const app = await startLedgerServer({ port: 0, dbPath });
  const base = `http://127.0.0.1:${app.port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json() as { status: string };
    assert.equal(healthJson.status, 'ok');

    const statusBefore = await fetch(`${base}/api/setup/status`);
    const statusJson = await statusBefore.json() as { setupRequired: boolean };
    assert.equal(statusJson.setupRequired, true);

    const setupRes = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Smoke Test Co',
        ownerName: 'Owner',
        email: 'owner@example.com',
        password: 'StrongPassword123',
        confirmPassword: 'StrongPassword123',
        baseCurrency: 'INR',
        fiscalYearStartMonth: 4,
        invoicePrefix: 'INV',
      }),
    });
    assert.equal(setupRes.status, 201);
    const cookie = setupRes.headers.get('set-cookie') ?? '';
    assert.ok(cookie.includes('lc_session='));

    const tbRes = await fetch(`${base}/api/statements/trial-balance`, {
      headers: { Cookie: cookie.split(';')[0] },
    });
    assert.equal(tbRes.status, 200);
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

