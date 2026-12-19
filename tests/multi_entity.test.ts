import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { MultiEntityService } from '../src/domain/multi_entity.ts';

function withTempEntity(fn: (svc: MultiEntityService) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-ent-'));
  const ctx = createApplicationContext(path.join(dir, 'ent.sqlite'), false);
  try {
    fn(new MultiEntityService(ctx.storage.getDatabase()));
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 createEntity validates code, name, and GSTIN', () => {
  withTempEntity((svc) => {
    assert.throws(() => svc.createEntity('', 'Empty Code'));
    assert.throws(() => svc.createEntity('A1', 'Bad GSTIN', 'INVALIDGST'));
  });
});

test('02 createEntity stores default settings and numbering', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('HQ', 'Headquarters Pvt Ltd', '29ABCDE1234F1Z5', 'INR');
    const ent = svc.getEntity(id);
    assert.equal(ent?.code, 'HQ');
    assert.equal(ent?.settings.invoicePrefix, 'HQ-INV-');
    assert.equal(ent?.settings.nextInvoiceSeq, 1);
  });
});

test('03 nextDocumentNumber increments invoice and PO sequences independently', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('BLR', 'Bengaluru Unit');
    assert.equal(svc.nextDocumentNumber(id, 'INVOICE'), 'BLR-INV-0001');
    assert.equal(svc.nextDocumentNumber(id, 'INVOICE'), 'BLR-INV-0002');
    assert.equal(svc.nextDocumentNumber(id, 'PO'), 'BLR-PO-0001');
  });
});

test('04 updateEntity updates name, currency, and minorityInterestBps', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('SUB', 'Sub Co', '', 'INR');
    const upd = svc.updateEntity(id, { name: 'Subsidiary Ltd', settings: { minorityInterestBps: 2000 } });
    assert.equal(upd.name, 'Subsidiary Ltd');
    assert.equal(upd.settings.minorityInterestBps, 2000);
  });
});

test('05 deactivate entity excludes it from consolidated report', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('OLD', 'Dormant Entity');
    svc.updateEntity(id, { isActive: false });
    assert.equal(svc.buildConsolidatedReport().entityCount, 0);
  });
});

test('06 grantEntityAccess and listUserEntities associate users with roles', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'Entity One');
    svc.grantEntityAccess('u1', id, 'ACCOUNTANT');
    const list = svc.listUserEntities('u1');
    assert.equal(list.length, 1);
    assert.equal(list[0].role, 'ACCOUNTANT');
  });
});

test('07 revokeEntityAccess removes access cleanly', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'Entity One');
    svc.grantEntityAccess('u1', id, 'VIEWER');
    svc.revokeEntityAccess('u1', id);
    assert.equal(svc.listUserEntities('u1').length, 0);
  });
});

test('08 switchSessionEntity succeeds for authorized user and persists active entity', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'Entity One');
    svc.grantEntityAccess('u1', id, 'ADMIN');
    const switched = svc.switchSessionEntity('sess-1', 'u1', id);
    assert.equal(switched.id, id);
    assert.equal(svc.getSessionEntity('sess-1')?.id, id);
  });
});

test('09 switchSessionEntity blocks unauthorized user', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'Entity One');
    assert.throws(() => svc.switchSessionEntity('sess-2', 'u2', id), /does not have access/);
  });
});

test('10 switchSessionEntity blocks switching to inactive entity', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'Entity One');
    svc.grantEntityAccess('u1', id, 'ADMIN');
    svc.updateEntity(id, { isActive: false });
    assert.throws(() => svc.switchSessionEntity('sess-3', 'u1', id), /inactive/);
  });
});

test('11 postInterCompanyTransfer requires distinct entities and positive amount', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    assert.throws(() =>
      svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: e1, transferDate: '2026-12-01', reference: 'IC1', amountMinor: 1000, currency: 'INR', transferPricingNote: 'Cost+5%', kind: 'INVOICE', actorId: 'u1' }),
    );
    assert.throws(() =>
      svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: 'other', transferDate: '2026-12-01', reference: 'IC1', amountMinor: 0, currency: 'INR', transferPricingNote: 'Note', kind: 'INVOICE', actorId: 'u1' }),
    );
  });
});

test('12 postInterCompanyTransfer requires non-empty transferPricingNote', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    const e2 = svc.createEntity('E2', 'Two').id;
    assert.throws(
      () => svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: e2, transferDate: '2026-12-01', reference: 'IC1', amountMinor: 1000, currency: 'INR', transferPricingNote: '   ', kind: 'INVOICE', actorId: 'u1' }),
      /Transfer pricing note/,
    );
  });
});

