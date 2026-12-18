import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { SqliteAssetsRepo } from '../src/adapters/assets_repo.ts';
import { SqliteBudgetRepo } from '../src/adapters/budget_repo.ts';
import { runSupabaseSyncBatch } from '../src/adapters/supabase_sync.ts';
import { SyncEngine } from '../src/domain/sync_engine.ts';
import { createApplicationContext, startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('Part 2: SQLite budget/asset repos, offline sync & HTTP routes', () => {
  it('persists budget plans/lines and fixed asset depreciation in SQLite', () => {
    const ctx = createApplicationContext(':memory:', false);
    const db = ctx.storage.getDatabase();
    const budgets = new SqliteBudgetRepo(db);
    const assets = new SqliteAssetsRepo(db);

    const plan = budgets.createPlan({ name: 'FY26 Ops', fiscalYear: 2026, department: 'Ops', createdBy: 'admin' });
    const lines = budgets.upsertAnnualLine({
      planId: plan.id,
      accountCode: '5010',
      accountName: 'Cloud',
      annualAllocatedMinor: 120005,
    });
    assert.equal(lines.length, 12);
    assert.equal(lines.reduce((s, l) => s + l.allocatedMinor, 0), 120005);

    const asset = assets.registerAsset({
      assetCode: 'FA-101',
      name: 'Server Rack',
      category: 'IT',
      department: 'Infra',
      purchaseDate: '2026-01-01',
      costMinor: 360000,
      usefulLifeMonths: 36,
      method: 'STRAIGHT_LINE',
    });
    const dep = assets.recordMonthlyDepreciation({ assetId: asset.id, periodKey: '2026-01', journalId: 'j-1' });
    assert.equal(dep.depreciationMinor, 10000);
    assert.equal(dep.closingNbvMinor, 350000);
    ctx.storage.close();
  });

  it('queues offline outbox, blocks sensitive tables, and syncs via mocked Supabase fetch', async () => {
    const ctx = createApplicationContext(':memory:', false);
    const sync = new SyncEngine(ctx.storage.getDatabase());

    assert.throws(() => sync.enqueue({ tableName: 'user_sessions', recordId: '1', operation: 'INSERT', payload: {} }));
    const item = sync.enqueue({
      tableName: 'accounts',
      recordId: 'acc-1',
      operation: 'INSERT',
      payload: { id: 'acc-1', code: '1010', password_hash: 'secret' },
    });
    assert.ok(!item.payloadJson.includes('secret'));

    const disabled = await runSupabaseSyncBatch(sync, null);
    assert.equal(disabled.enabled, false);

    const synced = await runSupabaseSyncBatch(
      sync,
      { url: 'https://demo.supabase.co', anonKey: 'anon' },
      (async () => new Response('{}', { status: 201 })) as typeof fetch,
    );
    assert.equal(synced.pushed, 1);
    assert.equal(sync.getStatus().pending, 0);
    ctx.storage.close();
  });
});

describe('Part 2 HTTP routes: /api/budgets, /api/assets, /api/sync', () => {
  let app: RunningLedgerApp;
  let baseUrl: string;
  let cookie: string;

  beforeEach(async () => {
    app = await startLedgerServer({ dbPath: ':memory:', port: 0, seedDemo: false });
    baseUrl = `http://${app.host}:${app.port}`;
    const res = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Part2 Co',
        ownerName: 'Admin',
        email: 'admin@part2.test',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(async () => {
    await app.close();
  });

  it('serves budgets, assets, and sync status over HTTP', async () => {
    const bRes = await fetch(`${baseUrl}/api/budgets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Q1', fiscalYear: 2026, department: 'Eng' }),
    });
    assert.equal(bRes.status, 201);

    const aRes = await fetch(`${baseUrl}/api/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        assetCode: 'FA-200',
        name: 'Laptop',
        category: 'IT',
        department: 'Eng',
        purchaseDate: '2026-02-01',
        costMinor: 120000,
        usefulLifeMonths: 24,
        method: 'STRAIGHT_LINE',
      }),
    });
    assert.equal(aRes.status, 201);

    const sRes = await fetch(`${baseUrl}/api/sync/status`, { headers: { Cookie: cookie } });
    assert.equal(sRes.status, 200);
  });
});

