import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startLedgerServer, type RunningLedgerApp } from '../src/main.ts';

describe('ledgercore HTTP REST API & static Web UI', () => {
  let app: RunningLedgerApp;
  let baseUrl: string;
  let adminCookie: string;

  before(async () => {
    app = await startLedgerServer({
      dbPath: ':memory:',
      port: 0,
      host: '127.0.0.1',
      seedDemo: true,
    });
    baseUrl = `http://${app.host}:${app.port}`;
    const setupRes = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        businessName: 'HTTP API Test Org',
        ownerName: 'Admin',
        email: 'admin@httpapi.test',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    adminCookie = (setupRes.headers.get('set-cookie') ?? '').split(';')[0];
  });

  after(async () => {
    await app.close();
  });

  it('serves health, accounts, statements, dunning, and audit verification routes', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`, { headers: { Cookie: adminCookie } });
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { status: string; auditValid: boolean; auditEvents: number };
    assert.equal(health.status, 'ok');
    assert.equal(health.auditValid, true);
    assert.ok(health.auditEvents > 10);

    const accRes = await fetch(`${baseUrl}/api/accounts`, { headers: { Cookie: adminCookie } });
    assert.equal(accRes.status, 200);
    const { accounts } = (await accRes.json()) as { accounts: Array<{ id: string; code: string }> };
    assert.ok(accounts.length >= 15);

    const pnlRes = await fetch(`${baseUrl}/api/statements/pnl?currency=INR`, { headers: { Cookie: adminCookie } });
    assert.equal(pnlRes.status, 200);
    const pnl = (await pnlRes.json()) as { totalRevenueMinor: number; netIncomeMinor: number };
    assert.ok(pnl.totalRevenueMinor > 0);

    const bsRes = await fetch(`${baseUrl}/api/statements/balance-sheet?currency=INR`, { headers: { Cookie: adminCookie } });
    assert.equal(bsRes.status, 200);
    const bs = (await bsRes.json()) as { isBalanced: boolean; totalAssetsMinor: number };
    assert.equal(bs.isBalanced, true);
    assert.ok(bs.totalAssetsMinor > 0);

    const dunRes = await fetch(`${baseUrl}/api/dunning?asOfDate=2026-11-29`, { headers: { Cookie: adminCookie } });
    assert.equal(dunRes.status, 200);
    const dun = (await dunRes.json()) as { cases: Array<{ stage: string }> };
    assert.ok(dun.cases.length >= 1);

    const auditRes = await fetch(`${baseUrl}/api/audit/verify`, { headers: { Cookie: adminCookie } });
    assert.equal(auditRes.status, 200);
    const audit = (await auditRes.json()) as { valid: boolean };
    assert.equal(audit.valid, true);
  });

  it('creates accounts, posts and reverses journals, calculates tax, revalues FX, schedules accruals, and reconciles CSV', async () => {
    const bankCreate = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: '1088', name: 'E2E Clearing Bank', accountType: 'ASSET', currency: 'INR' }),
    });
    assert.equal(bankCreate.status, 201);
    const { account: clearingBank } = (await bankCreate.json()) as { account: { id: string } };

    const revCreate = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: '4088', name: 'E2E Advisory Revenue', accountType: 'REVENUE', currency: 'INR' }),
    });
    assert.equal(revCreate.status, 201);
    const { account: advisoryRev } = (await revCreate.json()) as { account: { id: string } };

    const postRes = await fetch(`${baseUrl}/api/journals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        entryDate: '2026-11-20',
        reference: 'UTR-E2E-771',
        description: 'E2E advisory receipt',
        currency: 'INR',
        lines: [
          { accountId: clearingBank.id, side: 'DEBIT', amountMinor: 75_000 },
          { accountId: advisoryRev.id, side: 'CREDIT', amountMinor: 75_000 },
        ],
      }),
    });
    assert.equal(postRes.status, 201);
    const { entry } = (await postRes.json()) as { entry: { id: string } };

    const recRes = await fetch(`${baseUrl}/api/reconcile/csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        bankAccountId: clearingBank.id,
        csvText: 'txn_date,amount_minor,direction,raw_reference,counterparty\n2026-11-21,75000,INFLOW,UTR E2E 771,CLIENT LTD',
      }),
    });
    assert.equal(recRes.status, 200);
    const rec = (await recRes.json()) as { matchedCount: number };
    assert.equal(rec.matchedCount, 1);

    const revRes = await fetch(`${baseUrl}/api/journals/reverse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ entryId: entry.id, reversalDate: '2026-11-22', reason: 'E2E reversal test' }),
    });
    assert.equal(revRes.status, 201);

    const taxRes = await fetch(`${baseUrl}/api/tax/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        currency: 'INR',
        supplyType: 'INTRA_STATE',
        taxInclusive: false,
        reverseCharge: false,
        tdsSection: '194J_TECH',
        panProvided: true,
        items: [
          { sku: 'API-01', description: 'API Tier', quantity: 1, unitPriceMinor: 4_000_000, taxRateBps: 1800, hsnCode: '998314' },
        ],
      }),
    });
    assert.equal(taxRes.status, 200);
    const taxData = (await taxRes.json()) as {
      computed: { totalCgstMinor: number; totalSgstMinor: number };
      tds: { withheldMinor: number };
    };
    assert.equal(taxData.computed.totalCgstMinor, 360_000);
    assert.equal(taxData.computed.totalSgstMinor, 360_000);
    assert.equal(taxData.tds.withheldMinor, 80_000);

    const fxRevalRes = await fetch(`${baseUrl}/api/fx/revalue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ asOfDate: '2026-11-29', functionalCurrency: 'INR' }),
    });
    assert.equal(fxRevalRes.status, 200);

    const expCreate = await fetch(`${baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ code: '5088', name: 'E2E Prepaid Expense', accountType: 'EXPENSE', currency: 'INR' }),
    });
    const { account: expAcc } = (await expCreate.json()) as { account: { id: string } };

    const schedRes = await fetch(`${baseUrl}/api/accruals/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        scheduleType: 'PREPAID_EXPENSE',
        reference: 'E2E-ACCR-01',
        description: 'E2E prepaid schedule',
        totalAmountMinor: 60_000,
        currency: 'INR',
        startDate: '2026-10-01',
        endDate: '2026-11-30',
        sourceAccountId: clearingBank.id,
        targetAccountId: expAcc.id,
        method: 'STRAIGHT_LINE',
      }),
    });
    assert.equal(schedRes.status, 201);
  });

  it('delivers responsive Web UI HTML, CSS, and JS modules and blocks path traversal', async () => {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /ledgercore/);
    assert.match(html, /mobile-bottom-nav/);

    const cssRes = await fetch(`${baseUrl}/styles/ledger.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get('content-type') || '', /text\/css/);

    const jsRes = await fetch(`${baseUrl}/js/app.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type') || '', /javascript/);

    const traversal = await fetch(`${baseUrl}/../package.json`);
    assert.ok(traversal.status === 403 || traversal.status === 404);
  });
});
