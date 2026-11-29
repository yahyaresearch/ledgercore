import assert from 'node:assert/strict';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { SqliteExtendedRepo } from '../src/adapters/sqlite_extended_repo.ts';
import { AccrualEngine, buildAccrualAllocations } from '../src/domain/accruals.ts';
import { AuditVerifier } from '../src/domain/audit_verifier.ts';
import {
  classifyAgingBucket,
  computeCompoundLateFeeMinor,
  DunningEngine,
} from '../src/domain/dunning.ts';
import {
  computeRealizedFxGainLoss,
  convertMinorUnits,
  decimalRateToMicros,
  FxEngine,
} from '../src/domain/fx_engine.ts';
import { FinancialStatementsEngine } from '../src/domain/statements.ts';
import {
  aggregateHsnSummary,
  buildTaxInvoiceRecord,
  calculateTdsWithholding,
  computeTaxNoteAdjustment,
  evaluateItcEligibility,
} from '../src/domain/tax_compliance.ts';
import { LedgerService } from '../src/ledger.ts';
import { LedgerStorage } from '../src/storage.ts';
import { calculateInvoiceTaxes } from '../src/tax.ts';

const MIGRATION_001 = join(import.meta.dirname, '..', 'migrations', '001_init.sql');
const MIGRATION_002 = join(import.meta.dirname, '..', 'migrations', '002_fx_dunning.sql');

