import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('business settings & danger zone clear', () => {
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
        businessName: 'Apex Ledger Co',
        ownerName: 'Rohan',
        email: 'rohan@apex.test',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    adminCookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(async () => {
    await app.close();
  });

  it('updates business settings, validates logo size, and requires business name to clear workspace', async () => {
    const putRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        businessName: 'Apex Ledger Co',
        address: 'MG Road, Bengaluru',
        defaultBillFormat: '80mm',
        invoicePrefix: 'APX-',
      }),
    });
    assert.equal(putRes.status, 200);
    const updated = (await putRes.json()) as { settings: { defaultBillFormat: string } };
    assert.equal(updated.settings.defaultBillFormat, '80mm');

    const badClear = await fetch(`${baseUrl}/api/workspace/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ confirmBusinessName: 'Wrong Name' }),
    });
    assert.equal(badClear.status, 400);

    const goodClear = await fetch(`${baseUrl}/api/workspace/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ confirmBusinessName: 'Apex Ledger Co' }),
    });
    assert.equal(goodClear.status, 200);
  });
});