test('13 postInterCompanyTransfer creates mirrored entries across both entities', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('HQ', 'HQ Co').id;
    const e2 = svc.createEntity('SUB', 'Sub Co').id;
    const out = svc.postInterCompanyTransfer({
      fromEntityId: e1,
      toEntityId: e2,
      transferDate: '2026-12-01',
      reference: 'IC-100',
      amountMinor: 250_000,
      currency: 'INR',
      transferPricingNote: 'Arm-length management fee @ cost+10%',
      kind: 'MANAGEMENT_FEE',
      actorId: 'u1',
    });
    assert.equal(out.mirroredEntries.length, 2);
    const report = svc.buildConsolidatedReport();
    const icRev = report.trialBalance.find((r) => r.accountCode === '4990');
    const icExp = report.trialBalance.find((r) => r.accountCode === '5990');
    assert.equal(icRev?.rawCreditMinor, 250_000);
    assert.equal(icExp?.rawDebitMinor, 250_000);
  });
});

test('14 consolidation elimination rules cancel matching inter-company balances', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('HQ', 'HQ').id;
    const e2 = svc.createEntity('SUB', 'SUB').id;
    svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: e2, transferDate: '2026-12-01', reference: 'IC-1', amountMinor: 100_000, currency: 'INR', transferPricingNote: 'Cost+5%', kind: 'INVOICE', actorId: 'u1' });
    svc.addEliminationRule({ name: 'Eliminate IC P&L', debitAccountCode: '4990', creditAccountCode: '5990', description: 'Cancel IC revenue vs expense' });
    svc.addEliminationRule({ name: 'Eliminate IC BS', debitAccountCode: '2390', creditAccountCode: '1390', description: 'Cancel IC payable vs receivable' });

    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.totalRevenueMinor, 0);
    assert.equal(rep.totalExpenseMinor, 0);
    assert.equal(rep.consolidatedNetProfitMinor, 0);
  });
});

test('15 minorityInterestBps allocates share of subsidiary profit to minority interest', () => {
  withTempEntity((svc) => {
    const sub = svc.createEntity('SUB', 'Sub Ltd', '', 'INR', { minorityInterestBps: 2500 }).id;
    svc.setEntityAccountBalance({ entityId: sub, accountCode: '4010', accountName: 'Sales', accountType: 'REVENUE', debitMinor: 0, creditMinor: 400_000 });
    svc.setEntityAccountBalance({ entityId: sub, accountCode: '5010', accountName: 'Expense', accountType: 'EXPENSE', debitMinor: 100_000, creditMinor: 0 });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.consolidatedNetProfitMinor, 300_000);
    assert.equal(rep.minorityInterestShareMinor, 75_000);
    assert.equal(rep.parentNetProfitMinor, 225_000);
  });
});

test('16 translateMinorAmount applies FX rate micros with banker rounding', () => {
  withTempEntity((svc) => {
    // 1 USD = 85.50 INR -> 85_500_000 micros
    assert.equal(svc.translateMinorAmount(10_000, 85_500_000), 855_000);
  });
});

test('17 consolidated report translates P&L at averageRateMicros and BS at closingRateMicros', () => {
  withTempEntity((svc) => {
    const us = svc.createEntity('US', 'US Sub', '', 'USD', { averageRateMicros: 80_000_000, closingRateMicros: 85_000_000 }).id;
    svc.setEntityAccountBalance({ entityId: us, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 10_000, creditMinor: 0 });
    svc.setEntityAccountBalance({ entityId: us, accountCode: '4010', accountName: 'Revenue', accountType: 'REVENUE', debitMinor: 0, creditMinor: 10_000 });
    const rep = svc.buildConsolidatedReport('INR');
    assert.equal(rep.totalAssetsMinor, 850_000);
    assert.equal(rep.totalRevenueMinor, 800_000);
    assert.equal(rep.ctaTranslationMinor, 50_000);
  });
});

test('18 consolidated trial balance remains ordered by accountCode', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '4010', accountName: 'Sales', accountType: 'REVENUE', debitMinor: 0, creditMinor: 50_000 });
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 50_000, creditMinor: 0 });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.trialBalance[0].accountCode, '1010');
    assert.equal(rep.trialBalance[1].accountCode, '4010');
  });
});

test('19 listEntities returns all entities sorted by code', () => {
  withTempEntity((svc) => {
    svc.createEntity('Z9', 'Zulu');
    svc.createEntity('A1', 'Alpha');
    const list = svc.listEntities();
    assert.deepEqual(list.map((e) => e.code), ['A1', 'Z9']);
  });
});

test('20 getEntity returns null for unknown id', () => {
  withTempEntity((svc) => {
    assert.equal(svc.getEntity('unknown'), null);
  });
});

test('21 nextDocumentNumber throws for unknown entity', () => {
  withTempEntity((svc) => {
    assert.throws(() => svc.nextDocumentNumber('missing', 'INVOICE'), /not found/);
  });
});

test('22 setEntityAccountBalance upserts balance cleanly', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 100, creditMinor: 0 });
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 500, creditMinor: 0 });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.totalAssetsMinor, 500);
  });
});

