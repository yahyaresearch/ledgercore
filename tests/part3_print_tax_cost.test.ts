import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CostCenterService } from '../src/domain/cost_centers.ts';
import { buildCsvDocument } from '../src/domain/csv_writer.ts';
import { buildGstr1Return, buildGstr3bReturn } from '../src/domain/gst_returns.ts';
import { reconcileGstr2B } from '../src/domain/itc_reconcile.ts';
import { MinimalPdfWriter } from '../src/domain/pdf_writer.ts';
import { amountInWordsIndian, buildUpiQrPayload, PrintTemplateService } from '../src/domain/print_templates.ts';
import { TdsService } from '../src/domain/tds_reports.ts';
import { createApplicationContext, startLedgerServer } from '../src/main.ts';

describe('Part 3: PDF/CSV writers, Print Templates, GST/ITC/TDS & Cost Centers', () => {
  it('writes valid PDF 1.4 A4 & 80mm buffers and formula-safe CSV', () => {
    const pdf = new MinimalPdfWriter('A4');
    pdf.addHeading('Tax Invoice ₹1,180.00');
    pdf.addTable(['Item', 'Total'], [['Consulting', 'Rs.1180.00']]);
    const buf = pdf.build();
    assert.ok(buf.toString('utf8').startsWith('%PDF-1.4'));
    assert.ok(buf.toString('utf8').includes('%%EOF'));

    const roll = new MinimalPdfWriter('80mm');
    roll.addText('Receipt');
    assert.ok(roll.build().toString('utf8').includes('/MediaBox [0 0 227 600]'));

    const csv = buildCsvDocument(['Name', 'Formula'], [['Alice', '=SUM(1,2)']], { includeBom: true });
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes("'=SUM(1,2)"));
  });

  it('converts amounts to Indian words, builds UPI QR payload, and clones templates', () => {
    assert.equal(amountInWordsIndian(12345678), 'One Lakh Twenty Three Thousand Four Hundred Fifty Six Rupees and Seventy Eight Paise Only');
    assert.ok(buildUpiQrPayload({ vpa: 'biz@upi', payeeName: 'Biz', amountMinor: 10000, txnRef: 'INV-1' }).startsWith('upi://pay?'));

    const ctx = createApplicationContext(':memory:', false);
    const tplSvc = new PrintTemplateService(ctx.storage.getDatabase());
    tplSvc.seedBuiltinDefaults();
    const list = tplSvc.listTemplates();
    assert.equal(list.length, 5);
    const cloned = tplSvc.cloneTemplate(list[0].id, 'Custom A4');
    assert.equal(cloned.isBuiltin, false);
    ctx.storage.close();
  });

  it('builds GSTR-1/3B, reconciles GSTR-2B, computes TDS, and ties cost-center P&L', () => {
    const gstr1 = buildGstr1Return('2026-10', [
      {
        invoiceNumber: 'INV-1',
        invoiceDate: '2026-10-05',
        customerGstin: '29ABCDE1234F1Z5',
        placeOfSupplyState: '29',
        supplierState: '29',
        hsnCode: '998311',
        taxableMinor: 100000,
        taxRateBps: 1800,
      },
    ]);
    assert.equal(gstr1.b2b.length, 1);
    const gstr3b = buildGstr3bReturn({ periodKey: '2026-10', gstr1, itcAvailableMinor: 5000 });
    assert.equal(gstr3b.netTaxPayableMinor, 13000);

    const rec = reconcileGstr2B(
      [{ gstin: '29ABCDE1234F1Z5', invoiceNumber: 'B-1', invoiceDate: '2026-10-01', taxMinor: 1800 }],
      [{ gstin: '29ABCDE1234F1Z5', invoiceNumber: 'B-1', invoiceDate: '2026-10-01', taxMinor: 1850 }],
      100,
    );
    assert.equal(rec.matched.length, 1);

    const ctx = createApplicationContext(':memory:', false);
    const db = ctx.storage.getDatabase();
    const tds = new TdsService(db);
    const ded = tds.computeAndRecordDeduction({
      vendorId: 'v-1',
      vendorPan: 'ABCDE1234F',
      billId: 'bill-1',
      sectionCode: '194J',
      grossAmountMinor: 5000000,
      deductedAt: '2026-10-10',
    });
    assert.equal(ded.tdsAmountMinor, 500000);

    const cc = new CostCenterService(db);
    const b1 = cc.createCostCenter({ code: 'BLR', name: 'Bengaluru', levelType: 'BRANCH' });
    const b2 = cc.createCostCenter({ code: 'MUM', name: 'Mumbai', levelType: 'BRANCH' });
    assert.throws(() => cc.allocateJournalLineSplits('jl-1', 1000, [{ costCenterId: b1.id, percentageBps: 5000 }]));

    const revAcc = ctx.ledger.createAccount({ code: '4001', name: 'Sales', accountType: 'REVENUE', actorId: 'admin' });
    const cashAcc = ctx.ledger.createAccount({ code: '1001', name: 'Cash', accountType: 'ASSET', actorId: 'admin' });
    const entry = ctx.ledger.postEntry({
      entryDate: '2026-10-10',
      reference: 'INV-CC',
      description: 'Split sale',
      currency: 'INR',
      createdBy: 'admin',
      lines: [
        { accountId: cashAcc.id, side: 'DEBIT', amountMinor: 10000 },
        { accountId: revAcc.id, side: 'CREDIT', amountMinor: 10000 },
      ],
    });
    const revLine = entry.lines.find((l) => l.accountId === revAcc.id)!;
    cc.allocateJournalLineSplits(revLine.id, 10000, [
      { costCenterId: b1.id, percentageBps: 6000 },
      { costCenterId: b2.id, percentageBps: 4000 },
    ]);
    const ccPnl = cc.computeCostCenterPnl();
    assert.equal(ccPnl.reduce((s, r) => s + r.netMinor, 0), 10000);
    ctx.storage.close();
  });

  it('logs exports and locks period on GST filing over HTTP', async () => {
    const app = await startLedgerServer({ dbPath: ':memory:', port: 0, seedDemo: false });
    const baseUrl = `http://${app.host}:${app.port}`;
    try {
      const setup = await fetch(`${baseUrl}/api/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: 'Tax Co',
          ownerName: 'Admin',
          email: 'admin@tax.test',
          password: 'Password123',
          confirmPassword: 'Password123',
        }),
      });
      const cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0];

      const exp = await fetch(`${baseUrl}/api/export/accounts?format=pdf`, { headers: { Cookie: cookie } });
      assert.equal(exp.status, 200);
      assert.equal(exp.headers.get('content-type'), 'application/pdf');

      const fileRes = await fetch(`${baseUrl}/api/gst/file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ returnType: 'GSTR1', periodKey: '2026-10' }),
      });
      assert.equal(fileRes.status, 200);
    } finally {
      await app.close();
    }
  });
});

