import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createServer } from 'node:http';
import { CrudEntitiesService } from '../src/domain/crud_entities.ts';
import { handleCrudRoutes } from '../src/adapters/crud_routes.ts';

function readJsonBody<T>(req: import('node:http').IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: import('node:http').ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

describe('CrudEntitiesService unit CRUD', () => {
  it('creates, reads, updates, and deletes accounts, journals, contacts, profiles, and templates', () => {
    const svc = new CrudEntitiesService();

    // Account CRUD
    const acc = svc.createAccount({
      workspaceId: 'ws_test',
      code: '1050',
      name: 'Reserve Bank',
      type: 'ASSET',
      currency: 'USD',
      description: 'USD reserve',
      isActive: true,
    });
    assert.equal(svc.getAccount(acc.id)?.name, 'Reserve Bank');
    assert.equal(svc.updateAccount(acc.id, { name: 'Reserve Checking' })?.name, 'Reserve Checking');
    assert.equal(svc.deleteAccount(acc.id), true);
    assert.equal(svc.getAccount(acc.id), undefined);

    // Journal CRUD
    const jrn = svc.createJournal({
      workspaceId: 'ws_test',
      entryDate: '2026-11-30',
      reference: 'JRN-100',
      description: 'Office supplies',
      amountCents: 15000,
      currency: 'INR',
      status: 'DRAFT',
    });
    assert.equal(svc.getJournal(jrn.id)?.status, 'DRAFT');
    assert.equal(svc.updateJournal(jrn.id, { status: 'POSTED' })?.status, 'POSTED');
    assert.equal(svc.deleteJournal(jrn.id), true);

    // Contact CRUD
    const cnt = svc.createContact({
      workspaceId: 'ws_test',
      kind: 'VENDOR',
      name: 'Cloud Host Inc',
      email: 'billing@cloudhost.example',
      phone: '+1-555-0100',
      taxNumber: 'TAX-99',
      currency: 'USD',
      paymentTermsDays: 15,
      billingAddress: '100 Main St',
      notes: 'Monthly hosting',
      isActive: true,
    });
    assert.equal(svc.getContact(cnt.id)?.kind, 'VENDOR');
    assert.equal(svc.updateContact(cnt.id, { paymentTermsDays: 30 })?.paymentTermsDays, 30);
    assert.equal(svc.deleteContact(cnt.id), true);

    // Profile CRUD
    const prf = svc.createProfile({
      workspaceId: 'ws_test',
      displayName: 'Test Org',
      legalName: 'Test Org LLC',
      taxId: 'EIN-123',
      baseCurrency: 'USD',
      fiscalYearStartMonth: 1,
      contactEmail: 'ops@testorg.example',
      contactPhone: '555-0199',
      addressLine: '200 Market St',
      isActive: true,
    });
    assert.equal(svc.getProfile(prf.id)?.displayName, 'Test Org');
    assert.equal(svc.updateProfile(prf.id, { baseCurrency: 'EUR' })?.baseCurrency, 'EUR');
    assert.equal(svc.deleteProfile(prf.id), true);

    // Template CRUD
    const tpl = svc.createTemplate({
      workspaceId: 'ws_test',
      name: 'Export Invoice',
      prefix: 'EXP-',
      defaultCurrency: 'USD',
      defaultDueDays: 45,
      taxRateBps: 0,
      footerNotes: 'Zero-rated export',
      isDefault: false,
      isActive: true,
    });
    assert.equal(svc.getTemplate(tpl.id)?.prefix, 'EXP-');
    assert.equal(svc.updateTemplate(tpl.id, { defaultDueDays: 60 })?.defaultDueDays, 60);
    assert.equal(svc.deleteTemplate(tpl.id), true);
  });
});

describe('REST /api/crud/* E2E', () => {
  it('supports GET, POST, PUT, DELETE across all CRUD endpoints', async () => {
    const svc = new CrudEntitiesService();
    const server = createServer(async (req, res) => {
      const method = (req.method ?? 'GET').toUpperCase();
      const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const handled = await handleCrudRoutes(
        req,
        res,
        method,
        parsedUrl.pathname,
        parsedUrl,
        readJsonBody,
        sendJson,
        svc,
      );
      if (!handled) {
        sendJson(res, 404, { error: 'Not found' });
      }
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const cases = [
        {
          path: '/api/crud/accounts',
          listKey: 'accounts',
          itemKey: 'account',
          createBody: { code: '2000', name: 'Accounts Payable', type: 'LIABILITY', currency: 'INR' },
          updateBody: { name: 'Trade Payables' },
          verifyField: 'name',
          expectedUpdated: 'Trade Payables',
        },
        {
          path: '/api/crud/contacts',
          listKey: 'contacts',
          itemKey: 'contact',
          createBody: { kind: 'CUSTOMER', name: 'Beta Corp', currency: 'INR' },
          updateBody: { name: 'Beta Enterprises' },
          verifyField: 'name',
          expectedUpdated: 'Beta Enterprises',
        },
        {
          path: '/api/crud/profiles',
          listKey: 'profiles',
          itemKey: 'profile',
          createBody: { displayName: 'Branch Office', baseCurrency: 'INR' },
          updateBody: { displayName: 'HQ Office' },
          verifyField: 'displayName',
          expectedUpdated: 'HQ Office',
        },
        {
          path: '/api/crud/templates',
          listKey: 'templates',
          itemKey: 'template',
          createBody: { name: 'Proforma', prefix: 'PRO-', defaultCurrency: 'INR' },
          updateBody: { prefix: 'PF-' },
          verifyField: 'prefix',
          expectedUpdated: 'PF-',
        },
      ];

      for (const c of cases) {
        const listRes = await fetch(`${baseUrl}${c.path}`);
        assert.equal(listRes.status, 200);
        const listJson = (await listRes.json()) as Record<string, unknown[]>;
        assert.ok(Array.isArray(listJson[c.listKey]));

        const createRes = await fetch(`${baseUrl}${c.path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(c.createBody),
        });
        assert.equal(createRes.status, 201);
        const createdJson = (await createRes.json()) as Record<string, Record<string, unknown>>;
        const id = String(createdJson[c.itemKey].id);

        const putRes = await fetch(`${baseUrl}${c.path}/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(c.updateBody),
        });
        assert.equal(putRes.status, 200);
        const updatedJson = (await putRes.json()) as Record<string, Record<string, unknown>>;
        assert.equal(updatedJson[c.itemKey][c.verifyField], c.expectedUpdated);

        const delRes = await fetch(`${baseUrl}${c.path}/${id}`, { method: 'DELETE' });
        assert.equal(delRes.status, 200);

        const getDeletedRes = await fetch(`${baseUrl}${c.path}/${id}`);
        assert.equal(getDeletedRes.status, 404);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
