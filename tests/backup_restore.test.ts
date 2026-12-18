import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('encrypted backup & integrity-verified restore', () => {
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
        businessName: 'Backup Corp',
        ownerName: 'Admin',
        email: 'admin@backup.test',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    adminCookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(async () => {
    await app.close();
  });

  it('downloads an AES-256-GCM encrypted backup and verifies restore round-trip', async () => {
    const dlRes = await fetch(`${baseUrl}/api/backup/download?password=BackupPass99`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(dlRes.status, 200);
    const bytes = Buffer.from(await dlRes.arrayBuffer());
    assert.ok(bytes.subarray(0, 5).toString('utf8') === 'LCBK1');

    // Wrong password must fail
    const badRestore = await fetch(`${baseUrl}/api/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        dataBase64: bytes.toString('base64'),
        password: 'WrongPassword',
        filename: 'test.lcbk',
      }),
    });
    assert.equal(badRestore.status, 400);

    // Correct password succeeds integrity check & creates pre-restore auto-backup
    const goodRestore = await fetch(`${baseUrl}/api/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        dataBase64: bytes.toString('base64'),
        password: 'BackupPass99',
        filename: 'test.lcbk',
      }),
    });
    assert.equal(goodRestore.status, 200);
    const out = (await goodRestore.json()) as { ok: boolean; integrity: string };
    assert.equal(out.ok, true);
    assert.equal(out.integrity, 'ok');
  });
});