test('23 getConsolidatedSummary reflects created entities', () => {
  withTempEntity((svc) => {
    svc.createEntity('C1', 'Company 1');
    const s = svc.getConsolidatedSummary();
    assert.equal(s.entityCount, 1);
  });
});

test('24 duplicate entity code is rejected', () => {
  withTempEntity((svc) => {
    svc.createEntity('DUP', 'First');
    assert.throws(() => svc.createEntity('DUP', 'Second'));
  });
});

test('25 consolidated BS sums liabilities and equity correctly', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 300_000, creditMinor: 0 });
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '2010', accountName: 'AP', accountType: 'LIABILITY', debitMinor: 0, creditMinor: 100_000 });
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '3010', accountName: 'Capital', accountType: 'EQUITY', debitMinor: 0, creditMinor: 200_000 });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.totalAssetsMinor, rep.totalLiabilitiesMinor + rep.totalEquityMinor);
  });
});

test('26 multiple entities accumulate into single consolidated account line', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    const e2 = svc.createEntity('E2', 'Two').id;
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 100_000, creditMinor: 0 });
    svc.setEntityAccountBalance({ entityId: e2, accountCode: '1010', accountName: 'Cash', accountType: 'ASSET', debitMinor: 250_000, creditMinor: 0 });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.totalAssetsMinor, 350_000);
  });
});

test('27 elimination rule handles partial overlap without over-eliminating', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    const e2 = svc.createEntity('E2', 'Two').id;
    svc.setEntityAccountBalance({ entityId: e1, accountCode: '4990', accountName: 'IC Rev', accountType: 'REVENUE', debitMinor: 0, creditMinor: 120_000 });
    svc.setEntityAccountBalance({ entityId: e2, accountCode: '5990', accountName: 'IC Exp', accountType: 'EXPENSE', debitMinor: 80_000, creditMinor: 0 });
    svc.addEliminationRule({ name: 'Partial IC', debitAccountCode: '4990', creditAccountCode: '5990', description: 'Eliminate lower overlap' });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.totalRevenueMinor, 40_000);
    assert.equal(rep.totalExpenseMinor, 0);
  });
});

test('28 updateEntity grants updating fiscalStartMonth & invoicePrefix', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('M1', 'Main');
    const updated = svc.updateEntity(id, { settings: { fiscalStartMonth: 1, invoicePrefix: 'US-' } });
    assert.equal(updated.settings.fiscalStartMonth, 1);
    assert.equal(updated.settings.invoicePrefix, 'US-');
  });
});

test('29 grantEntityAccess updates role when granted twice', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('E1', 'One');
    svc.grantEntityAccess('u1', id, 'VIEWER');
    svc.grantEntityAccess('u1', id, 'ADMIN');
    assert.equal(svc.listUserEntities('u1')[0].role, 'ADMIN');
  });
});

test('30 getSessionEntity returns null when session has not switched', () => {
  withTempEntity((svc) => {
    assert.equal(svc.getSessionEntity('unknown-sess'), null);
  });
});

test('31 postInterCompanyTransfer handles multiple transfers cumulatively', () => {
  withTempEntity((svc) => {
    const e1 = svc.createEntity('E1', 'One').id;
    const e2 = svc.createEntity('E2', 'Two').id;
    svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: e2, transferDate: '2026-12-01', reference: 'T1', amountMinor: 50_000, currency: 'INR', transferPricingNote: 'TP1', kind: 'FUND_TRANSFER', actorId: 'u1' });
    svc.postInterCompanyTransfer({ fromEntityId: e1, toEntityId: e2, transferDate: '2026-12-02', reference: 'T2', amountMinor: 30_000, currency: 'INR', transferPricingNote: 'TP2', kind: 'FUND_TRANSFER', actorId: 'u1' });
    const rep = svc.buildConsolidatedReport();
    assert.equal(rep.trialBalance.find((r) => r.accountCode === '1390')?.rawDebitMinor, 80_000);
  });
});

test('32 valid GSTIN accepted on createEntity', () => {
  withTempEntity((svc) => {
    const { id } = svc.createEntity('KA1', 'Karnataka Branch', '29ABCDE1234F1Z5');
    assert.equal(svc.getEntity(id)?.gstin, '29ABCDE1234F1Z5');
  });
});

test('33 listEliminationRules returns active rules', () => {
  withTempEntity((svc) => {
    svc.addEliminationRule({ name: 'R1', debitAccountCode: '4990', creditAccountCode: '5990', description: 'IC' });
    assert.equal(svc.listEliminationRules().length, 1);
  });
});

test('34 grantEntityAccess throws for missing entity', () => {
  withTempEntity((svc) => {
    assert.throws(() => svc.grantEntityAccess('u1', 'missing', 'ADMIN'), /not found/);
  });
});

test('35 updateEntity throws for missing entity', () => {
  withTempEntity((svc) => {
    assert.throws(() => svc.updateEntity('missing', { name: 'X' }), /not found/);
  });
});

