import type { AccrualEngine } from '../domain/accruals.ts';
import type { DunningEngine } from '../domain/dunning.ts';
import type { FxEngine } from '../domain/fx_engine.ts';
import { buildTaxInvoiceRecord, evaluateItcEligibility } from '../domain/tax_compliance.ts';
import type { LedgerService } from '../ledger.ts';
import type { LedgerStorage } from '../storage.ts';
import type { JournalLineInput } from '../types.ts';
import type { SqliteExtendedRepo } from './sqlite_extended_repo.ts';

export interface SeededDemoContext {
  seeded: boolean;
  accountsByCode: Record<string, string>;
}

/**
 * Seeds a synthetic B2B SaaS accounting dataset (zero real PII) when the
 * database has no accounts yet. Safe to call on every startup.
 */
export function seedDemoDataset(params: {
  storage: LedgerStorage;
  repo: SqliteExtendedRepo;
  ledger: LedgerService;
  fxEngine: FxEngine;
  accrualEngine: AccrualEngine;
  dunningEngine: DunningEngine;
}): SeededDemoContext {
  const existing = params.repo.listAccounts();
  if (existing.length > 0) {
    const map: Record<string, string> = {};
    for (const acc of existing) map[acc.code] = acc.id;
    return { seeded: false, accountsByCode: map };
  }

  const actor = 'seed-controller';
  const create = (
    code: string,
    name: string,
    accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE',
    currency = 'INR',
  ) => params.ledger.createAccount({ code, name, accountType, currency, actorId: actor });

  const bankInr = create('1010', 'Helvetia Operating Bank (INR)', 'ASSET');
  const bankUsd = create('1020', 'Nostro Treasury Account (USD)', 'ASSET', 'USD');
  const arInr = create('1200', 'Accounts Receivable (INR)', 'ASSET');
  const prepaidIns = create('1310', 'Prepaid Cyber Insurance', 'ASSET');
  const inputGst = create('1410', 'Input GST Credit Receivable', 'ASSET');
  const apInr = create('2010', 'Accounts Payable (INR)', 'LIABILITY');
  const outputGst = create('2110', 'Output GST Payable', 'LIABILITY');
  const tdsPayable = create('2120', 'TDS Withholding Payable', 'LIABILITY');
  const deferredRev = create('2210', 'Deferred SaaS Revenue', 'LIABILITY');
  const shareCap = create('3010', 'Share Capital', 'EQUITY');
  const usdEq = create('3020', 'USD Treasury Capital Reserve', 'EQUITY', 'USD');
  const saasRev = create('4010', 'Enterprise SaaS Subscriptions', 'REVENUE');
  const lateFeeRev = create('4090', 'Late Fee & Interest Income', 'REVENUE');
  create('4910', 'Unrealized FX Gain', 'REVENUE');
  const cloudExp = create('5010', 'Cloud Compute & Storage', 'EXPENSE');
  const insuranceExp = create('5120', 'Cyber Insurance Expense', 'EXPENSE');
  create('5910', 'Depreciation & Amortization', 'EXPENSE');
  create('5920', 'Unrealized FX Loss', 'EXPENSE');

  params.ledger.postEntry({
    entryDate: '2026-10-01',
    reference: 'CAP-2026-001',
    description: 'Initial equity capitalization into operating bank',
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-cap-001',
    lines: [
      { accountId: bankInr.id, side: 'DEBIT', amountMinor: 50_000_000 },
      { accountId: shareCap.id, side: 'CREDIT', amountMinor: 50_000_000 },
    ],
  });

  params.fxEngine.recordRate({ baseCurrency: 'USD', quoteCurrency: 'INR', rateMicros: 84_250_000, effectiveDate: '2026-10-01', source: 'RBI_REF', actorId: actor });
  params.fxEngine.recordRate({ baseCurrency: 'EUR', quoteCurrency: 'USD', rateMicros: 1_085_000, effectiveDate: '2026-10-15', source: 'ECB_REF', actorId: actor });
  params.fxEngine.recordRate({ baseCurrency: 'USD', quoteCurrency: 'INR', rateMicros: 84_600_000, effectiveDate: '2026-11-25', source: 'RBI_REF', actorId: actor });

  params.ledger.postEntry({
    entryDate: '2026-10-05',
    reference: 'USD-NOSTRO-01',
    description: 'USD export settlement reserve',
    currency: 'USD',
    createdBy: actor,
    idempotencyKey: 'seed-usd-001',
    lines: [
      { accountId: bankUsd.id, side: 'DEBIT', amountMinor: 2_500_000 },
      { accountId: usdEq.id, side: 'CREDIT', amountMinor: 2_500_000 },
    ],
  });

  const inv1 = buildTaxInvoiceRecord({
    invoiceNumber: 'INV-2026-101',
    direction: 'OUTBOUND',
    counterpartyName: 'Northstar Logistics Pvt Ltd',
    counterpartyGstin: '29AABCN1234K1Z5',
    counterpartyEmail: 'ap@northstar-demo.example',
    supplyType: 'INTRA_STATE',
    currency: 'INR',
    issueDate: '2026-10-10',
    dueDate: '2026-10-25',
    taxInclusive: false,
    reverseCharge: false,
    items: [{ sku: 'SAAS-ENT-YR', description: 'Enterprise Ledger License', quantity: 1, unitPriceMinor: 1_200_000, taxRateBps: 1800, hsnCode: '998314' }],
  });
  inv1.journalEntryId = params.ledger.postEntry({
    entryDate: inv1.issueDate,
    reference: inv1.invoiceNumber,
    description: `B2B SaaS invoice to ${inv1.counterpartyName}`,
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-inv-101',
    lines: [
      { accountId: arInr.id, side: 'DEBIT', amountMinor: inv1.grandTotalMinor },
      { accountId: saasRev.id, side: 'CREDIT', amountMinor: inv1.subtotalTaxableMinor },
      { accountId: outputGst.id, side: 'CREDIT', amountMinor: inv1.totalTaxMinor, taxCode: 'GST18' },
    ],
  }).id;
  params.repo.saveTaxInvoice(inv1, actor);

  params.ledger.postEntry({
    entryDate: '2026-10-24',
    reference: 'UTR-NS-10199',
    description: 'Settlement from Northstar Logistics Pvt Ltd',
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-pay-101',
    lines: [
      { accountId: bankInr.id, side: 'DEBIT', amountMinor: inv1.grandTotalMinor },
      { accountId: arInr.id, side: 'CREDIT', amountMinor: inv1.grandTotalMinor },
    ],
  });
  params.repo.recordInvoicePayment(inv1.id, inv1.grandTotalMinor, actor);

  const inv2 = buildTaxInvoiceRecord({
    invoiceNumber: 'INV-2026-102',
    direction: 'OUTBOUND',
    counterpartyName: 'Vanguard Retail Holdings',
    counterpartyGstin: '27AAACV9087M1Z2',
    counterpartyEmail: 'finance@vanguard-demo.example',
    supplyType: 'INTER_STATE',
    currency: 'INR',
    issueDate: '2026-09-15',
    dueDate: '2026-10-05',
    taxInclusive: false,
    reverseCharge: false,
    items: [{ sku: 'SAAS-PRO-Q4', description: 'Multi-entity Reconciliation Suite', quantity: 2, unitPriceMinor: 450_000, taxRateBps: 1800, hsnCode: '998314' }],
  });
  inv2.journalEntryId = params.ledger.postEntry({
    entryDate: inv2.issueDate,
    reference: inv2.invoiceNumber,
    description: `B2B SaaS invoice to ${inv2.counterpartyName}`,
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-inv-102',
    lines: [
      { accountId: arInr.id, side: 'DEBIT', amountMinor: inv2.grandTotalMinor },
      { accountId: saasRev.id, side: 'CREDIT', amountMinor: inv2.subtotalTaxableMinor },
      { accountId: outputGst.id, side: 'CREDIT', amountMinor: inv2.totalTaxMinor, taxCode: 'IGST18' },
    ],
  }).id;
  params.repo.saveTaxInvoice(inv2, actor);

  const bill1 = buildTaxInvoiceRecord({
    invoiceNumber: 'BILL-AWS-2026-10',
    direction: 'INBOUND',
    counterpartyName: 'CloudScale Infra India Pvt Ltd',
    counterpartyGstin: '27AAACC4412D1Z9',
    supplyType: 'INTER_STATE',
    currency: 'INR',
    issueDate: '2026-10-18',
    dueDate: '2026-11-17',
    taxInclusive: false,
    reverseCharge: false,
    tdsSection: '194J_TECH',
    panProvided: true,
    items: [{ sku: 'INFRA-K8S', description: 'Managed Compute Cluster October', quantity: 1, unitPriceMinor: 3_500_000, taxRateBps: 1800, hsnCode: '998315' }],
  });
  const billLines: JournalLineInput[] = [
    { accountId: cloudExp.id, side: 'DEBIT', amountMinor: bill1.subtotalTaxableMinor },
    { accountId: inputGst.id, side: 'DEBIT', amountMinor: bill1.totalTaxMinor, taxCode: 'ITC18' },
    { accountId: apInr.id, side: 'CREDIT', amountMinor: bill1.payableMinor },
  ];
  if (bill1.tdsWithheldMinor > 0) {
    billLines.push({ accountId: tdsPayable.id, side: 'CREDIT', amountMinor: bill1.tdsWithheldMinor, taxCode: '194J_TECH' });
  }
  bill1.journalEntryId = params.ledger.postEntry({
    entryDate: bill1.issueDate,
    reference: bill1.invoiceNumber,
    description: `Vendor bill from ${bill1.counterpartyName}`,
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-bill-101',
    lines: billLines,
  }).id;
  params.repo.saveTaxInvoice(bill1, actor);
  params.repo.saveItcCredit(evaluateItcEligibility({ invoice: bill1, blockedCategory: 'NONE', gstr2bMatched: true }), actor);

  params.ledger.postEntry({
    entryDate: '2026-10-01',
    reference: 'PREPAY-INS-2026',
    description: 'Annual cyber insurance upfront payment',
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-prepay-ins',
    lines: [
      { accountId: prepaidIns.id, side: 'DEBIT', amountMinor: 1_200_000 },
      { accountId: bankInr.id, side: 'CREDIT', amountMinor: 1_200_000 },
    ],
  });
  params.accrualEngine.createSchedule({
    scheduleType: 'PREPAID_EXPENSE',
    reference: 'SCH-INS-2026',
    description: 'Annual Cyber Insurance Amortization (6M)',
    totalAmountMinor: 1_200_000,
    currency: 'INR',
    startDate: '2026-10-01',
    endDate: '2027-03-31',
    sourceAccountId: prepaidIns.id,
    targetAccountId: insuranceExp.id,
    method: 'STRAIGHT_LINE',
    actorId: actor,
  });

  params.ledger.postEntry({
    entryDate: '2026-10-01',
    reference: 'DEF-ACME-2026',
    description: 'Upfront annual SaaS contract receipt',
    currency: 'INR',
    createdBy: actor,
    idempotencyKey: 'seed-def-rev',
    lines: [
      { accountId: bankInr.id, side: 'DEBIT', amountMinor: 2_400_000 },
      { accountId: deferredRev.id, side: 'CREDIT', amountMinor: 2_400_000 },
    ],
  });
  params.accrualEngine.createSchedule({
    scheduleType: 'DEFERRED_REVENUE',
    reference: 'SCH-SAAS-2026',
    description: 'Enterprise Annual Contract Recognition',
    totalAmountMinor: 2_400_000,
    currency: 'INR',
    startDate: '2026-10-01',
    endDate: '2027-03-31',
    sourceAccountId: deferredRev.id,
    targetAccountId: saasRev.id,
    method: 'DAILY_PRO_RATA',
    actorId: actor,
  });

  params.accrualEngine.runPeriodAccruals('2026-10', actor);
  params.dunningEngine.evaluateAllReceivables({ asOfDate: '2026-11-29', actorId: actor, arAccountId: arInr.id, lateFeeIncomeAccountId: lateFeeRev.id });
  params.storage.insertBankTransaction(
    { id: 'bank-txn-seed-001', bankAccountId: bankInr.id, txnDate: '2026-10-25', amountMinor: inv1.grandTotalMinor, direction: 'INFLOW', rawReference: 'UTR NS 10199 NORTHSTAR', counterparty: 'NORTHSTAR LOGISTICS PVT LTD' },
    '2026-10-26T09:00:00Z',
    actor,
  );

  const map: Record<string, string> = {};
  for (const acc of params.repo.listAccounts()) map[acc.code] = acc.id;
  return { seeded: true, accountsByCode: map };
}
