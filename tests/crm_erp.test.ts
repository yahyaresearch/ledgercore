import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { startLedgerServer } from '../src/main.ts';
import { SqliteExtendedRepo } from '../src/adapters/sqlite_extended_repo.ts';
import { AccrualEngine } from '../src/domain/accruals.ts';
import { AuditVerifier } from '../src/domain/audit_verifier.ts';
import { CrmPipelineEngine } from '../src/domain/crm_pipeline.ts';
import { DunningEngine } from '../src/domain/dunning.ts';
import { FxEngine } from '../src/domain/fx_engine.ts';
import { QuotesBillingEngine } from '../src/domain/quotes_billing.ts';
import { FinancialStatementsEngine } from '../src/domain/statements.ts';
import { TicketsTasksEngine } from '../src/domain/tickets_tasks.ts';
import { LedgerService } from '../src/ledger.ts';
import { BankReconciliationEngine } from '../src/reconcile.ts';
import { LedgerStorage } from '../src/storage.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const webRootDir = resolve(__dirname, '../web');

function createTestServer() {
  const storage = new LedgerStorage(':memory:');
  storage.initialize();
  const repo = new SqliteExtendedRepo(storage.db);
  const ledger = new LedgerService(storage);
  const reconciler = new BankReconciliationEngine(storage);
  const fxEngine = new FxEngine(repo);
  const accrualEngine = new AccrualEngine(repo, ledger);
  const dunningEngine = new DunningEngine(repo, ledger);
  const statements = new FinancialStatementsEngine(repo);
  const auditVerifier = new AuditVerifier(repo);
  const cqrs = wireCqrsHandlers({
    storage,
    repo,
    ledger,
    reconciler,
    fxEngine,
    accrualEngine,
    dunningEngine,
    statements,
    auditVerifier,
    webRootDir,
  });
  const server = createLedgerHttpServer({
    storage,
    repo,
    ledger,
    reconciler,
    fxEngine,
    accrualEngine,
    dunningEngine,
    statements,
    auditVerifier,
    cqrs,
    webRootDir,
  });
  return { server, storage, ledger };
}

test('CrmPipelineEngine unit: lead lifecycle, stage transitions, activities, and CSV export', () => {
  const pipeline = new CrmPipelineEngine();
  const lead = pipeline.createLead({
    companyName: 'Acme Corp',
    contactName: 'Jane Doe',
    email: 'jane@acme.test',
    estimatedValueCents: 250_000,
    ownerName: 'Alex',
  });
  assert.equal(lead.stage, 'NEW');
  assert.equal(pipeline.listActivities(lead.id).length, 1);

  const updated = pipeline.updateLead(lead.id, { stage: 'WON' }, 'Alex');
  assert.equal(updated.stage, 'WON');
  assert.equal(pipeline.listActivities(lead.id).length, 2);

  const summary = pipeline.getPipelineSummary();
  assert.equal(summary.totalLeads, 1);
  assert.equal(summary.wonValueCents, 250_000);

  const csv = pipeline.exportLeadsCsv();
  assert.match(csv, /Acme Corp/);
  assert.match(csv, /WON/);
});

test('QuotesBillingEngine unit: quote creation, totals, receipts, and CSV export', () => {
  const quotes = new QuotesBillingEngine();

  const quote = quotes.createQuote({
    customerName: 'Beta LLC',
    customerEmail: 'ap@beta.test',
    lines: [
      { description: 'Annual Retainer', quantity: 2, unitPriceCents: 100_000, taxRateBps: 1000 },
    ],
  });
  assert.equal(quote.subtotalCents, 200_000);
  assert.equal(quote.taxCents, 20_000);
  assert.equal(quote.totalCents, 220_000);

  const sent = quotes.updateQuote(quote.id, { status: 'SENT' });
  assert.equal(sent.status, 'SENT');

  const receipt = quotes.createReceipt({
    quoteId: quote.id,
    payerName: 'Beta LLC',
    amountCents: 220_000,
  });
  assert.match(receipt.receiptNumber, /^RCPT-/);
  assert.match(quotes.exportQuotesCsv(), /Beta LLC/);
});

test('TicketsTasksEngine unit: tickets, tasks, status updates, and CSV export', () => {
  const engine = new TicketsTasksEngine();
  const ticket = engine.createTicket({
    subject: 'Invoice clarification',
    customerName: 'Gamma Inc',
    priority: 'HIGH',
  });
  assert.equal(ticket.status, 'OPEN');
  const resolved = engine.updateTicket(ticket.id, { status: 'RESOLVED' });
  assert.equal(resolved.status, 'RESOLVED');

  const task = engine.createTask({ title: 'Follow up on Q4 close', priority: 'HIGH' });
  assert.equal(task.status, 'TODO');
  const done = engine.updateTask(task.id, { status: 'DONE' });
  assert.equal(done.status, 'DONE');

  assert.match(engine.exportTicketsCsv(), /Invoice clarification/);
  assert.match(engine.exportTasksCsv(), /Follow up on Q4 close/);
});

test('CRM & ERP HTTP E2E: /api/crm/* endpoints and quote-to-journal conversion', async () => {
  const app = await startLedgerServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    seedDemo: false,
  });
  const baseUrl = `http://${app.host}:${app.port}`;

  try {
    const setupRes = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: 'Delta Test Co',
        ownerName: 'Admin',
        email: 'admin@delta.test',
        password: 'Password123',
        confirmPassword: 'Password123',
      }),
    });
    const cookie = (setupRes.headers.get('set-cookie') ?? '').split(';')[0];

    const leadRes = await fetch(`${baseUrl}/api/crm/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        companyName: 'Delta Systems',
        contactName: 'Sam Lee',
        email: 'sam@delta.test',
        estimatedValueCents: 150_000,
      }),
    });
    assert.equal(leadRes.status, 201);
    const { lead } = (await leadRes.json()) as { lead: { id: string } };

    const quoteRes = await fetch(`${baseUrl}/api/crm/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        leadId: lead.id,
        customerName: 'Delta Systems',
        lines: [{ description: 'ERP Setup', quantity: 1, unitPriceCents: 150_000, taxRateBps: 500 }],
      }),
    });
    assert.equal(quoteRes.status, 201);
    const { quote } = (await quoteRes.json()) as { quote: { id: string } };

    const convertRes = await fetch(`${baseUrl}/api/crm/quotes/${quote.id}/convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: '{}',
    });
    assert.equal(convertRes.status, 200);
    const converted = (await convertRes.json()) as { journalId: string };
    assert.ok(converted.journalId);

    const summaryRes = await fetch(`${baseUrl}/api/crm/summary`, { headers: { Cookie: cookie } });
    assert.equal(summaryRes.status, 200);
    const summary = (await summaryRes.json()) as { counts: { convertedQuotes: number } };
    assert.ok(summary.counts.convertedQuotes >= 1);

    const csvRes = await fetch(`${baseUrl}/api/crm/leads/export`, { headers: { Cookie: cookie } });
    assert.equal(csvRes.status, 200);
    assert.match(await csvRes.text(), /Delta Systems/);
  } finally {
    await app.close();
  }
});
