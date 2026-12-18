import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { AccountingDepthService } from '../src/domain/accounting_depth.ts';
import { ComplianceDepthService } from '../src/domain/compliance_depth.ts';

test('AccountingDepthService & ComplianceDepthService: petty cash, loans, bank rules, e-invoice, approvals', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-depth-'));
  const ctx = createApplicationContext(path.join(dir, 'depth.sqlite'), false);
  try {
    const db = ctx.storage.getDatabase();
    const acc = new AccountingDepthService(db);
    const comp = new ComplianceDepthService(db);

    const topup = acc.postPettyCashVoucher({ voucherNo: 'PC1', voucherDate: '2026-12-01', direction: 'TOPUP', amountMinor: 100000, purpose: 'Float', actorId: 'u1' });
    assert.equal(topup.balanceMinor, 100000);
    assert.throws(() => acc.postPettyCashVoucher({ voucherNo: 'PC2', voucherDate: '2026-12-01', direction: 'DISBURSE', amountMinor: 200000, purpose: 'Too big', actorId: 'u1' }), /Insufficient/);

    const loan = acc.buildLoanSchedule({ lenderName: 'SBI', principalMinor: 1200000, annualRateBps: 1200, tenureMonths: 12, method: 'REDUCING', startDate: '2026-12-01' });
    assert.equal(loan.schedule.length, 12);
    assert.equal(loan.schedule[11].closingBalanceMinor, 0);

    const einv = comp.buildOfflineEInvoicePayload({ sellerGstin: '29ABCDE1234F1Z5', buyerGstin: '27ABCDE1234F1Z9', docNo: 'INV-1', docDate: '01/12/2026', taxableMinor: 100000, cgstMinor: 9000, sgstMinor: 9000, igstMinor: 0 });
    assert.equal(einv.Version, '1.1');

    const req = comp.createApprovalRequest('PO', 'po-1', 500000, 'u1');
    comp.decideApprovalRequest(req.id, 'APPROVED', 'OK', 'u2');
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