describe('ledgercore extended ERP domain engines', () => {
  let storage: LedgerStorage;
  let repo: SqliteExtendedRepo;
  let ledger: LedgerService;
  let fxEngine: FxEngine;
  let accrualEngine: AccrualEngine;
  let dunningEngine: DunningEngine;
  let statements: FinancialStatementsEngine;
  let auditVerifier: AuditVerifier;

  beforeEach(() => {
    storage = new LedgerStorage(':memory:');
    storage.runMigration(MIGRATION_001);
    storage.runMigration(MIGRATION_002);
    repo = new SqliteExtendedRepo(storage);
    ledger = new LedgerService(storage);
    fxEngine = new FxEngine(repo, ledger);
    accrualEngine = new AccrualEngine(repo, ledger);
    dunningEngine = new DunningEngine(repo, ledger);
    statements = new FinancialStatementsEngine(repo);
    auditVerifier = new AuditVerifier(repo);
  });

  afterEach(() => {
    storage.close();
  });

  it('resolves direct, inverse, and triangulated FX rates and posts unrealized revaluation', () => {
    fxEngine.recordRate({
      baseCurrency: 'USD',
      quoteCurrency: 'INR',
      rateMicros: decimalRateToMicros(84.5),
      effectiveDate: '2026-10-01',
      actorId: 'treasury',
    });
    fxEngine.recordRate({
      baseCurrency: 'EUR',
      quoteCurrency: 'USD',
      rateMicros: decimalRateToMicros(1.1),
      effectiveDate: '2026-10-01',
      actorId: 'treasury',
    });

    const direct = fxEngine.resolveRate('USD', 'INR', '2026-10-15');
    assert.equal(direct.triangulated, false);
    assert.equal(direct.rateMicros, 84_500_000);

    const triangulated = fxEngine.resolveRate('EUR', 'INR', '2026-10-15');
    assert.equal(triangulated.triangulated, true);
    assert.deepEqual(triangulated.path, ['EUR', 'USD', 'INR']);
    assert.equal(convertMinorUnits(10_000, triangulated.rateMicros), 929_500);

    const realized = computeRealizedFxGainLoss({
      foreignAmountMinor: 100_000,
      bookingRateMicros: 84_000_000,
      settlementRateMicros: 85_250_000,
      positionSide: 'ASSET_RECEIVABLE',
    });
    assert.equal(realized.realizedGainLossMinor, 125_000);

    const usdCash = ledger.createAccount({ code: '1020', name: 'USD Bank', accountType: 'ASSET', currency: 'USD', actorId: 'cfo' });
    const usdEq = ledger.createAccount({ code: '3020', name: 'USD Equity', accountType: 'EQUITY', currency: 'USD', actorId: 'cfo' });
    const inrReval = ledger.createAccount({ code: '1090', name: 'FX Reval Asset', accountType: 'ASSET', currency: 'INR', actorId: 'cfo' });
    const fxGain = ledger.createAccount({ code: '4910', name: 'FX Gain', accountType: 'REVENUE', currency: 'INR', actorId: 'cfo' });
    const fxLoss = ledger.createAccount({ code: '5920', name: 'FX Loss', accountType: 'EXPENSE', currency: 'INR', actorId: 'cfo' });

    ledger.postEntry({
      entryDate: '2026-10-02',
      reference: 'USD-OPEN',
      description: 'USD opening',
      currency: 'USD',
      createdBy: 'cfo',
      lines: [
        { accountId: usdCash.id, side: 'DEBIT', amountMinor: 100_000 },
        { accountId: usdEq.id, side: 'CREDIT', amountMinor: 100_000 },
      ],
    });

    const reval = fxEngine.revalueMonetaryAccounts({
      asOfDate: '2026-10-31',
      functionalCurrency: 'INR',
      fxRevaluationAssetAccountId: inrReval.id,
      fxGainAccountId: fxGain.id,
      fxLossAccountId: fxLoss.id,
      bookedRatesByAccountId: { [usdCash.id]: 84_000_000 },
      actorId: 'treasury',
    });

    assert.equal(reval.netUnrealizedGainLossMinor, 50_000);
    assert.ok(reval.journalEntryId);
    assert.equal(ledger.getAccountBalance(fxGain.id).netBalanceMinor, 50_000);
  });

  it('builds exact-sum straight-line and pro-rata accrual schedules and runs periods safely', () => {
    const straight = buildAccrualAllocations(100_000, '2026-10-01', '2026-12-31', 'STRAIGHT_LINE');
    assert.equal(straight.length, 3);
    assert.equal(straight.reduce((s, p) => s + p.amountMinor, 0), 100_000);

    const proRata = buildAccrualAllocations(100_000, '2026-10-16', '2026-11-30', 'DAILY_PRO_RATA');
    assert.equal(proRata.length, 2);
    assert.equal(proRata.reduce((s, p) => s + p.amountMinor, 0), 100_000);
    assert.ok(proRata[1].amountMinor > proRata[0].amountMinor);

    const prepaid = ledger.createAccount({ code: '1310', name: 'Prepaid Software', accountType: 'ASSET', actorId: 'cfo' });
    const expense = ledger.createAccount({ code: '5020', name: 'Software Expense', accountType: 'EXPENSE', actorId: 'cfo' });

    const schedule = accrualEngine.createSchedule({
      scheduleType: 'PREPAID_EXPENSE',
      reference: 'SCH-SW-01',
      description: 'Annual IDE licenses',
      totalAmountMinor: 90_000,
      currency: 'INR',
      startDate: '2026-10-01',
      endDate: '2026-12-31',
      sourceAccountId: prepaid.id,
      targetAccountId: expense.id,
      method: 'STRAIGHT_LINE',
      actorId: 'acct-1',
    });

    assert.equal(schedule.periods.length, 3);

    const octRun = accrualEngine.runPeriodAccruals('2026-10', 'acct-1');
    assert.equal(octRun.postedCount, 1);
    assert.equal(ledger.getAccountBalance(expense.id).netBalanceMinor, 30_000);

    // Lock November and verify runner skips without crashing
    storage.lockFiscalPeriod('2026-11', 'cfo', '2026-12-01T00:00:00Z');
    const novRun = accrualEngine.runPeriodAccruals('2026-11', 'acct-1');
    assert.equal(novRun.postedCount, 0);
    assert.equal(novRun.skippedCount, 1);
  });

  it('evaluates ITC eligibility, TDS slabs with 206AA, credit/debit notes, and HSN summaries', () => {
    const items = [
      {
        sku: 'CONSULT-01',
        description: 'Architecture Advisory',
        quantity: 1,
        unitPriceMinor: 5_000_000,
        taxRateBps: 1800,
        hsnCode: '998313',
      },
    ];
    const bill = buildTaxInvoiceRecord({
      invoiceNumber: 'BILL-001',
      direction: 'INBOUND',
      counterpartyName: 'Apex Advisory LLP',
      counterpartyGstin: '27AAACA1111B1Z8',
      supplyType: 'INTER_STATE',
      currency: 'INR',
      issueDate: '2026-10-12',
      dueDate: '2026-11-11',
      taxInclusive: false,
      reverseCharge: false,
      tdsSection: '194J_PROF',
      panProvided: false, // triggers 20% Section 206AA
      items,
    });

    assert.equal(bill.tdsRateBps, 2000);
    assert.equal(bill.tdsWithheldMinor, 1_000_000);
    assert.equal(bill.payableMinor, bill.grandTotalMinor - 1_000_000);

    const eligibleItc = evaluateItcEligibility({
      invoice: bill,
      blockedCategory: 'NONE',
      gstr2bMatched: true,
    });
    assert.equal(eligibleItc.eligibilityStatus, 'ELIGIBLE');
    assert.equal(eligibleItc.totalItcMinor, 900_000);

    const blockedItc = evaluateItcEligibility({
      invoice: bill,
      blockedCategory: 'FOOD_BEVERAGE',
      gstr2bMatched: true,
    });
    assert.equal(blockedItc.eligibilityStatus, 'INELIGIBLE_BLOCKED');
    assert.equal(blockedItc.totalItcMinor, 0);

    const tdsNormal = calculateTdsWithholding({
      section: '194C_IND',
      taxableBaseMinor: 2_000_000, // below 30,000 threshold
      grossTotalMinor: 2_360_000,
      panProvided: true,
    });
    assert.equal(tdsNormal.withheldMinor, 0);

    const creditNote = computeTaxNoteAdjustment({
      noteType: 'CREDIT_NOTE',
      originalInvoice: bill,
      adjustmentTaxableMinor: 1_000_000,
      taxRateBps: 1800,
    });
    assert.equal(creditNote.taxableDeltaMinor, -1_000_000);
    assert.equal(creditNote.igstDeltaMinor, -180_000);

    const computed = calculateInvoiceTaxes({
      currency: 'INR',
      supplyType: 'INTER_STATE',
      taxInclusive: false,
      reverseCharge: false,
      items,
    });
    const hsn = aggregateHsnSummary([{ items, computed }]);
    assert.equal(hsn.length, 1);
    assert.equal(hsn[0].hsnCode, '998313');
    assert.equal(hsn[0].totalTaxMinor, 900_000);
  });

  it('escalates AR dunning stages, accrues compound late fees, and settles invoices', () => {
    const ar = ledger.createAccount({ code: '1200', name: 'Accounts Receivable', accountType: 'ASSET', actorId: 'cfo' });
    const lateRev = ledger.createAccount({ code: '4090', name: 'Late Fee Income', accountType: 'REVENUE', actorId: 'cfo' });

    assert.equal(classifyAgingBucket(0), 'CURRENT');
    assert.equal(classifyAgingBucket(18), '0-30');
    assert.equal(classifyAgingBucket(45), '31-60');
    assert.equal(classifyAgingBucket(75), '61-90');
    assert.equal(classifyAgingBucket(95), '90+');

    const fee = computeCompoundLateFeeMinor({
      principalMinor: 1_000_000,
      daysPastDue: 65,
      annualRateBps: 1800,
      graceDays: 5,
    });
    assert.ok(fee > 30_000);

    const inv = buildTaxInvoiceRecord({
      invoiceNumber: 'INV-AR-55',
      direction: 'OUTBOUND',
      counterpartyName: 'Delta Corp',
      counterpartyEmail: 'billing@delta.example',
      supplyType: 'INTRA_STATE',
      currency: 'INR',
      issueDate: '2026-09-01',
      dueDate: '2026-09-15',
      taxInclusive: false,
      reverseCharge: false,
      items: [
        {
          sku: 'SUB-01',
          description: 'Subscription',
          quantity: 1,
          unitPriceMinor: 500_000,
          taxRateBps: 1800,
          hsnCode: '998314',
        },
      ],
    });
    repo.saveTaxInvoice(inv, 'ar-bot');

    const step1 = dunningEngine.evaluateInvoice({
      invoice: inv,
      asOfDate: '2026-09-25',
      actorId: 'ar-bot',
      arAccountId: ar.id,
      lateFeeIncomeAccountId: lateRev.id,
    });
    assert.equal(step1.stage, 'REMINDER_1');

    const step2 = dunningEngine.evaluateInvoice({
      invoice: inv,
      asOfDate: '2026-10-10',
      actorId: 'ar-bot',
      arAccountId: ar.id,
      lateFeeIncomeAccountId: lateRev.id,
    });
    assert.equal(step2.stage, 'REMINDER_2');

    const step3 = dunningEngine.evaluateInvoice({
      invoice: inv,
      asOfDate: '2026-11-25',
      actorId: 'ar-bot',
      arAccountId: ar.id,
      lateFeeIncomeAccountId: lateRev.id,
    });
    assert.equal(step3.stage, 'COLLECTIONS');
    assert.equal(step3.agingBucket, '61-90');
    assert.ok(step3.lateFeeMinor > 0);

    const settled = dunningEngine.settleInvoice({
      invoiceId: inv.id,
      paymentAmountMinor: inv.payableMinor,
      settlementDate: '2026-11-26',
      actorId: 'ar-bot',
    });
    assert.equal(settled.invoice.status, 'PAID');
    assert.equal(settled.dunningCase.stage, 'SETTLED');
  });

  it('maintains Balance Sheet Assets === Liabilities + Equity and verifies audit hash chain tampering', () => {
    const bank = ledger.createAccount({ code: '1010', name: 'Bank', accountType: 'ASSET', actorId: 'cfo' });
    const ar = ledger.createAccount({ code: '1200', name: 'AR', accountType: 'ASSET', actorId: 'cfo' });
    const ap = ledger.createAccount({ code: '2010', name: 'AP', accountType: 'LIABILITY', actorId: 'cfo' });
    const eq = ledger.createAccount({ code: '3010', name: 'Equity', accountType: 'EQUITY', actorId: 'cfo' });
    const rev = ledger.createAccount({ code: '4010', name: 'Revenue', accountType: 'REVENUE', actorId: 'cfo' });
    const exp = ledger.createAccount({ code: '5010', name: 'Expense', accountType: 'EXPENSE', actorId: 'cfo' });

    ledger.postEntry({
      entryDate: '2026-10-01',
      reference: 'EQ-1',
      description: 'Capital',
      currency: 'INR',
      createdBy: 'cfo',
      lines: [
        { accountId: bank.id, side: 'DEBIT', amountMinor: 1_000_000 },
        { accountId: eq.id, side: 'CREDIT', amountMinor: 1_000_000 },
      ],
    });
    ledger.postEntry({
      entryDate: '2026-10-10',
      reference: 'SALE-1',
      description: 'Sale on credit',
      currency: 'INR',
      createdBy: 'cfo',
      lines: [
        { accountId: ar.id, side: 'DEBIT', amountMinor: 400_000 },
        { accountId: rev.id, side: 'CREDIT', amountMinor: 400_000 },
      ],
    });
    ledger.postEntry({
      entryDate: '2026-10-15',
      reference: 'EXP-1',
      description: 'Cloud bill',
      currency: 'INR',
      createdBy: 'cfo',
      lines: [
        { accountId: exp.id, side: 'DEBIT', amountMinor: 150_000 },
        { accountId: ap.id, side: 'CREDIT', amountMinor: 150_000 },
      ],
    });

    const pnl = statements.getProfitAndLoss({ currency: 'INR' });
    assert.equal(pnl.netIncomeMinor, 250_000);

    const bs = statements.getBalanceSheet({ currency: 'INR' });
    assert.equal(bs.isBalanced, true);
    assert.equal(bs.totalAssetsMinor, 1_400_000);
    assert.equal(bs.liabilitiesPlusEquityMinor, 1_400_000);

    const cf = statements.getCashFlowStatement({ currency: 'INR' });
    assert.equal(cf.endingCashMinor, 1_000_000);
    assert.equal(cf.netCashChangeMinor, 1_000_000);

    const cleanReport = auditVerifier.verifyIntegrity();
    assert.equal(cleanReport.valid, true);
    assert.ok(cleanReport.totalEvents >= 9);

    // Tamper with an audit payload directly in SQLite and verify detection
    storage.getDatabase().prepare("UPDATE ledger_audit_log SET actor_id = 'mallory' WHERE seq = 2").run();
    const tamperedReport = auditVerifier.verifyIntegrity();
    assert.equal(tamperedReport.valid, false);
    assert.equal(tamperedReport.firstBrokenSeq, 2);
    assert.equal(tamperedReport.failures[0].reason, 'PAYLOAD_CHECKSUM_MISMATCH');
  });
});
